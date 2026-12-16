"""The Project plan item: tasks on a timeline (a Gantt chart), checked and read by the AI."""

from ideaboard_core.plugins import default_registry
from ideaboard_core.plugins.core import item_details, item_text
from tests.test_api_desk import req

PLAN = {
    "kind": "plan",
    "title": "Launch",
    "x": 120,
    "y": 40,
    "tasks": [
        {"id": "t1", "text": "Build prototype", "start": "2027-01-04", "end": "2027-01-15", "progress": 50},
        {"id": "t2", "text": "Test with 5 hikers", "start": "2027-01-18", "end": "2027-01-22"},
        {"id": "m1", "text": "Go / no-go", "start": "2027-01-25", "end": "2027-01-25", "type": "milestone"},
    ],
    "links": [{"id": "l1", "source": "t1", "target": "t2", "type": "e2s"}],
}


def test_a_plan_is_saved_and_its_parts_are_checked(api):
    idea = req(api, "POST", "/ideas", {"title": "Solar pack"})[1]["idea"]["id"]
    status, body = req(api, "POST", f"/ideas/{idea}/items", PLAN)
    assert status == 201 and [t["id"] for t in body["item"]["tasks"]] == ["t1", "t2", "m1"]

    def refused(**change):
        return req(api, "POST", f"/ideas/{idea}/items", {**PLAN, **change})[0] == 400

    backwards = {**PLAN["tasks"][0], "start": "2027-02-01", "end": "2027-01-01"}
    assert refused(tasks=[backwards])
    assert refused(links=[{"id": "l1", "source": "t1", "target": "nope"}])
    assert refused(links=[{"id": "l1", "source": "t1", "target": "t1"}])
    assert refused(tasks=[PLAN["tasks"][0], {**PLAN["tasks"][1], "parent": "ghost"}])
    assert refused(tasks=[PLAN["tasks"][0], PLAN["tasks"][0]])
    assert refused(tasks=[{**PLAN["tasks"][0], "progress": 120}])


def test_the_ai_reads_the_tasks_and_the_schedule():
    item = {**PLAN, "id": "p1"}
    registry = default_registry()
    assert "Build prototype" in item_text(item, registry.kind("plan").text_fields)
    details = item_details(registry, item)
    assert details["tasks"] == 3 and details["from"] == "2027-01-04" and details["to"] == "2027-01-25"
    assert details["progress"] == 17 and details["dependencies"] == 1
    assert details["schedule"][0] == {
        "task": "Build prototype",
        "start": "2027-01-04",
        "end": "2027-01-15",
        "progress": 50,
    }
