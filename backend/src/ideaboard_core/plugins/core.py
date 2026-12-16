"""The core plugin: models for the built-in kinds, and the tools that read and suggest."""

import re
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from .base import ItemModel, KindSpec, Plugin, ToolContext, ToolSpec

Text = Field(default="", max_length=5_000)
Title = Field(default="", max_length=200)


class Todo(BaseModel):
    id: str = Field(max_length=100)
    text: str = Field(default="", max_length=1_000)
    done: bool = False
    due: date | None = None


class FolderEntry(BaseModel):
    id: str = Field(max_length=100)
    parentId: str | None = None  # noqa: N815 (matches the item JSON)
    type: Literal["folder", "file"]
    name: str = Field(max_length=100)
    createdAt: datetime  # noqa: N815
    size: int | None = Field(default=None, ge=0)
    mime: str | None = Field(default=None, max_length=200)
    blobKey: str | None = Field(default=None, max_length=300)  # noqa: N815


class Note(ItemModel):
    kind: Literal["note"]
    title: str = Title
    html: str = Field(default="", max_length=200_000)


class Sticky(ItemModel):
    kind: Literal["sticky"]
    text: str = Text
    color: Literal["yellow", "pink", "blue", "green"] = "yellow"


class Image(ItemModel):
    kind: Literal["image"]
    src: str = Field(max_length=5_000_000)  # an S3 key from M2; data URLs in the prototype
    alt: str = Field(default="", max_length=500)
    caption: str = Field(default="", max_length=500)
    naturalWidth: int = Field(ge=1)  # noqa: N815
    naturalHeight: int = Field(ge=1)  # noqa: N815


class Todos(ItemModel):
    kind: Literal["todos"]
    title: str = Title
    todos: list[Todo] = Field(default_factory=list, max_length=500)


class GoalStep(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=60)
    text: str = Field(default="", max_length=300)
    done: bool = False


class Goal(ItemModel):
    kind: Literal["goal"]
    title: str = Title
    # The named steps. `done` and `total` are their counts, kept for readers that only need progress;
    # goals saved before steps existed have only the counts.
    steps: list[GoalStep] | None = Field(default=None, max_length=100)
    done: int = Field(default=0, ge=0)
    total: int = Field(default=3, ge=0, le=1_000)


class Reminder(ItemModel):
    kind: Literal["reminder"]
    text: str = Text
    at: datetime


class Sheet(ItemModel):
    kind: Literal["sheet"]
    title: str = Title
    cells: list[list[str]] = Field(max_length=30)


class Embed(ItemModel):
    kind: Literal["embed"]
    title: str = Title
    url: str = Field(default="", max_length=2_000)


class Folder(ItemModel):
    kind: Literal["folder"]
    title: str = Title
    entries: list[FolderEntry] = Field(default_factory=list, max_length=2_000)


class Link(ItemModel):
    kind: Literal["link"]
    url: str = Field(default="", max_length=2_000)
    title: str = Title
    # The page's preview (POST /links/preview), for the address in `previewOf`.
    summary: str = Field(default="", max_length=500)
    summaryBy: Literal["", "ai", "page"] = ""
    image: str = Field(default="", max_length=2_000, pattern=r"^(https://\S+)?$")
    siteName: str = Field(default="", max_length=100)
    previewOf: str = Field(default="", max_length=2_000)
    previewError: str = Field(default="", max_length=200)


class Collection(ItemModel):
    kind: Literal["collection"]
    title: str = Title
    open: bool = False


# Each built-in kind, and the fields that hold its words.
KIND_TEXT: list[tuple[type[ItemModel], tuple[str, ...]]] = [
    (Note, ("title", "html")),
    (Sticky, ("text",)),
    (Image, ("alt", "caption")),
    (Todos, ("title", "todos")),
    (Goal, ("title", "steps")),
    (Reminder, ("text",)),
    (Sheet, ("title", "cells")),
    (Embed, ("title",)),
    (Folder, ("title", "entries")),
    (Link, ("title", "summary", "url")),
    (Collection, ("title",)),
]

# Fields every stored item has (position, authorship, review state); plugins only describe content.
BASE_FIELDS = {
    "id",
    "ideaId",
    "x",
    "y",
    "z",
    "rotation",
    "createdBy",
    "pending",
    "reason",
    "sourceId",
    "containerId",
    "collapsed",
    "accent",
    "width",
    "name",
}

_TAGS = re.compile(r"<[^>]+>")


def item_text(item: dict[str, Any], fields: tuple[str, ...] | None = None) -> str:
    """Plain text of an item for AI and MCP readers: its text fields, with HTML tags stripped.

    `fields` is the kind's text_fields; without them, every string field except platform ones is read.
    """
    keys = fields if fields else tuple(k for k in item if k not in BASE_FIELDS | {"kind", "src", "blobKey"})
    parts: list[str] = []
    for key in keys:
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            parts.append(_TAGS.sub(" ", value).strip())
        elif isinstance(value, list):
            for v in value:
                if isinstance(v, str) and v.strip():
                    parts.append(v)
                elif isinstance(v, dict) and isinstance(v.get("text") or v.get("name"), str):
                    parts.append(v.get("text") or v.get("name"))
                elif isinstance(v, list):
                    parts.append(" | ".join(str(c) for c in v if c))
    return re.sub(r"\s+", " ", " · ".join(p for p in parts if p)).strip()


# ---- Tools ----------------------------------------------------------------------------


def _item_details(item: dict[str, Any]) -> dict[str, Any]:
    """State the text leaves out, so the AI can answer "what is due" or "how far along": done
    flags and due dates of to-dos, a goal's progress, a reminder's time, a link's address."""
    if item.get("kind") == "goal" and item.get("steps"):
        return {
            "done": item.get("done", 0),
            "total": item.get("total", 0),
            "steps": [{"text": s.get("text", ""), "done": bool(s.get("done"))} for s in item["steps"]],
        }
    if item.get("kind") == "todos":
        return {
            "todos": [
                {"text": t.get("text", ""), "done": bool(t.get("done")), **({"due": t["due"]} if t.get("due") else {})}
                for t in item.get("todos", [])
            ]
        }
    return {k: item[k] for k in ("done", "total", "at", "url") if k in item}


def item_details(registry: Any, item: dict[str, Any]) -> dict[str, Any]:
    spec = registry.kind(item.get("kind"))
    return spec.details(item) if spec and spec.details else _item_details(item)


class NoInput(BaseModel):
    pass


class IdeaInput(BaseModel):
    idea_id: str = Field(description="The idea's id, from list_ideas.", max_length=200)


class SuggestInput(BaseModel):
    idea_id: str = Field(description="The idea to add the suggestion to.", max_length=200)
    item: dict[str, Any] = Field(
        description="The item's content, e.g. {'kind': 'sticky', 'text': '…'}. See list_item_kinds."
    )
    reason: str = Field(description="Why you suggest it; shown to the person.", max_length=500)


def _list_ideas(ctx: ToolContext, _: NoInput) -> dict[str, Any]:
    ideas = ctx.repo.list_ideas(ctx.principal.user_id)
    return {
        "ideas": [
            {
                "id": i.id,
                "title": i.title,
                "tags": i.tags,
                "description": i.description,
                "priority": i.priority,
                "started": i.created_at[:10],
                **({"targetDate": i.target_date} if i.target_date else {}),
                "itemCount": len(ctx.repo.list_items(ctx.principal.user_id, i.id)),
            }
            for i in ideas
        ]
    }


def _get_idea(ctx: ToolContext, args: IdeaInput) -> dict[str, Any]:
    from .registry import default_registry

    registry = default_registry()
    idea = ctx.repo.get_idea(ctx.principal.user_id, args.idea_id)
    items = ctx.repo.list_items(ctx.principal.user_id, idea.id)
    return {
        "idea": {
            "id": idea.id,
            "title": idea.title,
            "tags": idea.tags,
            "description": idea.description,
            "priority": idea.priority,
            "started": idea.created_at[:10],
            **({"targetDate": idea.target_date} if idea.target_date else {}),
        },
        "items": [
            {
                "id": i["id"],
                "kind": i["kind"],
                "text": item_text(i, spec.text_fields if (spec := registry.kind(i["kind"])) else None),
                # The name the person gave it in its title bar, for kinds without a title of their own.
                **({"name": i["name"]} if i.get("name") else {}),
                "pending": bool(i.get("pending")),
                # The color the person grouped it with, if any (e.g. "red").
                **({"color": i["accent"]} if i.get("accent") else {}),
                **({"details": d} if (d := item_details(registry, i)) else {}),
            }
            for i in items
        ],
    }


def _list_item_kinds(ctx: ToolContext, _: NoInput) -> dict[str, Any]:
    from .registry import default_registry  # the registry this deployment uses

    registry = default_registry()
    return {"kinds": {k: registry._kinds[k].model.model_json_schema() for k in registry.kinds}}  # noqa: SLF001


# Where suggestions land: right of the desk toolbar (frontend tokens: desk.toolbarGutter), near the top.
SUGGESTION_SPOT = (108, 36)


def _suggest_item(ctx: ToolContext, args: SuggestInput) -> dict[str, Any]:
    from .registry import default_registry

    content = {k: v for k, v in args.item.items() if k not in BASE_FIELDS}
    model = default_registry().validate_item(content)
    # Near the top left, where the desk opens, each new suggestion a little below and right of the last.
    waiting = sum(1 for i in ctx.repo.list_items(ctx.principal.user_id, args.idea_id) if i.get("pending"))
    step = 36 * (waiting % 8)
    stored = ctx.repo.add_item(
        ctx.principal.user_id,
        args.idea_id,
        {
            **model.model_dump(mode="json"),
            "pending": True,
            "createdBy": "assistant",
            "reason": args.reason,
            "x": SUGGESTION_SPOT[0] + step,
            "y": SUGGESTION_SPOT[1] + step,
        },
    )
    return {
        "suggested": {"id": stored["id"], "kind": stored["kind"]},
        "note": "Added as a suggestion for the person to keep or discard.",
    }


def core_plugin() -> Plugin:
    return Plugin(
        id="core",
        name="Core widgets",
        version="1.0.0",
        kinds=[KindSpec(m.model_fields["kind"].annotation.__args__[0], m, fields) for m, fields in KIND_TEXT],
        tools=[
            ToolSpec(
                "list_ideas",
                "List ideas",
                "Lists the ideas you can see, with their tags and item counts.",
                NoInput,
                _list_ideas,
            ),
            ToolSpec(
                "get_idea",
                "Read an idea",
                "Returns one idea and the text of every item on its desk.",
                IdeaInput,
                _get_idea,
            ),
            ToolSpec(
                "list_item_kinds",
                "List item kinds",
                "Returns the JSON schema of every kind of desk item, for building suggestions.",
                NoInput,
                _list_item_kinds,
            ),
            ToolSpec(
                "suggest_item",
                "Suggest an item",
                "Adds an item to an idea's desk as a suggestion. "
                "The person keeps or discards it; nothing changes without them.",
                SuggestInput,
                _suggest_item,
                access="suggest",
            ),
        ],
    )
