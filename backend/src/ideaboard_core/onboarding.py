"""The demo idea every new account starts with (CLAUDE.md: "a pre-populated desktop with
examples of all the most popular widgets ... They can just delete the demo idea").

Dates are relative to the day it is created, so the demo's to-dos and reminder are
always upcoming. Every item goes through the same validation as anything else.
"""

from datetime import UTC, date, datetime, timedelta
from typing import Any

from .desk_store import DeskStore

DEMO_TITLE = "Demo: Solar backpack"


def _day(today: date, offset: int) -> str:
    return (today + timedelta(days=offset)).isoformat()


# A small diagram for the Sketch item: how power flows from the sun to the phone.
# Same drawing as the local demo (frontend/src/lib/seed.ts).
DEMO_SKETCH_SHAPES: list[dict[str, Any]] = [
    {"id": "sun", "type": "oval", "color": "gold", "x": 40, "y": 24, "w": 110, "h": 56, "text": "Sun"},
    {"id": "a0", "type": "arrow", "color": "gold", "x1": 95, "y1": 84, "x2": 95, "y2": 136},
    {"id": "panel", "type": "box", "color": "blue", "x": 30, "y": 140, "w": 130, "h": 64, "text": "Solar panel"},
    {"id": "a1", "type": "arrow", "color": "ink", "x1": 166, "y1": 172, "x2": 226, "y2": 172},
    {"id": "battery", "type": "box", "color": "green", "x": 232, "y": 140, "w": 130, "h": 64, "text": "Battery pack"},
    {"id": "a2", "type": "arrow", "color": "ink", "x1": 368, "y1": 172, "x2": 428, "y2": 172},
    {"id": "phone", "type": "box", "color": "purple", "x": 434, "y": 140, "w": 130, "h": 64, "text": "Phone"},
    {
        "id": "note",
        "type": "text",
        "color": "red",
        "x": 30,
        "y": 250,
        "text": "Panel clips off; the battery stays in the bag",
    },
    {"id": "tick", "type": "pen", "color": "red", "points": [30, 290, 60, 296, 100, 288, 140, 297, 180, 289, 220, 295]},
]


# Same steps as the local demo (frontend/src/lib/seed.ts).
DEMO_GOAL_STEPS = [
    {"id": "g1", "text": "Sketch the panel mount", "done": True},
    {"id": "g2", "text": "Sew a test lid pocket", "done": True},
    {"id": "g3", "text": "Wire the battery and USB port", "done": False},
    {"id": "g4", "text": "Field test on a day hike", "done": False},
    {"id": "g5", "text": "Fix what broke", "done": False},
]


def demo_items(app_name: str, now: datetime | None = None) -> list[dict[str, Any]]:
    """The demo desk, in creation order. A `"@collection"` containerId refers to the desk folder below."""
    now = now or datetime.now(UTC)
    today = now.date()
    call_at = datetime.combine(today + timedelta(days=2), datetime.min.time(), UTC).replace(hour=21)
    return [
        {
            "kind": "sticky",
            "color": "green",
            "x": 100,
            "y": 24,
            "rotation": -1,
            "text": f"Welcome to {app_name}! This demo shows what a desk can hold. "
            "Colors group things: red is due this week, blue is research, green is progress, gold is design. "
            "Pick a color from any item's ⋯ menu. Delete this demo any time from the idea's ⋯ menu.",
        },
        {
            "kind": "note",
            "x": 340,
            "y": 24,
            "title": "The pitch",
            "html": (
                "<p>A day pack with a removable solar panel that charges a phone on the trail. "
                "The panel clips off so the bag still works as a commuter bag during the week.</p>"
                "<ul><li><p>Does the panel survive being folded into the lid pocket?</p></li>"
                "<li><p>Battery in the bag, or charge the phone directly?</p></li>"
                "<li><p>Who already sells this, and at what price?</p></li></ul>"
            ),
        },
        {
            "kind": "sticky",
            "color": "yellow",
            "x": 740,
            "y": 40,
            "rotation": 2,
            "text": "What if the panel doubles as a rain cover?",
        },
        {
            "kind": "todos",
            "accent": "red",
            "x": 980,
            "y": 40,
            "title": "To-dos",
            "todos": [
                {"id": "t1", "text": "Order 20 W flexible panel", "done": False, "due": _day(today, 1)},
                {"id": "t2", "text": "Sketch strap wiring route", "done": False, "due": _day(today, 3)},
                {"id": "t3", "text": "Ask Dana about fabric samples", "done": True, "due": _day(today, 6)},
            ],
        },
        {
            "kind": "goal",
            "accent": "green",
            "x": 100,
            "y": 420,
            "title": "Working prototype",
            "steps": DEMO_GOAL_STEPS,
            "done": 2,
            "total": 5,
        },
        {
            "kind": "reminder",
            "accent": "red",
            "x": 1340,
            "y": 40,
            "text": "Call with battery supplier",
            "at": call_at.isoformat(),
        },
        {
            "kind": "proscons",
            "x": 660,
            "y": 330,
            "title": "Sell direct or through outdoor shops?",
            "pros": ["Higher margin", "We own the customer relationship"],
            "cons": ["We pay to find every customer"],
        },
        {
            "kind": "sheet",
            "x": 1340,
            "y": 220,
            "title": "Parts budget",
            "cells": [
                ["Part", "Qty", "Unit cost", "Total"],
                ["20 W flexible panel", "1", "64", "=B2*C2"],
                ["10 Ah battery pack", "1", "28", "=B3*C3"],
                ["Ripstop fabric (m)", "2", "12", "=B4*C4"],
                ["Total", "", "", "=SUM(D2:D4)"],
            ],
        },
        {
            "kind": "link",
            "accent": "blue",
            "x": 1340,
            "y": 520,
            "url": "https://en.wikipedia.org/wiki/Solar_panel",
            "title": "How solar panels work",
        },
        {
            "kind": "folder",
            "accent": "blue",
            "x": 100,
            "y": 820,
            "title": "Research",
            "entries": [
                {
                    "id": "f-competitors",
                    "parentId": None,
                    "type": "folder",
                    "name": "Competitors",
                    "createdAt": now.isoformat(),
                },
                {
                    "id": "f-suppliers",
                    "parentId": None,
                    "type": "folder",
                    "name": "Supplier quotes",
                    "createdAt": now.isoformat(),
                },
            ],
        },
        {
            "kind": "sketch",
            "accent": "gold",
            "x": 520,
            "y": 620,
            "title": "How the power flows",
            "shapes": DEMO_SKETCH_SHAPES,
        },
        {"kind": "collection", "x": 1000, "y": 330, "title": "Inspiration", "open": False},
        {
            "kind": "sticky",
            "color": "blue",
            "x": 1000,
            "y": 330,
            "text": "Name ideas: Sunpack, Daylight",
            "containerId": "@collection",
        },
    ]


def ensure_onboarded(store: DeskStore, user_id: str, app_name: str) -> bool:
    """Creates the demo idea the first time someone signs in. True if it was created now."""
    # A cheap read first; the conditional write then makes it once-only even if two requests race.
    if store.is_onboarded(user_id) or not store.claim_onboarding(user_id):
        return False
    idea = store.create_idea(
        user_id,
        DEMO_TITLE,
        tags=["demo"],
        description="A day pack with a clip-off solar panel that charges your phone on the trail.",
        priority="medium",
    )
    collection_id: str | None = None
    for item in demo_items(app_name):
        if item.get("containerId") == "@collection":
            item = {**item, "containerId": collection_id}
        created = store.create_item(user_id, idea["id"], item)
        if created["kind"] == "collection":
            collection_id = created["id"]
    return True
