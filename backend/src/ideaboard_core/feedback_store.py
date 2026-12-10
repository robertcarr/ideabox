"""Product feedback people send from the app (the feedback button), in the single table.

Records:
  FEEDBACK#<YYYY-MM> / <createdAt>#<id>   one piece of feedback; a month per partition, newest last,
                                          so the admin area (M6) can list a month at a time
  USER#<u> / FBDAY#<date>                 feedback sent that day (UTC), for the daily limit; expires via `ttl`

Feedback is kept (no expiry): it is what decides what gets built next.
"""

import time
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

import boto3
from botocore.exceptions import ClientError

Kind = Literal["suggestion", "missing", "problem", "praise"]
MAX_MESSAGE = 4000
DAILY_LIMIT = 20


class FeedbackLimitReached(Exception):
    """The person has sent as much feedback today as the limit allows."""


class FeedbackStore:
    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)

    def _take_daily_slot(self, user_id: str, now: datetime) -> None:
        try:
            self.table.update_item(
                Key={"PK": f"USER#{user_id}", "SK": f"FBDAY#{now.date().isoformat()}"},
                UpdateExpression="ADD #c :one SET #t = if_not_exists(#t, :ttl)",
                ConditionExpression="attribute_not_exists(#c) OR #c < :limit",
                ExpressionAttributeNames={"#c": "count", "#t": "ttl"},
                ExpressionAttributeValues={":one": 1, ":limit": DAILY_LIMIT, ":ttl": int(time.time()) + 3 * 86400},
            )
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise FeedbackLimitReached from err
            raise

    def submit(
        self,
        user_id: str,
        *,
        rating: int,
        kind: Kind,
        message: str,
        view: str | None = None,
        app_version: str | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(UTC)
        self._take_daily_slot(user_id, now)
        created = now.isoformat().replace("+00:00", "Z")
        feedback_id = f"fb-{uuid4()}"
        rec: dict[str, Any] = {
            "PK": f"FEEDBACK#{created[:7]}",
            "SK": f"{created}#{feedback_id}",
            "id": feedback_id,
            "userId": user_id,
            "rating": rating,
            "kind": kind,
            "message": message.strip()[:MAX_MESSAGE],
            "createdAt": created,
        }
        if view:
            rec["view"] = view
        if app_version:
            rec["appVersion"] = app_version
        self.table.put_item(Item=rec)
        return {"id": feedback_id, "createdAt": created}

    def list_month(self, month: str) -> list[dict[str, Any]]:
        """Every piece of feedback sent in a month ("YYYY-MM"), oldest first. For the admin area."""
        from boto3.dynamodb.conditions import Key

        out: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {"KeyConditionExpression": Key("PK").eq(f"FEEDBACK#{month}")}
        while True:
            page = self.table.query(**kwargs)
            out += [{k: v for k, v in i.items() if k not in ("PK", "SK")} for i in page["Items"]]
            if "LastEvaluatedKey" not in page:
                return out
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
