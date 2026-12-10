"""Ideas, desk items and activity in DynamoDB (the single table, docs/MVP_PLAN.md section 4).

Records:
  IDEA#<i> / META            the idea; GSI1 USER#<owner> / IDEA#<createdAt>#<i> lists a person's ideas
  IDEA#<i> / ITEM#<t>        a desk item; its JSON is in `body`, its optimistic-lock counter in `version`
  IDEA#<i> / ACT#<date>      changes that day (UTC), for the activity level on Home; expires via `ttl`
  USER#<u> / PROFILE         first sign-in (onboarding) marker

Every method takes the caller's user id and only touches ideas that person owns. Someone
else's idea is reported exactly like a missing one. (Sharing with others arrives in M3,
behind this same interface.)
"""

import json
import time
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from .items import apply_patch, validate_new_item
from .plugins import Registry
from .repository import IdeaRecord, NotFound

ACTIVITY_DAYS_KEPT = 70
IDEA_COLORS = ("teal", "amber", "blue", "pink")
MAX_DESCRIPTION = 280


class VersionConflict(Exception):
    """The item changed since the caller last read it."""

    def __init__(self, current: dict[str, Any]):
        super().__init__("This item was changed elsewhere.")
        self.current = current


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid4()}"


class DeskStore:
    def __init__(self, table_name: str, registry: Registry, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)
        self.registry = registry

    # ---- Ideas ----------------------------------------------------------------------------

    @staticmethod
    def _idea_out(rec: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": rec["id"],
            "title": rec["title"],
            "tags": list(rec.get("tags") or []),
            "color": rec.get("color", "teal"),
            "createdAt": rec["createdAt"],
            "description": rec.get("description", ""),
            **({"priority": rec["priority"]} if rec.get("priority") else {}),
            **({"targetDate": rec["targetDate"]} if rec.get("targetDate") else {}),
        }

    def _idea_record(self, user_id: str, idea_id: str) -> dict[str, Any]:
        rec = self.table.get_item(Key={"PK": f"IDEA#{idea_id}", "SK": "META"}).get("Item")
        if not rec or rec.get("ownerId") != user_id:
            raise NotFound(f"No idea {idea_id}.")
        return rec

    def list_idea_dicts(self, user_id: str) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {"IndexName": "GSI1", "KeyConditionExpression": Key("GSI1PK").eq(f"USER#{user_id}")}
        while True:
            page = self.table.query(**kwargs)
            out += [self._idea_out(r) for r in page["Items"] if r["SK"] == "META"]
            if "LastEvaluatedKey" not in page:
                return out
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def create_idea(
        self,
        user_id: str,
        title: str,
        tags: list[str] | None = None,
        *,
        description: str = "",
        priority: str | None = None,
    ) -> dict[str, Any]:
        existing = len(self.list_idea_dicts(user_id))
        now = _iso(_now())
        idea_id = _new_id("idea")
        rec = {
            "PK": f"IDEA#{idea_id}",
            "SK": "META",
            "GSI1PK": f"USER#{user_id}",
            "GSI1SK": f"IDEA#{now}#{idea_id}",
            "id": idea_id,
            "ownerId": user_id,
            "title": title.strip()[:200] or "Untitled idea",
            "tags": tags or [],
            "color": IDEA_COLORS[existing % len(IDEA_COLORS)],
            "createdAt": now,
            "description": description.strip()[:MAX_DESCRIPTION],
        }
        if priority:
            rec["priority"] = priority
        self.table.put_item(Item=rec, ConditionExpression="attribute_not_exists(PK)")
        self.record_activity(idea_id)
        return self._idea_out(rec)

    def update_idea(self, user_id: str, idea_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """Applies the fields given: title, tags, description, priority and targetDate (None clears those two)."""
        rec = self._idea_record(user_id, idea_id)
        if changes.get("title") is not None:
            rec["title"] = changes["title"].strip()[:200] or "Untitled idea"
        if changes.get("tags") is not None:
            rec["tags"] = changes["tags"]
        if changes.get("description") is not None:
            rec["description"] = changes["description"].strip()[:MAX_DESCRIPTION]
        for optional in ("priority", "targetDate"):
            if optional in changes:
                if changes[optional]:
                    rec[optional] = str(changes[optional])
                else:
                    rec.pop(optional, None)
        self.table.put_item(Item=rec)
        self.record_activity(idea_id)
        return self._idea_out(rec)

    def delete_idea(self, user_id: str, idea_id: str) -> None:
        """Deletes the idea with everything on its desk and its activity."""
        self._idea_record(user_id, idea_id)
        with self.table.batch_writer() as batch:
            for key in self._keys_under(f"IDEA#{idea_id}"):
                batch.delete_item(Key=key)

    def _keys_under(self, pk: str) -> list[dict[str, str]]:
        keys: list[dict[str, str]] = []
        kwargs: dict[str, Any] = {"KeyConditionExpression": Key("PK").eq(pk), "ProjectionExpression": "PK, SK"}
        while True:
            page = self.table.query(**kwargs)
            keys += [{"PK": i["PK"], "SK": i["SK"]} for i in page["Items"]]
            if "LastEvaluatedKey" not in page:
                return keys
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    # ---- Items ----------------------------------------------------------------------------

    @staticmethod
    def _item_out(rec: dict[str, Any]) -> dict[str, Any]:
        return {**json.loads(rec["body"]), "id": rec["itemId"], "ideaId": rec["ideaId"], "version": int(rec["version"])}

    def _item_records(self, idea_id: str) -> list[dict[str, Any]]:
        recs: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {
            "KeyConditionExpression": Key("PK").eq(f"IDEA#{idea_id}") & Key("SK").begins_with("ITEM#")
        }
        while True:
            page = self.table.query(**kwargs)
            recs += page["Items"]
            if "LastEvaluatedKey" not in page:
                return recs
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def list_item_dicts(self, user_id: str, idea_id: str) -> list[dict[str, Any]]:
        self._idea_record(user_id, idea_id)
        return [self._item_out(r) for r in self._item_records(idea_id)]

    def _put_item(self, idea_id: str, item_id: str, body: dict[str, Any], version: int, user_id: str) -> dict[str, Any]:
        rec = {
            "PK": f"IDEA#{idea_id}",
            "SK": f"ITEM#{item_id}",
            "itemId": item_id,
            "ideaId": idea_id,
            "body": json.dumps(body, separators=(",", ":")),
            "version": version,
            "updatedBy": user_id,
            "updatedAt": _iso(_now()),
        }
        return rec

    def create_item(self, user_id: str, idea_id: str, data: dict[str, Any]) -> dict[str, Any]:
        self._idea_record(user_id, idea_id)
        body = validate_new_item(self.registry, data)
        top = max((json.loads(r["body"]).get("z", 0) for r in self._item_records(idea_id)), default=0)
        body["z"] = int(top) + 1
        item_id = _new_id("item")
        rec = self._put_item(idea_id, item_id, body, 1, user_id)
        self.table.put_item(Item=rec, ConditionExpression="attribute_not_exists(PK)")
        self.record_activity(idea_id)
        return self._item_out(rec)

    def restore_item(self, user_id: str, idea_id: str, item_id: str, data: dict[str, Any]) -> dict[str, Any]:
        """Puts back a deleted item with its original id (undo)."""
        self._idea_record(user_id, idea_id)
        body = validate_new_item(self.registry, data)
        body["z"] = int(data.get("z") or 1)
        rec = self._put_item(idea_id, item_id, body, 1, user_id)
        self.table.put_item(Item=rec)
        self.record_activity(idea_id)
        return self._item_out(rec)

    def update_item(
        self, user_id: str, idea_id: str, item_id: str, patch: dict[str, Any], expected_version: int | None = None
    ) -> dict[str, Any]:
        """Applies a patch. With expected_version, refuses if the item changed since (VersionConflict)."""
        self._idea_record(user_id, idea_id)
        key = {"PK": f"IDEA#{idea_id}", "SK": f"ITEM#{item_id}"}
        rec = self.table.get_item(Key=key).get("Item")
        if not rec:
            raise NotFound(f"No item {item_id}.")
        current = json.loads(rec["body"])
        version = int(rec["version"])
        if expected_version is not None and expected_version != version:
            raise VersionConflict(self._item_out(rec))
        z = patch.pop("z", None)
        body = apply_patch(self.registry, current, patch)
        body["z"] = int(z) if isinstance(z, (int, float)) and z >= 0 else current.get("z", 1)
        new = self._put_item(idea_id, item_id, body, version + 1, user_id)
        try:
            # Compare-and-set on the version read above, so two writers cannot both win.
            self.table.put_item(Item=new, ConditionExpression="version = :v", ExpressionAttributeValues={":v": version})
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                latest = self.table.get_item(Key=key).get("Item")
                raise VersionConflict(self._item_out(latest) if latest else {}) from err
            raise
        self.record_activity(idea_id)
        return self._item_out(new)

    def move_items(self, user_id: str, idea_id: str, moves: list[dict[str, Any]]) -> list[dict[str, Any]]:
        self._idea_record(user_id, idea_id)
        moved = [self.update_item(user_id, idea_id, m["id"], {"x": m["x"], "y": m["y"]}) for m in moves]
        return moved

    def delete_item(self, user_id: str, idea_id: str, item_id: str) -> None:
        self._idea_record(user_id, idea_id)
        self.table.delete_item(Key={"PK": f"IDEA#{idea_id}", "SK": f"ITEM#{item_id}"})
        self.record_activity(idea_id)

    # ---- Activity -------------------------------------------------------------------------

    def record_activity(self, idea_id: str, count: int = 1, at: datetime | None = None) -> None:
        when = at or _now()
        expires = int(time.time()) + ACTIVITY_DAYS_KEPT * 86_400
        self.table.update_item(
            Key={"PK": f"IDEA#{idea_id}", "SK": f"ACT#{when.date().isoformat()}"},
            UpdateExpression="ADD #c :n SET #ttl = :ttl, lastAt = :at",
            ExpressionAttributeNames={"#c": "count", "#ttl": "ttl"},
            ExpressionAttributeValues={":n": count, ":ttl": expires, ":at": _iso(when)},
        )

    def activity(self, idea_id: str) -> dict[str, Any]:
        """{days: {YYYY-MM-DD: count}, lastAt}, the shape the frontend's activity code reads."""
        since = (_now() - timedelta(days=ACTIVITY_DAYS_KEPT)).date().isoformat()
        page = self.table.query(
            KeyConditionExpression=Key("PK").eq(f"IDEA#{idea_id}") & Key("SK").between(f"ACT#{since}", "ACT#~")
        )
        days = {r["SK"][4:]: int(r["count"]) for r in page["Items"]}
        last = max((r.get("lastAt", "") for r in page["Items"]), default="") or None
        return {"days": days, "lastAt": last}

    # ---- Home -----------------------------------------------------------------------------

    def dashboard(self, user_id: str) -> dict[str, Any]:
        """Everything Home shows, in one call: ideas, every item, and each idea's activity."""
        ideas = self.list_idea_dicts(user_id)
        items: list[dict[str, Any]] = []
        activity: dict[str, Any] = {}
        for idea in ideas:
            items += [self._item_out(r) for r in self._item_records(idea["id"])]
            activity[idea["id"]] = self.activity(idea["id"])
        return {"ideas": ideas, "items": items, "activity": activity}

    # ---- Onboarding -----------------------------------------------------------------------

    def is_onboarded(self, user_id: str) -> bool:
        return "Item" in self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "PROFILE"}, ProjectionExpression="PK")

    def claim_onboarding(self, user_id: str) -> bool:
        """True exactly once per person: the first caller gets to create their demo idea."""
        try:
            self.table.put_item(
                Item={"PK": f"USER#{user_id}", "SK": "PROFILE", "onboardedAt": _iso(_now())},
                ConditionExpression="attribute_not_exists(PK)",
            )
            return True
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return False
            raise

    # ---- Repository interface (used by MCP and the AI tools) ------------------------------

    def list_ideas(self, user_id: str) -> list[IdeaRecord]:
        return [
            IdeaRecord(
                id=i["id"],
                title=i["title"],
                tags=i["tags"],
                description=i["description"],
                priority=i.get("priority"),
                created_at=i["createdAt"],
                target_date=i.get("targetDate"),
            )
            for i in self.list_idea_dicts(user_id)
        ]

    def get_idea(self, user_id: str, idea_id: str) -> IdeaRecord:
        rec = self._idea_record(user_id, idea_id)
        out = self._idea_out(rec)
        return IdeaRecord(
            id=out["id"],
            title=out["title"],
            tags=out["tags"],
            description=out["description"],
            priority=out.get("priority"),
            created_at=out["createdAt"],
            target_date=out.get("targetDate"),
        )

    def list_items(self, user_id: str, idea_id: str) -> list[dict[str, Any]]:
        return self.list_item_dicts(user_id, idea_id)

    def add_item(self, user_id: str, idea_id: str, item: dict[str, Any]) -> dict[str, Any]:
        return self.create_item(user_id, idea_id, item)
