"""The backend plugin contract (frontend counterpart: frontend/src/plugins/types.ts).

A plugin provides:
- kinds: a pydantic model per kind of desk item, so the server validates what it stores;
- tools: actions the in-app AI and outside agents (over MCP) can take.

Tools have an access level. There is deliberately no "write" level: an AI or an agent
can read, and can *suggest* (create pending items a person keeps or discards), matching
decision D3 in docs/MVP_PLAN.md.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from ..auth import Principal
from ..repository import Repository

Access = Literal["read", "suggest"]


class ItemModel(BaseModel):
    """Base for desk item models: unknown fields are rejected, so stored items stay clean."""

    model_config = ConfigDict(extra="forbid")


@dataclass(frozen=True)
class KindSpec:
    kind: str
    model: type[ItemModel]
    # Fields holding words a person wrote; this is what AI and MCP readers see (not colours, sizes or ids).
    text_fields: tuple[str, ...] = ()
    # Facts the text leaves out (counts, states), added to what get_idea returns for each item.
    details: Callable[[dict[str, Any]], dict[str, Any]] | None = None


class ToolUnavailable(Exception):
    """A tool that exists but cannot run here (e.g. web search before a search service is set up).
    The message goes back to the model as a tool error, so it can tell the person."""


@dataclass(frozen=True)
class ToolContext:
    principal: Principal
    repo: Repository
    app_name: str


@dataclass(frozen=True)
class ToolSpec:
    name: str
    title: str
    description: str
    input_model: type[BaseModel]
    handler: Callable[[ToolContext, Any], Any]
    access: Access = "read"


@dataclass(frozen=True)
class Plugin:
    id: str
    name: str
    version: str
    kinds: list[KindSpec] = field(default_factory=list)
    tools: list[ToolSpec] = field(default_factory=list)
