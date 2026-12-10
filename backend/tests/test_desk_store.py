"""The DynamoDB store, against moto: isolation, validation, versions, activity, onboarding."""

import pytest

from ideaboard_core.desk_store import DeskStore, VersionConflict
from ideaboard_core.items import ItemError
from ideaboard_core.onboarding import DEMO_TITLE, demo_items, ensure_onboarded
from ideaboard_core.plugins import default_registry
from ideaboard_core.repository import NotFound


@pytest.fixture
def store(ddb_table):
    return DeskStore("ideaboard-test", default_registry(), resource=ddb_table)


def sticky(text="Hi", **extra):
    return {"kind": "sticky", "text": text, "color": "yellow", **extra}


def test_ideas_are_listed_per_person_in_creation_order(store):
    a = store.create_idea("dana", "First")
    store.create_idea("dana", "Second")
    store.create_idea("sam", "Sam's")
    assert [i["title"] for i in store.list_idea_dicts("dana")] == ["First", "Second"]
    assert [i["title"] for i in store.list_idea_dicts("sam")] == ["Sam's"]
    assert a["color"] == "teal" and store.list_idea_dicts("dana")[1]["color"] == "amber"
    assert store.create_idea("dana", "   ")["title"] == "Untitled idea"


def test_someone_elses_idea_looks_missing_for_every_operation(store):
    idea = store.create_idea("sam", "Secret")
    item = store.create_item("sam", idea["id"], sticky())
    for call in (
        lambda: store.list_item_dicts("dana", idea["id"]),
        lambda: store.create_item("dana", idea["id"], sticky()),
        lambda: store.update_item("dana", idea["id"], item["id"], {"text": "pwned"}),
        lambda: store.delete_item("dana", idea["id"], item["id"]),
        lambda: store.update_idea("dana", idea["id"], {"title": "pwned"}),
        lambda: store.delete_idea("dana", idea["id"]),
    ):
        with pytest.raises(NotFound):
            call()
    assert store.list_item_dicts("sam", idea["id"])[0]["text"] == "Hi"


def test_creates_items_on_top_with_server_ids_and_versions(store):
    idea = store.create_idea("dana", "I")
    a = store.create_item("dana", idea["id"], sticky("a", id="client-chosen", z=999, version=7))
    b = store.create_item("dana", idea["id"], sticky("b"))
    assert a["id"].startswith("item-") and a["id"] != "client-chosen"
    assert (a["z"], b["z"]) == (1, 2)
    assert a["version"] == 1 and a["ideaId"] == idea["id"]


def test_validates_items_and_refuses_what_is_wrong(store):
    idea = store.create_idea("dana", "I")
    with pytest.raises(ItemError, match="No plugin defines"):
        store.create_item("dana", idea["id"], {"kind": "malware"})
    with pytest.raises(ItemError, match="Invalid"):
        store.create_item("dana", idea["id"], sticky(color="neon"))
    with pytest.raises(ItemError, match="Invalid x"):
        store.create_item("dana", idea["id"], sticky(x=99_999))
    # The realistic oversize case is a big pasted image (its data URL), until file storage in M2.
    big_image = {
        "kind": "image",
        "src": "data:image/webp;base64," + "A" * 400_000,
        "naturalWidth": 10,
        "naturalHeight": 10,
    }
    with pytest.raises(ItemError) as big:
        store.create_item("dana", idea["id"], big_image)
    assert big.value.too_large
    assert store.list_item_dicts("dana", idea["id"]) == []


def test_updates_merge_validate_and_bump_the_version(store):
    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky(containerId="box-1"))
    updated = store.update_item(
        "dana", idea["id"], item["id"], {"text": "new", "containerId": None}, expected_version=1
    )
    assert updated["text"] == "new" and updated["version"] == 2
    assert "containerId" not in updated  # null removes the field
    with pytest.raises(ItemError, match="kind cannot change"):
        store.update_item("dana", idea["id"], item["id"], {"kind": "note"})


def test_a_stale_version_is_a_conflict_carrying_the_latest(store):
    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky("v1"))
    store.update_item("dana", idea["id"], item["id"], {"text": "v2"}, expected_version=1)
    with pytest.raises(VersionConflict) as conflict:
        store.update_item("dana", idea["id"], item["id"], {"text": "lost update"}, expected_version=1)
    assert conflict.value.current["text"] == "v2"
    assert conflict.value.current["version"] == 2


def test_moves_restore_and_delete(store):
    idea = store.create_idea("dana", "I")
    a = store.create_item("dana", idea["id"], sticky("a"))
    moved = store.move_items("dana", idea["id"], [{"id": a["id"], "x": 300, "y": 400}])
    assert (moved[0]["x"], moved[0]["y"]) == (300, 400)
    store.delete_item("dana", idea["id"], a["id"])
    assert store.list_item_dicts("dana", idea["id"]) == []
    back = store.restore_item("dana", idea["id"], a["id"], moved[0])
    assert back["id"] == a["id"] and back["x"] == 300


def test_deleting_an_idea_removes_its_items_and_activity(store, ddb_table):
    idea = store.create_idea("dana", "I")
    store.create_item("dana", idea["id"], sticky())
    store.delete_idea("dana", idea["id"])
    assert store.list_idea_dicts("dana") == []
    left = ddb_table.Table("ideaboard-test").scan()["Items"]
    assert [r for r in left if r["PK"] == f"IDEA#{idea['id']}"] == []


def test_counts_activity_per_day(store):
    idea = store.create_idea("dana", "I")  # 1
    item = store.create_item("dana", idea["id"], sticky())  # 2
    store.update_item("dana", idea["id"], item["id"], {"text": "x"})  # 3
    act = store.activity(idea["id"])
    assert sum(act["days"].values()) == 3
    assert act["lastAt"]


def test_dashboard_has_everything_home_needs(store):
    idea = store.create_idea("dana", "I")
    store.create_item("dana", idea["id"], sticky())
    dash = store.dashboard("dana")
    assert [i["id"] for i in dash["ideas"]] == [idea["id"]]
    assert len(dash["items"]) == 1
    assert idea["id"] in dash["activity"]


def test_onboarding_creates_one_valid_demo_idea_once(store):
    assert ensure_onboarded(store, "newbie", "Ideaboard") is True
    assert ensure_onboarded(store, "newbie", "Ideaboard") is False
    ideas = store.list_idea_dicts("newbie")
    assert [i["title"] for i in ideas] == [DEMO_TITLE]
    items = store.list_item_dicts("newbie", ideas[0]["id"])
    assert len(items) == len(demo_items("Ideaboard"))
    kinds = {i["kind"] for i in items}
    assert {"note", "sticky", "todos", "goal", "reminder", "proscons", "sheet", "link", "folder", "collection"} <= kinds
    box = next(i for i in items if i["kind"] == "collection")
    assert any(i.get("containerId") == box["id"] for i in items)
    welcome = next(i for i in items if i["kind"] == "sticky" and i["color"] == "green")
    assert "Welcome to Ideaboard!" in welcome["text"]


def test_rolling_up_is_kept_and_cleared(store):
    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky())
    rolled = store.update_item("dana", idea["id"], item["id"], {"collapsed": True}, item["version"])
    assert rolled["collapsed"] is True
    expanded = store.update_item("dana", idea["id"], item["id"], {"collapsed": None}, rolled["version"])
    assert "collapsed" not in expanded


def test_item_color_is_kept_validated_and_cleared(store):
    from ideaboard_core.items import ItemError

    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky(accent="blue"))
    assert item["accent"] == "blue"
    with pytest.raises(ItemError):
        store.update_item("dana", idea["id"], item["id"], {"accent": "chartreuse"}, item["version"])
    cleared = store.update_item("dana", idea["id"], item["id"], {"accent": None}, item["version"])
    assert "accent" not in cleared


def test_item_width_is_kept_within_limits_and_cleared(store):
    from ideaboard_core.items import ItemError

    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky())
    wide = store.update_item("dana", idea["id"], item["id"], {"width": 480}, item["version"])
    assert wide["width"] == 480
    for bad in (100, 5000, "wide"):
        with pytest.raises(ItemError):
            store.update_item("dana", idea["id"], item["id"], {"width": bad}, wide["version"])
    reset = store.update_item("dana", idea["id"], item["id"], {"width": None}, wide["version"])
    assert "width" not in reset


def test_demo_desk_shows_colored_items_and_a_sketch(store):
    ensure_onboarded(store, "newbie", "Ideaboard")
    idea = store.list_idea_dicts("newbie")[0]
    items = store.list_items("newbie", idea["id"])
    colors = {i["accent"] for i in items if i.get("accent")}
    assert {"red", "blue", "green", "gold"} <= colors  # several colors, so grouping is visible
    sketch = next(i for i in items if i["kind"] == "sketch")
    assert sketch["accent"] == "gold" and len(sketch["shapes"]) >= 5
    welcome = next(i for i in items if i["kind"] == "sticky" and "Welcome" in i["text"])
    assert "Colors group things" in welcome["text"]


def test_the_ai_sees_when_an_idea_started_and_its_target_date(store):
    from ideaboard_core.auth import Principal
    from ideaboard_core.plugins import default_registry
    from ideaboard_core.plugins.base import ToolContext

    idea = store.create_idea("dana", "Jam shop")
    store.update_idea("dana", idea["id"], {"targetDate": "2027-03-01"})
    ctx = ToolContext(principal=Principal(user_id="dana"), repo=store, app_name="Ideaboard")
    tools = default_registry()
    listed = tools.tool("list_ideas").handler(ctx, tools.tool("list_ideas").input_model())["ideas"][0]
    assert listed["targetDate"] == "2027-03-01" and listed["started"] == idea["createdAt"][:10]
    one = tools.tool("get_idea").handler(ctx, tools.tool("get_idea").input_model(idea_id=idea["id"]))["idea"]
    assert one["targetDate"] == "2027-03-01"


def test_items_without_a_title_can_be_named_and_the_ai_sees_the_name(store):
    from ideaboard_core.auth import Principal
    from ideaboard_core.items import ItemError
    from ideaboard_core.plugins import default_registry
    from ideaboard_core.plugins.base import ToolContext

    idea = store.create_idea("dana", "I")
    item = store.create_item("dana", idea["id"], sticky())
    named = store.update_item("dana", idea["id"], item["id"], {"name": "Big question"}, item["version"])
    assert named["name"] == "Big question"
    with pytest.raises(ItemError):
        store.update_item("dana", idea["id"], item["id"], {"name": "x" * 121}, named["version"])
    ctx = ToolContext(principal=Principal(user_id="dana"), repo=store, app_name="Ideaboard")
    get_idea = default_registry().tool("get_idea")
    seen = get_idea.handler(ctx, get_idea.input_model(idea_id=idea["id"]))["items"][0]
    assert seen["name"] == "Big question"
    cleared = store.update_item("dana", idea["id"], item["id"], {"name": None}, named["version"])
    assert "name" not in cleared
