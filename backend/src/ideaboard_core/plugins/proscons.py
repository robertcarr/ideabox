"""Example plugin (backend half): the Pros & cons item. Frontend: frontend/src/plugins/proscons/."""

from typing import Literal

from pydantic import Field

from .base import ItemModel, KindSpec, Plugin


class ProsCons(ItemModel):
    kind: Literal["proscons"]
    title: str = Field(default="", max_length=200)
    pros: list[str] = Field(default_factory=list, max_length=100)
    cons: list[str] = Field(default_factory=list, max_length=100)


def proscons_plugin() -> Plugin:
    return Plugin(
        id="ideaboard.proscons",
        name="Pros & cons",
        version="1.0.0",
        kinds=[KindSpec("proscons", ProsCons, ("title", "pros", "cons"))],
    )
