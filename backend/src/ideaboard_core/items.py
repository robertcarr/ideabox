"""What a desk item may contain, checked before anything is stored.

An item is the platform's fields (position, stacking, who made it, suggestion state)
plus its content, which belongs to the item's kind and is checked by that kind's
plugin model. The client never chooses an item's id, idea, stacking order or version.
"""

import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .plugins import PluginError, Registry
from .plugins.core import BASE_FIELDS

DESK_WIDTH = 2400
DESK_HEIGHT = 1600
# DynamoDB items are at most 400 KB; leave room for keys and attributes.
MAX_ITEM_BYTES = 350_000

SERVER_FIELDS = {"id", "ideaId", "z", "version"}


class ItemError(Exception):
    """An item the server will not store, with a message safe to show."""

    def __init__(self, message: str, *, too_large: bool = False):
        super().__init__(message)
        self.too_large = too_large


class Placement(BaseModel):
    """The platform's fields a client may set."""

    model_config = ConfigDict(extra="forbid")

    x: float = Field(default=120, ge=0, le=DESK_WIDTH)
    y: float = Field(default=120, ge=0, le=DESK_HEIGHT)
    rotation: float = Field(default=0, ge=-15, le=15)
    createdBy: Literal["user", "assistant"] = "user"  # noqa: N815 (matches the item JSON)
    pending: bool | None = None
    reason: str | None = Field(default=None, max_length=500)
    sourceId: str | None = Field(default=None, max_length=100)  # noqa: N815
    containerId: str | None = Field(default=None, max_length=100)  # noqa: N815
    collapsed: bool | None = None  # rolled up on the desk
    # A color the person chose to group or highlight the item (frontend/src/theme/tokens.ts, itemAccents).
    accent: Literal["red", "gold", "green", "blue", "purple", "pink"] | None = None
    # A width the person resized the item to, in px (frontend tokens: itemMinWidth, itemMaxWidth).
    width: float | None = Field(default=None, ge=160, le=1200)
    # A name for kinds without a title of their own (sticky notes, images, reminders), set from the title bar.
    name: str | None = Field(default=None, max_length=120)


def _split(data: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """(platform fields, content fields), ignoring anything only the server sets."""
    base = {k: v for k, v in data.items() if k in BASE_FIELDS and k not in SERVER_FIELDS}
    content = {k: v for k, v in data.items() if k not in BASE_FIELDS and k not in SERVER_FIELDS}
    return base, content


def _check_size(item: dict[str, Any]) -> None:
    if len(json.dumps(item, separators=(",", ":")).encode()) > MAX_ITEM_BYTES:
        raise ItemError(
            "This item is too large to save. Large images and files will be supported soon; try a smaller image.",
            too_large=True,
        )


def _validate(registry: Registry, base: dict[str, Any], content: dict[str, Any]) -> dict[str, Any]:
    try:
        placement = Placement.model_validate(base)
        model = registry.validate_item(content)
    except PluginError as err:
        raise ItemError(str(err)) from err
    except ValidationError as err:
        first = err.errors(include_url=False)[0]
        where = ".".join(str(p) for p in first.get("loc", ())) or "item"
        raise ItemError(f"Invalid {where}: {first.get('msg', 'not allowed')}.") from err
    # Keep only fields that were set, so optional platform fields stay absent rather than null.
    item = {**placement.model_dump(exclude_none=True), **model.model_dump(mode="json")}
    _check_size(item)
    return item


def validate_new_item(registry: Registry, data: dict[str, Any]) -> dict[str, Any]:
    """A new item's stored form (without id, idea, z or version, which the server adds)."""
    base, content = _split(data)
    return _validate(registry, base, content)


def apply_patch(registry: Registry, current: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """The item after applying a patch; the kind cannot change, and the result is checked in full.

    A field patched to null is removed (e.g. taking an item out of a desk folder).
    """
    if "kind" in patch and patch["kind"] != current.get("kind"):
        raise ItemError("An item's kind cannot change.")
    merged = {**current, **patch}
    merged = {k: v for k, v in merged.items() if v is not None}
    base, content = _split(merged)
    return _validate(registry, base, content)
