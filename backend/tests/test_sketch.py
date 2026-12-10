"""The Sketch item: validation of its shapes, and what the AI reads from it."""

import pytest

from ideaboard_core.auth import Principal
from ideaboard_core.desk_store import DeskStore
from ideaboard_core.plugins import default_registry
from ideaboard_core.plugins.base import ToolContext
from tests.test_api_desk import req

DIAGRAM = [
    {"id": "a", "type": "box", "color": "blue", "x": 40, "y": 40, "w": 120, "h": 64, "text": "Customer"},
    {"id": "b", "type": "oval", "color": "ink", "x": 300, "y": 40, "w": 120, "h": 64, "text": "Shop"},
    {"id": "c", "type": "arrow", "color": "red", "x1": 160, "y1": 72, "x2": 300, "y2": 72},
    {"id": "d", "type": "pen", "color": "green", "points": [10, 10, 20, 25.5, 30, 12]},
    {"id": "e", "type": "text", "color": "ink", "x": 40, "y": 200, "text": "Orders by phone"},
    {"id": "f", "type": "line", "x1": 0, "y1": 300, "x2": 600, "y2": 300},
]


def sketch(**over):
    return {"kind": "sketch", "title": "Order flow", "shapes": DIAGRAM} | over


def test_a_diagram_is_valid():
    model = default_registry().validate_item(sketch())
    assert len(model.shapes) == 6 and model.shapes[5].color == "ink"  # color defaults to ink


@pytest.mark.parametrize(
    "bad",
    [
        {"id": "x", "type": "box", "color": "#ff0000", "x": 0, "y": 0, "w": 1, "h": 1},  # colors are names only
        {"id": "x", "type": "box", "color": "red", "x": 0, "y": 0, "w": 1, "h": 1, "style": "fill:red"},  # no extras
        {"id": "x", "type": "pen", "points": [1]},  # a stroke needs a point
        {"id": "x", "type": "text", "x": 0, "y": 0, "text": ""},  # empty text is removed, not kept
        {"id": "x", "type": "star", "x": 0, "y": 0},  # unknown shape
        {"id": "x", "type": "line", "x1": 0, "y1": 0, "x2": 99999, "y2": 0},  # far off the canvas
    ],
)
def test_bad_shapes_are_refused(bad):
    with pytest.raises(ValueError):
        default_registry().validate_item(sketch(shapes=[bad]))


def test_too_many_shapes_are_refused():
    shapes = [{"id": f"s{n}", "type": "line", "x1": 0, "y1": 0, "x2": 1, "y2": 1} for n in range(401)]
    with pytest.raises(ValueError):
        default_registry().validate_item(sketch(shapes=shapes))


def test_the_ai_reads_the_words_and_what_the_sketch_is_made_of(ddb_table):
    store = DeskStore("ideaboard-test", default_registry())
    idea = store.create_idea("dana", "Bakery")
    store.create_item("dana", idea["id"], sketch())
    registry = default_registry()
    ctx = ToolContext(principal=Principal(user_id="dana"), repo=store, app_name="Ideaboard")
    get_idea = registry.tool("get_idea")
    item = get_idea.handler(ctx, get_idea.input_model(idea_id=idea["id"]))["items"][0]
    assert item["kind"] == "sketch"
    assert item["text"] == "Order flow · Customer · Shop · Orders by phone"
    assert item["details"] == {"shapes": {"boxes": 1, "ovals": 1, "arrows": 1, "freehand strokes": 1, "lines": 1}}


def test_sketches_save_through_the_api(api):
    status, body = req(api, "POST", "/ideas", {"title": "Bakery"})
    idea_id = body["idea"]["id"]
    status, body = req(api, "POST", f"/ideas/{idea_id}/items", sketch() | {"x": 10, "y": 10})
    assert status == 201, body
    assert body["item"]["shapes"][0]["text"] == "Customer"
    bad = sketch(shapes=[{"id": "x", "type": "box", "color": "url(#evil)", "x": 0, "y": 0, "w": 1, "h": 1}])
    assert req(api, "POST", f"/ideas/{idea_id}/items", bad | {"x": 10, "y": 10})[0] == 400
