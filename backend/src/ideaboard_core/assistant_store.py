"""Questions people ask the assistant, in the single table.

Records:
  USER#<u> / ASK#<q>         one question: its status, answer, and the tokens it used; expires via `ttl`
  USER#<u> / AIDAY#<date>    questions asked that day (UTC), for the daily limit; expires via `ttl`

A question is created by the API (status "queued"), answered by the assistant Lambda
("running", then "done" or "error"), and read back by the person who asked it.
"""

import time
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

import boto3
from botocore.exceptions import ClientError

from .repository import NotFound

Status = Literal["queued", "running", "done", "error"]
QUESTION_DAYS_KEPT = 30
MAX_QUESTION = 2000


class DailyLimitReached(Exception):
    """The person has asked as many questions today as their limit allows."""


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


class AssistantStore:
    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)

    @staticmethod
    def _out(rec: dict[str, Any]) -> dict[str, Any]:
        out = {
            "id": rec["id"],
            "question": rec["question"],
            "status": rec["status"],
            "createdAt": rec["createdAt"],
        }
        if rec.get("answer"):
            out["answer"] = rec["answer"]
        if rec.get("error"):
            out["error"] = rec["error"]
        return out

    def take_daily_slot(self, user_id: str, limit: int) -> int:
        """Counts one question against today's limit; raises DailyLimitReached when it is used up."""
        day = _now().date().isoformat()
        try:
            res = self.table.update_item(
                Key={"PK": f"USER#{user_id}", "SK": f"AIDAY#{day}"},
                UpdateExpression="ADD #c :one SET #t = if_not_exists(#t, :ttl)",
                ConditionExpression="attribute_not_exists(#c) OR #c < :limit",
                ExpressionAttributeNames={"#c": "count", "#t": "ttl"},
                ExpressionAttributeValues={":one": 1, ":limit": limit, ":ttl": int(time.time()) + 3 * 86400},
                ReturnValues="UPDATED_NEW",
            )
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise DailyLimitReached from err
            raise
        return int(res["Attributes"]["count"])

    def create(self, user_id: str, question: str, about: dict[str, str] | None = None) -> dict[str, Any]:
        now = _now()
        rec = {
            "PK": f"USER#{user_id}",
            "SK": f"ASK#q-{uuid4()}",
            "status": "queued",
            "question": question.strip()[:MAX_QUESTION],
            "createdAt": _iso(now),
            "ttl": int(now.timestamp()) + QUESTION_DAYS_KEPT * 86400,
        }
        if about:
            rec["about"] = {k: about[k] for k in ("ideaId", "itemId") if about.get(k)}
        rec["id"] = rec["SK"][4:]
        self.table.put_item(Item=rec)
        return self._out(rec)

    def _record(self, user_id: str, question_id: str) -> dict[str, Any]:
        rec = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": f"ASK#{question_id}"}).get("Item")
        if not rec:
            raise NotFound(f"No question {question_id}.")
        return rec

    def get(self, user_id: str, question_id: str) -> dict[str, Any]:
        return self._out(self._record(user_id, question_id))

    def question_text(self, user_id: str, question_id: str) -> str:
        return str(self._record(user_id, question_id)["question"])

    def about(self, user_id: str, question_id: str) -> dict[str, str] | None:
        """What the question is about, if anything: one idea's desk (`ideaId`), or one item on it
        (`ideaId` and `itemId`)."""
        about = self._record(user_id, question_id).get("about")
        return {k: str(v) for k, v in about.items() if k in ("ideaId", "itemId")} if about else None

    def set_status(
        self,
        user_id: str,
        question_id: str,
        status: Status,
        *,
        answer: dict[str, Any] | None = None,
        error: str | None = None,
        usage: dict[str, Any] | None = None,
    ) -> None:
        names = {"#s": "status", "#u": "updatedAt"}
        values: dict[str, Any] = {":s": status, ":u": _iso(_now())}
        sets = ["#s = :s", "#u = :u"]
        for field, value in (("answer", answer), ("error", error), ("usage", usage)):
            if value is not None:
                names[f"#{field}"] = field
                values[f":{field}"] = value
                sets.append(f"#{field} = :{field}")
        self.table.update_item(
            Key={"PK": f"USER#{user_id}", "SK": f"ASK#{question_id}"},
            UpdateExpression="SET " + ", ".join(sets),
            ConditionExpression="attribute_exists(PK)",
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
        )
