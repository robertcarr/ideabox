"""The Sketch item (backend half): drawings and simple diagrams, stored as shapes.

Frontend: frontend/src/plugins/sketch/. Coordinates are canvas units (600 by 380); colors are
names, never CSS, so a stored drawing cannot carry anything but shapes. The limits keep a full
sketch well under the item size cap.
"""

from collections import Counter
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from .base import ItemModel, KindSpec, Plugin

Coord = Annotated[float, Field(ge=-50, le=1000)]
Color = Literal["ink", "red", "gold", "green", "blue", "purple"]
ShapeId = Annotated[str, Field(min_length=1, max_length=40)]


class _Shape(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ShapeId
    color: Color = "ink"


class Pen(_Shape):
    type: Literal["pen"]
    points: list[Coord] = Field(min_length=2, max_length=2000)


class Box(_Shape):
    type: Literal["box", "oval"]
    x: Coord
    y: Coord
    w: Annotated[float, Field(ge=0, le=1000)]
    h: Annotated[float, Field(ge=0, le=1000)]
    text: str | None = Field(default=None, max_length=80)


class Line(_Shape):
    type: Literal["line", "arrow"]
    x1: Coord
    y1: Coord
    x2: Coord
    y2: Coord


class Text(_Shape):
    type: Literal["text"]
    x: Coord
    y: Coord
    text: str = Field(min_length=1, max_length=200)


Shape = Annotated[Pen | Box | Line | Text, Field(discriminator="type")]


class Sketch(ItemModel):
    kind: Literal["sketch"]
    title: str = Field(default="", max_length=200)
    shapes: list[Shape] = Field(default_factory=list, max_length=400)


_NOUNS = {"box": "boxes", "oval": "ovals", "arrow": "arrows", "line": "lines", "pen": "freehand strokes"}


def sketch_details(item: dict[str, Any]) -> dict[str, Any]:
    """What the drawing is made of, for the AI: shape counts (its words come from text_fields)."""
    counts = Counter(s.get("type") for s in item.get("shapes", []) if s.get("type") in _NOUNS)
    return {"shapes": {_NOUNS[t]: n for t, n in counts.items()}} if counts else {"shapes": {}}


def sketch_plugin() -> Plugin:
    return Plugin(
        id="ideaboard.sketch",
        name="Sketch",
        version="1.0.0",
        # "shapes" is read for the words on it: box labels and text (item_text reads each shape's "text").
        kinds=[KindSpec("sketch", Sketch, ("title", "shapes"), details=sketch_details)],
    )
