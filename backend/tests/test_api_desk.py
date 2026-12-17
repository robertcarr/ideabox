"""The ideas and items API, end to end through the Lambda handler, with moto DynamoDB."""

import json

import pytest

from tests.test_api import FakeContext, http_event

DANA = {"sub": "dana"}
SAM = {"sub": "sam"}


def req(api, method, path, body=None, who=DANA):
    event = http_event(path, method=method, claims=who)
    if body is not None:
        event["body"] = json.dumps(body)
    res = api.handler(event, FakeContext())
    return res["statusCode"], (json.loads(res["body"]) if res.get("body") else None)


def test_first_visit_gets_the_demo_idea_then_crud(api):
    status, body = req(api, "GET", "/ideas")
    assert status == 200 and [i["title"] for i in body["ideas"]] == ["Demo: Solar backpack"]

    status, body = req(api, "POST", "/ideas", {"title": "Garden sensor"})
    assert status == 201
    idea = body["idea"]
    status, body = req(api, "PATCH", f"/ideas/{idea['id']}", {"tags": ["IoT ", "garden"]})
    assert body["idea"]["tags"] == ["iot", "garden"]

    status, body = req(
        api, "POST", f"/ideas/{idea['id']}/items", {"kind": "sticky", "text": "Soil probe?", "color": "pink"}
    )
    assert status == 201
    item = body["item"]
    status, body = req(
        api, "PATCH", f"/ideas/{idea['id']}/items/{item['id']}", {"patch": {"text": "Soil probe"}, "version": 1}
    )
    assert status == 200 and body["item"]["version"] == 2

    status, body = req(
        api, "PATCH", f"/ideas/{idea['id']}/items/{item['id']}", {"patch": {"text": "stale"}, "version": 1}
    )
    assert status == 409 and body["error"]["code"] == "conflict" and body["current"]["text"] == "Soil probe"

    status, _ = req(api, "POST", f"/ideas/{idea['id']}/moves", {"moves": [{"id": item["id"], "x": 50, "y": 60}]})
    assert status == 200
    status, _ = req(api, "DELETE", f"/ideas/{idea['id']}/items/{item['id']}")
    assert status == 204
    status, body = req(api, "PUT", f"/ideas/{idea['id']}/items/{item['id']}", {**item, "text": "Back"})
    assert status == 200 and body["item"]["text"] == "Back"

    status, body = req(api, "GET", "/dashboard")
    assert status == 200 and len(body["ideas"]) == 2 and body["activity"]

    status, _ = req(api, "DELETE", f"/ideas/{idea['id']}")
    assert status == 204
    assert [i["title"] for i in req(api, "GET", "/ideas")[1]["ideas"]] == ["Demo: Solar backpack"]


def test_other_peoples_ideas_are_404(api):
    idea = req(api, "POST", "/ideas", {"title": "Sam's"}, who=SAM)[1]["idea"]
    assert req(api, "GET", f"/ideas/{idea['id']}/items")[0] == 404
    assert req(api, "DELETE", f"/ideas/{idea['id']}")[0] == 404
    assert req(api, "GET", f"/ideas/{idea['id']}/items", who=SAM)[0] == 200


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        ({"kind": "sticky", "text": "x", "color": "neon"}, 400, "invalid_item"),
        ({"kind": "nope"}, 400, "invalid_item"),
        (
            {"kind": "image", "src": "data:image/webp;base64," + "A" * 400_000, "naturalWidth": 9, "naturalHeight": 9},
            413,
            "too_large",
        ),
    ],
)
def test_bad_items_get_clear_errors(api, body, status, code):
    idea = req(api, "POST", "/ideas", {"title": "I"})[1]["idea"]
    got_status, got = req(api, "POST", f"/ideas/{idea['id']}/items", body)
    assert (got_status, got["error"]["code"]) == (status, code)


def test_bad_request_bodies_are_400(api):
    idea = req(api, "POST", "/ideas", {"title": "I"})[1]["idea"]
    assert req(api, "POST", f"/ideas/{idea['id']}/moves", {"moves": "nope"})[0] == 400
    assert req(api, "PATCH", f"/ideas/{idea['id']}", {"tags": ["x"] * 50})[0] == 400


def test_requires_sign_in(api):
    assert req(api, "GET", "/ideas", who=None)[0] == 401


def test_idea_description_and_priority(api):
    idea = req(api, "POST", "/ideas", {"title": "Kit"})[1]["idea"]
    assert idea["description"] == "" and "priority" not in idea
    status, body = req(
        api, "PATCH", f"/ideas/{idea['id']}", {"description": "  Sensors for gardens ", "priority": "high"}
    )
    assert status == 200 and body["idea"]["description"] == "Sensors for gardens" and body["idea"]["priority"] == "high"
    # Other fields are left alone; null clears the priority.
    body = req(api, "PATCH", f"/ideas/{idea['id']}", {"title": "Garden kit"})[1]
    assert body["idea"]["priority"] == "high" and body["idea"]["description"] == "Sensors for gardens"
    body = req(api, "PATCH", f"/ideas/{idea['id']}", {"priority": None})[1]
    assert "priority" not in body["idea"]
    assert req(api, "PATCH", f"/ideas/{idea['id']}", {"priority": "urgent"})[0] == 400
    assert req(api, "PATCH", f"/ideas/{idea['id']}", {"description": "x" * 281})[0] == 400


def test_an_idea_gets_a_target_date_that_can_be_changed_and_cleared(api):
    idea = req(api, "POST", "/ideas", {"title": "Jam shop"})[1]["idea"]
    assert "targetDate" not in idea and idea["createdAt"]
    status, body = req(api, "PATCH", f"/ideas/{idea['id']}", {"targetDate": "2027-03-01"})
    assert status == 200 and body["idea"]["targetDate"] == "2027-03-01"
    for bad in ("next spring", "2027-02-30", "03/01/2027"):
        assert req(api, "PATCH", f"/ideas/{idea['id']}", {"targetDate": bad})[0] == 400
    # Changing something else keeps it; null clears it.
    assert req(api, "PATCH", f"/ideas/{idea['id']}", {"title": "Jam co"})[1]["idea"]["targetDate"] == "2027-03-01"
    cleared = req(api, "PATCH", f"/ideas/{idea['id']}", {"targetDate": None})[1]["idea"]
    assert "targetDate" not in cleared
    listed = req(api, "GET", "/ideas")[1]["ideas"]
    assert "targetDate" not in next(i for i in listed if i["id"] == idea["id"])


def test_only_the_request_that_sets_up_an_account_reports_it(api):
    """The site sends one analytics sign-up for a new account, on the call that created it."""
    _, body = req(api, "GET", "/ideas", who=SAM)
    assert body["newAccount"] is True
    _, body = req(api, "GET", "/ideas", who=SAM)
    assert "newAccount" not in body
    _, body = req(api, "GET", "/dashboard", who=SAM)
    assert "newAccount" not in body
