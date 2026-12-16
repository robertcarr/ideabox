"""A person's own quick questions for items (Settings › Quick questions)."""

from tests.test_api_desk import SAM, req


def test_quick_questions_start_empty_and_are_saved_per_person(api):
    assert req(api, "GET", "/me/quick-questions") == (200, {"quickQuestions": {"questions": [], "hideBuiltIn": []}})
    settings = {
        "questions": [
            {"id": "q1", "label": "  Price check ", "prompt": "Is the price realistic?", "scope": "all"},
            {"id": "q1", "label": "Duplicate id", "scope": "all"},
            {"id": "q2", "label": "Pitch it", "scope": "note"},
        ],
        "hideBuiltIn": ["note", "note"],
    }
    status, body = req(api, "PUT", "/me/quick-questions", settings)
    assert status == 200
    assert body["quickQuestions"] == {
        "questions": [
            {"id": "q1", "label": "Price check", "prompt": "Is the price realistic?", "scope": "all"},
            {"id": "q2", "label": "Pitch it", "prompt": "", "scope": "note"},
        ],
        "hideBuiltIn": ["note"],
    }
    assert req(api, "GET", "/me/quick-questions")[1] == body
    assert req(api, "GET", "/me/quick-questions", who=SAM)[1]["quickQuestions"]["questions"] == []


def test_quick_questions_are_checked(api):
    def put(settings):
        return req(api, "PUT", "/me/quick-questions", settings)[0]

    assert put({"questions": [{"id": "q", "label": "x" * 41, "scope": "all"}]}) == 400
    assert put({"questions": [{"id": "q", "label": "Hi", "scope": "Not A Kind"}]}) == 400
    assert put({"questions": [{"id": "q", "label": "Hi", "scope": "all", "extra": 1}]}) == 400
    assert put({"questions": [{"id": f"q{n}", "label": "Hi"} for n in range(41)]}) == 400
    assert put({"questions": [], "hideBuiltIn": ["<script>", "all"]}) == 200  # an odd scope is dropped
    assert req(api, "GET", "/me/quick-questions")[1]["quickQuestions"]["hideBuiltIn"] == ["all"]


def test_the_tour_is_remembered_per_person(api):
    assert req(api, "GET", "/me/tour")[1] == {"tour": {"done": False, "doneAt": None}}
    status, body = req(api, "PUT", "/me/tour", {"done": True})
    assert status == 200 and body["tour"]["done"] is True and body["tour"]["doneAt"]
    assert req(api, "GET", "/me/tour")[1]["tour"]["done"] is True
    assert req(api, "GET", "/me/tour", who=SAM)[1]["tour"]["done"] is False
    assert req(api, "PUT", "/me/tour", {"done": False})[1]["tour"] == {"done": False, "doneAt": None}
    assert req(api, "PUT", "/me/tour", {"done": "maybe"})[0] == 400
