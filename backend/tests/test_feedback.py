"""Product feedback: the store and the API route."""

from ideaboard_core.feedback_store import DAILY_LIMIT, FeedbackStore
from tests.test_api_desk import SAM, req


def test_feedback_is_kept_by_month_with_who_sent_it(api):
    status, body = req(
        api,
        "POST",
        "/feedback",
        {"rating": 4, "kind": "missing", "message": "  A calendar view  ", "view": "idea", "appVersion": "abc123"},
    )
    assert status == 201 and body["feedback"]["id"].startswith("fb-")
    month = body["feedback"]["createdAt"][:7]
    [saved] = FeedbackStore("ideaboard-test").list_month(month)
    assert saved["userId"] == "dana" and saved["rating"] == 4 and saved["kind"] == "missing"
    assert saved["message"] == "A calendar view" and saved["view"] == "idea" and saved["appVersion"] == "abc123"


def test_feedback_needs_a_rating_and_a_known_kind_and_has_limits(api):
    assert req(api, "POST", "/feedback", {"message": "no rating"})[0] == 400
    assert req(api, "POST", "/feedback", {"rating": 6})[0] == 400
    assert req(api, "POST", "/feedback", {"rating": 3, "kind": "rant"})[0] == 400
    assert req(api, "POST", "/feedback", {"rating": 3, "message": "x" * 4001})[0] == 400
    for _ in range(DAILY_LIMIT):
        assert req(api, "POST", "/feedback", {"rating": 5}, who=SAM)[0] == 201
    status, body = req(api, "POST", "/feedback", {"rating": 5}, who=SAM)
    assert status == 429 and body["error"]["code"] == "daily_limit"
    assert req(api, "POST", "/feedback", {"rating": 5})[0] == 201  # per person
