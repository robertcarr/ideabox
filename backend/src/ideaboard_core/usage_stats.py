"""Daily usage counters for the admin area: who used the app, and what the AI model was asked to do.

Records (one item per UTC day, in one partition, so a date range is a single query):
  STATS#daily / DAY#<YYYY-MM-DD>
      active        string set of user ids that called the API that day (distinct active people)
      aiCalls       model requests that finished (questions and link summaries)
      aiQuestions   questions answered (or failed) by the assistant
      aiPreviews    link summaries written
      aiFailures    model requests that ended in an error
      inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens
  USER#<u> / PROFILE  lastSeenAt  (only set on people who have been onboarded)

Everything here is best-effort: a failed write is logged by the caller and never fails a request.
Sign-ins are not counted here: Cognito publishes them as CloudWatch metrics (admin.py reads them).

Scale note: `active` holds every active id for the day, so one day's item tops out near 10,000
people (DynamoDB's 400 KB item limit). Past that, move to one item per person per day and count
with a query.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any, Literal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

PK = "STATS#daily"
AiKind = Literal["question", "preview"]

_TOKEN_FIELDS = {
    "input_tokens": "inputTokens",
    "output_tokens": "outputTokens",
    "cache_read_input_tokens": "cacheReadTokens",
    "cache_creation_input_tokens": "cacheWriteTokens",
}


def _now() -> datetime:
    return datetime.now(UTC)


class UsageStats:
    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)
        # People already recorded today by this Lambda instance: one write per person per day per instance.
        self._seen: set[tuple[str, str]] = set()

    def record_active(self, user_id: str, now: datetime | None = None) -> bool:
        """Counts the person as active today and stamps their last visit. False if already done here today."""
        now = now or _now()
        day = now.date().isoformat()
        if (day, user_id) in self._seen:
            return False
        self._seen.add((day, user_id))
        if len(self._seen) > 50_000:  # a long-lived instance: forget earlier days
            self._seen = {k for k in self._seen if k[0] == day}
        self.table.update_item(
            Key={"PK": PK, "SK": f"DAY#{day}"},
            UpdateExpression="ADD active :me",
            ExpressionAttributeValues={":me": {user_id}},
        )
        try:
            self.table.update_item(
                Key={"PK": f"USER#{user_id}", "SK": "PROFILE"},
                UpdateExpression="SET lastSeenAt = :t",
                # Never create a PROFILE: its existence means "onboarded" (onboarding.py).
                ConditionExpression="attribute_exists(PK)",
                ExpressionAttributeValues={":t": now.isoformat(timespec="seconds").replace("+00:00", "Z")},
            )
        except ClientError as err:
            if err.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
        return True

    def record_ai(
        self, kind: AiKind, usage: dict[str, Any] | None, *, ok: bool = True, now: datetime | None = None
    ) -> None:
        """Adds one model request (a question or a link summary) and its tokens to today's totals."""
        now = now or _now()
        values: dict[str, int] = {":one": 1}
        adds = [f"{'aiQuestions' if kind == 'question' else 'aiPreviews'} :one"]
        adds.append("aiCalls :one" if ok else "aiFailures :one")
        for src, dst in _TOKEN_FIELDS.items():
            n = int((usage or {}).get(src) or 0)
            if n:
                values[f":{dst}"] = n
                adds.append(f"{dst} :{dst}")
        self.table.update_item(
            Key={"PK": PK, "SK": f"DAY#{now.date().isoformat()}"},
            UpdateExpression="ADD " + ", ".join(adds),
            ExpressionAttributeValues=values,
        )

    def days(self, start: date, end: date) -> dict[str, dict[str, int]]:
        """Totals per day from `start` to `end` (inclusive), keyed by ISO date; days with nothing are absent."""
        out: dict[str, dict[str, int]] = {}
        kwargs: dict[str, Any] = {
            "KeyConditionExpression": Key("PK").eq(PK) & Key("SK").between(f"DAY#{start}", f"DAY#{end}")
        }
        while True:
            page = self.table.query(**kwargs)
            for rec in page["Items"]:
                row = {k: int(v) for k, v in rec.items() if k not in ("PK", "SK", "active")}
                row["active"] = len(rec.get("active") or ())
                out[rec["SK"][4:]] = row
            if "LastEvaluatedKey" not in page:
                return out
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
