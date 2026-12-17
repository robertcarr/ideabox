"""The admin area: usage counters, the table census, account states, Cognito, and the admin Lambda."""

import json
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace as NS

import pytest

from ideaboard_core.admin import (
    AdminArea,
    Census,
    Directory,
    MetricQuery,
    Resources,
    account_state,
    metric_series,
    recent_errors,
    scan_census,
)
from ideaboard_core.usage_stats import UsageStats

NOW = datetime(2026, 12, 17, 15, 0, tzinfo=UTC)
TABLE = "ideaboard-test"


class EmptyCloudWatch:
    def get_metric_data(self, **_):
        return {"MetricDataResults": []}


@pytest.fixture
def cognito(ddb_table):
    import boto3

    client = boto3.client("cognito-idp", region_name="us-west-2")
    pool = client.create_user_pool(PoolName="test", UsernameAttributes=["email"])["UserPool"]["Id"]
    client.create_group(GroupName="platform-admins", UserPoolId=pool)
    return NS(client=client, pool=pool)


def add_person(cognito, email: str, name: str = "") -> str:
    res = cognito.client.admin_create_user(
        UserPoolId=cognito.pool,
        Username=email,
        UserAttributes=[{"Name": "email", "Value": email}, {"Name": "name", "Value": name or email}],
        MessageAction="SUPPRESS",
    )
    return next(a["Value"] for a in res["User"]["Attributes"] if a["Name"] == "sub")


def put(ddb_table, **item):
    ddb_table.Table(TABLE).put_item(Item=item)


# ---- Usage counters -----------------------------------------------------------------------------


def test_active_people_are_counted_once_per_day(ddb_table):
    stats = UsageStats(TABLE, ddb_table)
    put(ddb_table, PK="USER#u1", SK="PROFILE", onboardedAt="2026-12-01T00:00:00Z")
    assert stats.record_active("u1", NOW)
    assert not stats.record_active("u1", NOW)  # already counted by this instance
    UsageStats(TABLE, ddb_table).record_active("u1", NOW)  # another instance: the set keeps it distinct
    stats.record_active("u2", NOW)
    stats.record_active("u1", NOW + timedelta(days=1))
    days = stats.days(date(2026, 12, 17), date(2026, 12, 18))
    assert days["2026-12-17"]["active"] == 2
    assert days["2026-12-18"]["active"] == 1
    profile = ddb_table.Table(TABLE).get_item(Key={"PK": "USER#u1", "SK": "PROFILE"})["Item"]
    assert profile["lastSeenAt"] == "2026-12-18T15:00:00Z"
    # Someone not yet onboarded gets no PROFILE (that would skip their onboarding).
    assert "Item" not in ddb_table.Table(TABLE).get_item(Key={"PK": "USER#u2", "SK": "PROFILE"})


def test_ai_usage_adds_up_per_day(ddb_table):
    stats = UsageStats(TABLE, ddb_table)
    stats.record_ai("question", {"input_tokens": 1000, "output_tokens": 200, "cache_read_input_tokens": 50}, now=NOW)
    stats.record_ai("preview", {"input_tokens": 300, "output_tokens": 40}, now=NOW)
    stats.record_ai("question", None, ok=False, now=NOW)
    day = stats.days(date(2026, 12, 17), date(2026, 12, 17))["2026-12-17"]
    assert day == {
        "aiQuestions": 2,
        "aiPreviews": 1,
        "aiCalls": 2,
        "aiFailures": 1,
        "inputTokens": 1300,
        "outputTokens": 240,
        "cacheReadTokens": 50,
        "active": 0,
    }


# ---- Census and account states -----------------------------------------------------------------


def seed_people(ddb_table):
    put(ddb_table, PK="USER#paid", SK="PROFILE", onboardedAt="2026-11-01T00:00:00Z")
    put(ddb_table, PK="USER#paid", SK="PLAN", plan="pro", source="stripe")
    put(
        ddb_table,
        PK="USER#paid",
        SK="BILLING",
        plan="pro",
        interval="year",
        status="active",
        customerId="cus_1",
    )
    put(ddb_table, PK="USER#founder", SK="PROFILE", onboardedAt="2026-11-02T00:00:00Z")
    put(ddb_table, PK="USER#founder", SK="BILLING", plan="founding", interval="month", status="past_due")
    put(ddb_table, PK="USER#gift", SK="PROFILE", onboardedAt="2026-11-03T00:00:00Z")
    put(ddb_table, PK="USER#gift", SK="PLAN", plan="pro", source="admin")
    put(ddb_table, PK="USER#trial", SK="PROFILE", onboardedAt="2026-12-15T00:00:00Z")
    put(ddb_table, PK="USER#trial", SK="AIMONTH#2026-12", count=7)
    put(ddb_table, PK="USER#lapsed", SK="PROFILE", onboardedAt="2026-12-01T00:00:00Z")
    put(ddb_table, PK="USER#gone", SK="BILLING", plan="pro", interval="month", status="canceled")
    put(ddb_table, PK="USER#gone", SK="PLAN", plan="free", source="stripe")
    put(ddb_table, PK="IDEA#i1", SK="META", GSI1PK="USER#trial", GSI1SK="IDEA#x")
    put(ddb_table, PK="IDEA#i1", SK="ITEM#a", body=json.dumps({"kind": "note"}))
    put(ddb_table, PK="IDEA#i1", SK="ITEM#b", body=json.dumps({"kind": "todo"}))
    put(ddb_table, PK="IDEA#i1", SK="ITEM#c", body=json.dumps({"kind": "note"}))
    put(ddb_table, PK="IDEA#i2", SK="META", GSI1PK="USER#paid", GSI1SK="IDEA#y")


def test_census_and_account_states(ddb_table):
    seed_people(ddb_table)
    census = scan_census(ddb_table.Table(TABLE), NOW)
    assert census.ideas == {"trial": 1, "paid": 1}
    assert census.items == {"trial": 3, "paid": 0}
    assert census.widgets == {"note": 2, "todo": 1}
    assert census.ai_month == {"trial": 7}

    state = {u: account_state(u, census, NOW) for u in ("paid", "founder", "gift", "trial", "lapsed", "gone", "new")}
    assert state["paid"] | {} == state["paid"]
    assert (state["paid"]["state"], state["paid"]["mrr"], state["paid"]["interval"]) == ("paid", 10, "year")
    assert (state["founder"]["state"], state["founder"]["mrr"]) == ("paid", 6)  # past_due still counts
    assert state["gift"]["state"] == "comped"
    assert state["trial"]["state"] == "trial"
    assert state["lapsed"]["state"] == "free"
    assert state["gone"]["state"] == "free"
    assert state["new"]["state"] == "new"


def area(ddb_table, cognito, **kw) -> AdminArea:
    return AdminArea(
        TABLE,
        pool_id=cognito.pool,
        resources=Resources(functions=["fn-api"], http_api_id="api1", table_name=TABLE, access_log_group="/x"),
        resource=ddb_table,
        cognito=cognito.client,
        cloudwatch=kw.get("cloudwatch", EmptyCloudWatch()),
        logs=kw.get("logs"),
    )


def test_overview_counts_revenue_signups_and_feedback(ddb_table, cognito):
    seed_people(ddb_table)
    add_person(cognito, "a@example.com")
    put(
        ddb_table,
        PK="FEEDBACK#2026-12",
        SK="2026-12-16T10:00:00Z#fb-1",
        id="fb-1",
        userId="trial",
        rating=2,
        kind="problem",
        message="Help",
        createdAt="2026-12-16T10:00:00Z",
    )
    UsageStats(TABLE, ddb_table).record_ai("question", {"input_tokens": 10, "output_tokens": 5}, now=NOW)

    out = area(ddb_table, cognito).overview(30, now=NOW)
    # 5 people who opened the app (with a PROFILE) plus 1 in Cognito who never did.
    assert out["accounts"] | {"disabled": 0} == {
        "total": 6,
        "paid": 2,
        "comped": 1,
        "trial": 1,
        "free": 1,
        "new": 1,
        "disabled": 0,
    }
    assert out["revenue"]["mrr"] == 16
    assert out["revenue"]["arr"] == 192
    assert out["revenue"]["pastDue"] == 1
    assert out["revenue"]["subscriptions"] == {"pro_year": 1, "founding_month": 1}
    assert out["signups"]["total"] == 2  # trial (Dec 15) and lapsed (Dec 1) fall in the last 30 days
    assert len(out["activity"]) == 30
    assert out["activity"][-1]["aiQuestions"] == 1
    assert out["activity"][-1]["inputTokens"] == 10
    assert out["support"]["total"] == 1
    assert out["support"]["problems"] == 1
    assert out["content"]["widgets"][0] == {"kind": "note", "count": 2}
    json.dumps(out)  # everything is JSON-ready (no Decimals)


# ---- Cognito ------------------------------------------------------------------------------------


def test_users_join_cognito_and_the_table(ddb_table, cognito):
    uid = add_person(cognito, "b@example.com", "Bea")
    put(
        ddb_table, PK=f"USER#{uid}", SK="PROFILE", onboardedAt="2026-12-16T00:00:00Z", lastSeenAt="2026-12-17T09:00:00Z"
    )
    admin_area = area(ddb_table, cognito)
    admin_area.directory.set_admin(uid, True)

    [user] = admin_area.users(now=NOW)
    assert (user["email"], user["name"], user["state"], user["admin"]) == ("b@example.com", "Bea", "trial", True)
    assert user["lastSeenAt"] == "2026-12-17T09:00:00Z"
    assert user["signedUpWith"] == "email"

    admin_area.directory.set_enabled(uid, False)
    assert admin_area.users(refresh=True, now=NOW)[0]["enabled"] is False
    admin_area.directory.set_enabled(uid, True)
    assert admin_area.users(refresh=True, now=NOW)[0]["enabled"] is True
    with pytest.raises(LookupError):
        Directory(cognito.pool, cognito.client).username_of("nobody")


def test_admins_cannot_change_the_plan_of_someone_paying(ddb_table, cognito):
    seed_people(ddb_table)
    admin_area = area(ddb_table, cognito)
    with pytest.raises(PermissionError):
        admin_area.set_plan("paid", "free", "admin-1")
    assert admin_area.set_plan("lapsed", "pro", "admin-1")["state"] == "comped"
    assert admin_area.set_plan("lapsed", None, "admin-1")["state"] == "free"


# ---- CloudWatch and logs ------------------------------------------------------------------------


def test_metric_series_fills_buckets():
    start = datetime(2026, 12, 17, 0, tzinfo=UTC)

    class Cw:
        def get_metric_data(self, **kw):
            assert kw["MetricDataQueries"][0]["MetricStat"]["Period"] == 3600
            return {
                "MetricDataResults": [
                    {"Id": "a", "Timestamps": [start + timedelta(hours=2)], "Values": [5.0]},
                    {"Id": "b", "Timestamps": [start], "Values": [120.5]},
                ]
            }

    out = metric_series(
        Cw(),
        [MetricQuery("a", "AWS/Lambda", "Errors"), MetricQuery("b", "AWS/Lambda", "Duration", stat="Average")],
        start,
        start + timedelta(hours=4),
        3600,
    )
    assert out == {"a": [0.0, 0.0, 5.0, 0.0], "b": [120.5, None, None, None]}


def test_recent_errors_newest_first():
    class Logs:
        exceptions = NS(ResourceNotFoundException=KeyError)

        def filter_log_events(self, **kw):
            line = {"level": "ERROR", "message": "Answering failed", "exception_name": "ValueError"}
            return {
                "events": [
                    {"timestamp": 1_000, "message": json.dumps(line)},
                    {"timestamp": 5_000, "message": json.dumps({"record": {"status": "timeout"}})},
                ]
            }

    out = recent_errors(Logs(), ["/aws/lambda/ideaboard-dev-assistant"], NOW)
    assert [e["message"] for e in out] == ["Lambda timeout:", "Answering failed"]
    assert out[1]["function"] == "ideaboard-dev-assistant"
    assert out[1]["errorType"] == "ValueError"


def test_account_state_of_a_census_without_records():
    assert account_state("x", Census(), NOW)["state"] == "new"


# ---- The admin Lambda ---------------------------------------------------------------------------


@pytest.fixture
def admin_lambda(ddb_table, cognito, monkeypatch):
    monkeypatch.setenv("STAGE", "test")
    monkeypatch.setenv("TABLE_NAME", TABLE)
    monkeypatch.setenv("USER_POOL_ID", cognito.pool)
    import importlib

    import admin.app as module

    module = importlib.reload(module)
    monkeypatch.setattr(module, "get_area", lambda: area(ddb_table, cognito))
    return module


def call(module, path, method="GET", groups="", sub="me", body=None):
    from tests.test_api import FakeContext, http_event

    event = http_event(path, method, claims={"sub": sub, "cognito:groups": groups})
    if body is not None:
        event["body"] = json.dumps(body)
    res = module.handler(event, FakeContext())
    return res["statusCode"], json.loads(res["body"])


def test_admin_routes_need_the_admin_group(admin_lambda):
    status, body = call(admin_lambda, "/admin/users")
    assert status == 403
    assert body["error"]["code"] == "forbidden"
    status, body = call(admin_lambda, "/admin/users", groups="[platform-admins]")
    assert status == 200
    assert body == {"users": []}


def test_admins_cannot_lock_themselves_out(admin_lambda):
    status, body = call(
        admin_lambda, "/admin/users/me/access", "PUT", groups="[platform-admins]", body={"enabled": False}
    )
    assert (status, body["error"]["code"]) == (409, "own_account")
    status, _ = call(admin_lambda, "/admin/users/me/admin", "PUT", groups="[platform-admins]", body={"admin": False})
    assert status == 409


def test_unknown_people_are_404(admin_lambda):
    status, _ = call(
        admin_lambda, "/admin/users/ghost/access", "PUT", groups="[platform-admins]", body={"enabled": False}
    )
    assert status == 404
