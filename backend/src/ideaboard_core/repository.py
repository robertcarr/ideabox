"""Data access, as an interface. M1 adds the DynamoDB implementation; tests use InMemoryRepository.

Every method takes the caller's user id, and implementations must only return or change
what that person may see (the RBAC check lives behind this interface, in one place).
"""

from dataclasses import dataclass, field
from typing import Any, Protocol
from uuid import uuid4


@dataclass
class IdeaRecord:
    id: str
    title: str
    tags: list[str] = field(default_factory=list)
    description: str = ""
    priority: str | None = None
    created_at: str = ""
    # When the person aims to finish the idea (YYYY-MM-DD), if they set one.
    target_date: str | None = None


class NotFound(Exception):
    pass


class RepositoryUnavailable(Exception):
    """The data store cannot be reached or is not configured; callers should answer 503."""


class Repository(Protocol):
    def list_ideas(self, user_id: str) -> list[IdeaRecord]: ...

    def get_idea(self, user_id: str, idea_id: str) -> IdeaRecord: ...

    def list_items(self, user_id: str, idea_id: str) -> list[dict[str, Any]]: ...

    def add_item(self, user_id: str, idea_id: str, item: dict[str, Any]) -> dict[str, Any]: ...


class InMemoryRepository:
    """A Repository for tests and local development. Ideas are visible only to their owner."""

    def __init__(self) -> None:
        self._ideas: dict[str, tuple[str, IdeaRecord]] = {}
        self._items: dict[str, list[dict[str, Any]]] = {}

    def add_idea(self, owner: str, title: str, tags: list[str] | None = None) -> IdeaRecord:
        idea = IdeaRecord(id=f"idea-{uuid4()}", title=title, tags=tags or [])
        self._ideas[idea.id] = (owner, idea)
        self._items[idea.id] = []
        return idea

    def _own(self, user_id: str, idea_id: str) -> IdeaRecord:
        owner, idea = self._ideas.get(idea_id, (None, None))
        if idea is None or owner != user_id:
            # Someone else's idea looks exactly like a missing one.
            raise NotFound(f"No idea {idea_id}.")
        return idea

    def list_ideas(self, user_id: str) -> list[IdeaRecord]:
        return [idea for owner, idea in self._ideas.values() if owner == user_id]

    def get_idea(self, user_id: str, idea_id: str) -> IdeaRecord:
        return self._own(user_id, idea_id)

    def list_items(self, user_id: str, idea_id: str) -> list[dict[str, Any]]:
        self._own(user_id, idea_id)
        return list(self._items[idea_id])

    def add_item(self, user_id: str, idea_id: str, item: dict[str, Any]) -> dict[str, Any]:
        self._own(user_id, idea_id)
        stored = {**item, "id": f"item-{uuid4()}", "ideaId": idea_id}
        self._items[idea_id].append(stored)
        return stored
