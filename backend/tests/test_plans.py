"""Plans and AI allowances: the trial, Free and Pro, monthly and daily limits, and the API."""

from datetime import UTC, datetime, timedelta

import pytest

from ideaboard_core.plans import FOUNDING_SEATS, PLANS, TRIAL_DAYS, AiLimitReached, PlanStore
from tests.test_api_desk import req

NOW = datetime(2026, 12, 10, 15, 0, tzinfo=UTC)


@pytest.fixture
def plans(ddb_table):
    return PlanStore("ideaboard-test")


def onboard(plans, user, when):
    plans.table.put_item(Item={"PK": f"USER#{user}", "SK": "PROFILE", "onboardedAt": when.isoformat()})


def test_new_people_try_pro_for_a_week_then_move_to_free(plans):
    assert TRIAL_DAYS == 7
    onboard(plans, "dana", NOW)
    sub = plans.subscription("dana", NOW + timedelta(days=6))
    assert sub["plan"].id == "pro" and sub["onTrial"] and sub["trialEndsAt"].startswith("2026-12-17")
    after = plans.subscription("dana", NOW + timedelta(days=8))
    assert after["plan"].id == "free" and not after["onTrial"] and after["trialEndsAt"].startswith("2026-12-17")
    # Someone whose first sign-in is just happening is starting the trial.
    assert plans.subscription("newcomer", NOW)["onTrial"] is True


def test_a_chosen_plan_wins_over_the_trial_and_can_be_removed(plans):
    onboard(plans, "dana", NOW - timedelta(days=30))
    plans.set_plan("dana", "pro", source="admin", updated_by="rob")
    assert plans.subscription("dana", NOW)["plan"].id == "pro" and not plans.subscription("dana", NOW)["onTrial"]
    plans.set_plan("dana", None, source="admin", updated_by="rob")
    assert plans.subscription("dana", NOW)["plan"].id == "free"
    with pytest.raises(ValueError):
        plans.set_plan("dana", "gold", source="admin", updated_by="rob")  # type: ignore[arg-type]


def test_free_has_a_small_monthly_allowance(plans):
    plans.set_plan("dana", "free", source="admin", updated_by="rob")
    free = PLANS["free"]
    days = [NOW + timedelta(days=d // free.ai_per_day) for d in range(free.ai_per_month)]  # spread over days
    for when in days:
        plans.take_ai_slot("dana", safety_daily_cap=50, now=when)
    with pytest.raises(AiLimitReached) as err:
        plans.take_ai_slot("dana", safety_daily_cap=50, now=days[-1] + timedelta(days=1))
    assert err.value.period == "month" and err.value.limit == free.ai_per_month
    # A new month starts again.
    plans.take_ai_slot("dana", safety_daily_cap=50, now=datetime(2027, 1, 2, tzinfo=UTC))


def test_the_daily_limit_does_not_use_up_the_month(plans):
    plans.set_plan("dana", "free", source="admin", updated_by="rob")
    for _ in range(PLANS["free"].ai_per_day):
        plans.take_ai_slot("dana", safety_daily_cap=50, now=NOW)
    with pytest.raises(AiLimitReached) as err:
        plans.take_ai_slot("dana", safety_daily_cap=50, now=NOW)
    assert err.value.period == "day"
    assert plans.ai_usage("dana", NOW) == {"today": PLANS["free"].ai_per_day, "month": PLANS["free"].ai_per_day}


def test_pro_is_larger_but_capped_and_the_stack_cap_applies_to_every_plan(plans):
    plans.set_plan("dana", "pro", source="admin", updated_by="rob")
    assert PLANS["pro"].ai_per_month > PLANS["free"].ai_per_month * 10
    for _ in range(3):
        plans.take_ai_slot("dana", safety_daily_cap=3, now=NOW)
    with pytest.raises(AiLimitReached) as err:
        plans.take_ai_slot("dana", safety_daily_cap=3, now=NOW)
    assert err.value.period == "day" and err.value.limit == 3


def test_api_shows_the_plan_and_explains_a_used_up_allowance(assistant_api):
    api = assistant_api  # AI_DAILY_QUESTIONS is 2 here
    overview = req(api, "GET", "/me/plan")[1]["plan"]
    assert overview["plan"]["id"] == "pro" and overview["onTrial"] is True
    assert overview["plan"]["aiPerDay"] == 2  # the stack's cap
    assert [p["id"] for p in overview["plans"]] == ["free", "pro"] and overview["plans"][1]["priceMonth"] == 12
    assert overview["usage"] == {"aiToday": 0, "aiMonth": 0}

    PlanStore("ideaboard-test").set_plan("dana", "free", source="admin", updated_by="rob")
    store = PlanStore("ideaboard-test")
    month = datetime.now(UTC).strftime("%Y-%m")
    store.table.put_item(Item={"PK": "USER#dana", "SK": f"AIMONTH#{month}", "count": PLANS["free"].ai_per_month})
    status, body = req(api, "POST", "/assistant/questions", {"question": "Hi"})
    assert status == 429 and body["error"]["code"] == "monthly_limit"
    assert "Pro includes 600 a month" in body["error"]["message"] and "Plan & usage" in body["error"]["message"]
    assert req(api, "GET", "/me/plan")[1]["plan"]["usage"]["aiMonth"] == PLANS["free"].ai_per_month


def test_the_homepage_shows_the_same_plans_as_the_server():
    """frontend/src/config/plans.ts is shown before sign-in; it must match PLANS and TRIAL_DAYS here."""
    import re
    from pathlib import Path

    source = (Path(__file__).resolve().parents[2] / "frontend" / "src" / "config" / "plans.ts").read_text()
    assert re.search(r"TRIAL_DAYS = (\d+);", source).group(1) == str(TRIAL_DAYS)
    assert re.search(r"FOUNDING_SEATS = (\d+);", source).group(1) == str(FOUNDING_SEATS)
    for plan in PLANS.values():
        line = next(line for line in source.splitlines() if f"id: '{plan.id}', name:" in line)
        shown = {k: int(v) for k, v in re.findall(r"(priceMonth|priceYear|aiPerMonth|aiPerDay): (\d+)", line)}
        assert shown == {
            "priceMonth": plan.price_month,
            "priceYear": plan.price_year,
            "aiPerMonth": plan.ai_per_month,
            "aiPerDay": plan.ai_per_day,
        }, f"frontend/src/config/plans.ts shows different numbers for {plan.name}"
        assert f"name: '{plan.name}'" in line and f"blurb: '{plan.blurb}'" in line


# ---- Founding members -------------------------------------------------------------------------


def test_founding_spots_are_counted_once_and_never_pass_the_limit(ddb_table, monkeypatch):
    from ideaboard_core import plans
    from ideaboard_core.plans import FoundingFull, PlanStore

    monkeypatch.setattr(plans, "FOUNDING_SEATS", 2)
    store = PlanStore("ideaboard-test")
    assert store.founding()["left"] == 2
    assert store.claim_founding_seat("dana", source="admin", updated_by="me") is True
    assert store.claim_founding_seat("dana", source="admin", updated_by="me") is False  # already has one
    assert store.subscription("dana")["plan"].id == "founding"
    assert store.claim_founding_seat("sam", source="admin", updated_by="me") is True
    with pytest.raises(FoundingFull):
        store.claim_founding_seat("lee", source="admin", updated_by="me")
    assert store.subscription("lee")["plan"].id != "founding"
    assert store.founding() | {"price": None} == {"seats": 2, "taken": 2, "left": 0, "price": None}
    # Spots are not given back: leaving the plan does not free one.
    store.set_plan("dana", "pro", source="admin", updated_by="me")
    assert store.founding()["left"] == 0
    with pytest.raises(ValueError, match="claim_founding_seat"):
        store.set_plan("lee", "founding", source="admin", updated_by="me")


def test_founding_pro_has_pro_allowances_at_half_price():
    assert PLANS["founding"].ai_per_month == PLANS["pro"].ai_per_month
    assert PLANS["founding"].ai_per_day == PLANS["pro"].ai_per_day
    assert PLANS["founding"].price_month * 2 == PLANS["pro"].price_month
    assert PLANS["founding"].price_year * 2 == PLANS["pro"].price_year


def test_the_homepage_can_read_the_founding_offer_without_signing_in(api):
    status, body = req(api, "GET", "/founding", who=None)
    assert status == 200 and body["founding"]["seats"] == 100 and body["founding"]["left"] == 100
    assert body["founding"]["price"]["priceMonth"] == 6
