import pytest
from pydantic import ValidationError

from ideaboard_core.plugins import KindSpec, Plugin, PluginError, Registry, ToolSpec, default_registry
from ideaboard_core.plugins.core import NoInput, item_text
from ideaboard_core.plugins.proscons import ProsCons


def test_default_registry_has_every_built_in_kind_and_the_bundled_plugins():
    reg = default_registry()
    assert [p.id for p in reg.plugins] == [
        "core",
        "ideaboard.proscons",
        "ideaboard.sketch",
        "ideaboard.plan",
        "ideaboard.research",
    ]
    assert reg.kinds == sorted(
        [
            "note",
            "sticky",
            "image",
            "todos",
            "goal",
            "reminder",
            "sheet",
            "embed",
            "folder",
            "link",
            "collection",
            "proscons",
            "sketch",
            "plan",
        ]
    )
    assert [t.name for t in reg.tools] == [
        "list_ideas",
        "get_idea",
        "list_item_kinds",
        "suggest_item",
        "web_search",
        "read_web_page",
    ]


def test_validates_content_and_ignores_platform_fields():
    reg = default_registry()
    model = reg.validate_item({"kind": "sticky", "text": "Hi", "color": "pink", "x": 10, "id": "i1", "pending": True})
    assert model.model_dump() == {"kind": "sticky", "text": "Hi", "color": "pink"}


@pytest.mark.parametrize(
    "bad",
    [
        {"kind": "sticky", "text": "x", "color": "purple"},  # not a sticky colour
        {"kind": "sticky", "text": "x", "evil": "<script>"},  # unknown field
        {"kind": "goal", "title": "x", "total": -1},  # out of range
        {"kind": "sticky", "text": "x" * 6000},  # too long
    ],
)
def test_rejects_invalid_items(bad):
    with pytest.raises(ValidationError):
        default_registry().validate_item(bad)


def test_rejects_unknown_kinds():
    with pytest.raises(PluginError, match="No plugin defines"):
        default_registry().validate_item({"kind": "nope"})


def test_registry_refuses_duplicates_and_bad_tool_names():
    reg = Registry()
    reg.register(Plugin("a", "A", "1", kinds=[KindSpec("proscons", ProsCons)]))
    with pytest.raises(PluginError, match="already defined"):
        reg.register(Plugin("b", "B", "1", kinds=[KindSpec("proscons", ProsCons)]))
    with pytest.raises(PluginError, match="lower_snake_case"):
        reg.register(Plugin("c", "C", "1", tools=[ToolSpec("Bad-Name", "t", "d", NoInput, lambda c, a: None)]))
    with pytest.raises(PluginError, match="already registered"):
        reg.register(Plugin("a", "A", "1"))


def test_item_text_is_plain_and_skips_platform_fields_and_binaries():
    note = {"id": "n", "kind": "note", "x": 4, "title": "Pitch", "html": "<p>Solar <b>pack</b></p>"}
    assert item_text(note) == "Pitch · Solar pack"
    sticky = {"kind": "sticky", "text": "Rain cover?", "color": "yellow"}
    assert item_text(sticky, ("text",)) == "Rain cover?"  # the colour is not text
    todos = {"kind": "todos", "title": "Do", "todos": [{"id": "1", "text": "Order panel", "done": False}]}
    assert item_text(todos, ("title", "todos")) == "Do · Order panel"
    image = {"kind": "image", "src": "data:image/png;base64,AAAA", "alt": "Sketch", "caption": ""}
    assert item_text(image, ("alt", "caption")) == "Sketch"


def test_goals_have_named_steps_that_the_ai_reads():
    from ideaboard_core.plugins.core import _item_details, item_text

    reg = default_registry()
    goal = {
        "kind": "goal",
        "title": "Prototype",
        "steps": [{"id": "a", "text": "Sew a pocket", "done": True}, {"id": "b", "text": "Wire it", "done": False}],
        "done": 1,
        "total": 2,
    }
    assert reg.validate_item(goal).steps[0].text == "Sew a pocket"
    assert item_text(goal, ("title", "steps")) == "Prototype · Sew a pocket · Wire it"
    assert _item_details(goal)["steps"] == [{"text": "Sew a pocket", "done": True}, {"text": "Wire it", "done": False}]
    # Goals saved before steps existed still validate, and an empty goal is allowed.
    assert reg.validate_item({"kind": "goal", "title": "Old", "done": 2, "total": 5}).steps is None
    assert reg.validate_item({"kind": "goal", "title": "Empty", "steps": [], "done": 0, "total": 0}).total == 0
    with pytest.raises(ValueError):
        reg.validate_item(
            {"kind": "goal", "title": "x", "steps": [{"id": "a", "text": "t", "done": True, "color": "red"}]}
        )
