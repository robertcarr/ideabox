"""A note to the team for every new account, sent once, and never in the way of signing in."""

from datetime import UTC, datetime

import pytest

from ideaboard_core.notifications import person_from_pool, signup_message
from tests.test_api_desk import SAM, req


@pytest.fixture
def notify_api(api, monkeypatch):
    from ideaboard_core.config import get_settings

    monkeypatch.setenv("SIGNUP_NOTIFY_TO", "info@example.com")
    monkeypatch.setenv("NOTIFY_FROM", "Floatyard <notifications@floatyard.net>")
    monkeypatch.setenv("USER_POOL_ID", "us-west-2_pool")
    get_settings.cache_clear()
    sent: list[tuple] = []
    monkeypatch.setattr(
        api,
        "person_from_pool",
        lambda pool, username: {"email": "dana@example.com", "name": "Dana", "signedUpWith": "Google"},
    )
    monkeypatch.setattr(api, "send_email", lambda sender, to, subject, text: sent.append((sender, to, subject, text)))
    api.sent = sent
    yield api
    get_settings.cache_clear()


def test_a_new_account_sends_one_note_to_the_team(notify_api):
    assert req(notify_api, "GET", "/dashboard")[0] == 200  # first visit: account set up
    assert req(notify_api, "GET", "/ideas")[0] == 200  # later visits send nothing
    assert len(notify_api.sent) == 1
    sender, to, subject, text = notify_api.sent[0]
    assert to == "info@example.com" and sender.endswith("<notifications@floatyard.net>")
    assert subject.startswith("New Floatyard sign-up: Dana") and "dana@example.com" in text and "Google" in text
    req(notify_api, "GET", "/ideas", who=SAM)  # someone else's first visit
    assert len(notify_api.sent) == 2


def test_a_failed_note_never_stops_sign_in(notify_api, monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("SES is down")

    monkeypatch.setattr(notify_api, "send_email", broken)
    status, body = req(notify_api, "GET", "/dashboard")
    assert status == 200 and body["ideas"]  # the demo idea is there


def test_no_notes_where_none_are_set_up(api, monkeypatch):
    calls = []
    monkeypatch.setattr(api, "send_email", lambda *a: calls.append(a))
    assert req(api, "GET", "/dashboard")[0] == 200 and calls == []


def test_the_note_names_the_person_and_marks_non_prod_stages():
    when = datetime(2026, 12, 16, 21, 5, tzinfo=UTC)
    subject, text = signup_message("Floatyard", "dev", {"email": "a@b.c", "name": "", "signedUpWith": "email"}, when)
    assert subject == "New Floatyard sign-up: a@b.c (dev)"
    assert "Name:      (not given)" in text and "with email, 2026-12-16 21:05 UTC" in text


def test_the_person_is_read_from_the_user_pool():
    class Pool:
        def admin_get_user(self, UserPoolId, Username):
            assert (UserPoolId, Username) == ("pool", "google_123")
            return {"UserAttributes": [{"Name": "email", "Value": "x@y.z"}, {"Name": "name", "Value": "Xi"}]}

    assert person_from_pool("pool", "google_123", cognito=Pool()) == {
        "email": "x@y.z",
        "name": "Xi",
        "signedUpWith": "Google",
    }
