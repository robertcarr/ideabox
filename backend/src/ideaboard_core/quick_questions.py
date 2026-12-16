"""Small per-person preferences: their own quick questions (Settings › Quick questions) and
whether they have seen the first-visit tour.

Quick questions are for the sparkle button on desk items and the assistant boxes.

Each question has a short button label, an optional longer question (the label is asked when it
is empty), and a scope: every kind of item ("all") or one kind ("note", "sticky", …). `hideBuiltIn`
lists the scopes where the app's own questions are hidden, so a person's replace them.

Stored as one record per person: USER#<id> / QUICKQ.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

import boto3
from pydantic import BaseModel, ConfigDict, Field

MAX_QUESTIONS = 40
# "all", or a kind name as plugins define them (lower case, digits and dashes).
SCOPE = r"^(all|[a-z][a-z0-9-]{0,39})$"


class QuickQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    label: str = Field(min_length=1, max_length=40)
    prompt: str = Field(default="", max_length=500)
    scope: str = Field(default="all", pattern=SCOPE)


class QuickQuestions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    questions: list[QuickQuestion] = Field(default_factory=list, max_length=MAX_QUESTIONS)
    hideBuiltIn: list[str] = Field(default_factory=list, max_length=60)

    def cleaned(self) -> dict[str, Any]:
        """Labels and questions trimmed, duplicate ids and scopes dropped."""
        seen: set[str] = set()
        questions = []
        for q in self.questions:
            label = q.label.strip()
            if q.id in seen or not label:
                continue
            seen.add(q.id)
            questions.append({"id": q.id, "label": label, "prompt": q.prompt.strip(), "scope": q.scope})
        hidden = [s for s in dict.fromkeys(self.hideBuiltIn) if re.match(SCOPE, s)]
        return {"questions": questions, "hideBuiltIn": hidden}


class QuickQuestionStore:
    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)

    def get(self, user_id: str) -> dict[str, Any]:
        item = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "QUICKQ"}).get("Item") or {}
        return {"questions": item.get("questions", []), "hideBuiltIn": item.get("hideBuiltIn", [])}

    def put(self, user_id: str, settings: QuickQuestions) -> dict[str, Any]:
        out = settings.cleaned()
        self.table.put_item(
            Item={"PK": f"USER#{user_id}", "SK": "QUICKQ", **out, "updatedAt": datetime.now(UTC).isoformat()}
        )
        return out


class TourStore:
    """Whether the person has finished or skipped the first-visit tour: USER#<id> / TOUR.

    Kept on the server so the tour shows once per person, not once per browser.
    """

    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)

    def get(self, user_id: str) -> dict[str, Any]:
        item = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "TOUR"}).get("Item") or {}
        return {"done": bool(item.get("doneAt")), "doneAt": item.get("doneAt")}

    def set_done(self, user_id: str, done: bool) -> dict[str, Any]:
        if done:
            now = datetime.now(UTC).isoformat(timespec="seconds")
            self.table.put_item(Item={"PK": f"USER#{user_id}", "SK": "TOUR", "doneAt": now})
            return {"done": True, "doneAt": now}
        self.table.delete_item(Key={"PK": f"USER#{user_id}", "SK": "TOUR"})
        return {"done": False, "doneAt": None}
