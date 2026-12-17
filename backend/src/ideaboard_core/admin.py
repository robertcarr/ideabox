"""The admin area's data (M6): people and plans, revenue, usage, and how the backend is doing.

Only the `admin` Lambda uses this module; it alone may scan the table, list and disable users in
Cognito, and read CloudWatch. Every route that reaches it is checked for the platform-admins group.

Where each number comes from:
- People, plans, revenue, ideas and widgets: one scan of the table (`census`), cached for a few
  minutes per Lambda instance. Cheap while the table is small; when it grows past a few GB, move
  these to counters kept up to date as records change (DynamoDB Streams).
- Accounts: Cognito (who signed up, how, enabled or not, admins).
- Active people and AI tokens per day: usage_stats.py.
- Sign-ins, errors, latency, email: CloudWatch metrics; recent errors from the Lambdas' logs;
  route popularity from API Gateway's access logs (Logs Insights).

Revenue is at list prices (plans.py), from the Stripe subscription state that billing.py stores;
coupons and taxes are not reflected.
"""

from __future__ import annotations

import json
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import boto3

from .billing import KEEPS_PLAN
from .feedback_store import FeedbackStore
from .plans import FOUNDING_SEATS, PLANS, TRIAL_DAYS, PlanStore
from .usage_stats import UsageStats

ADMIN_GROUP = "platform-admins"
CENSUS_TTL_SECONDS = 300


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(t: datetime) -> str:
    return t.isoformat(timespec="seconds").replace("+00:00", "Z")


def _parse(ts: Any) -> datetime | None:
    if not ts:
        return None
    try:
        t = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=UTC)


# ---- The table census ---------------------------------------------------------------------------


@dataclass
class Census:
    profiles: dict[str, dict[str, Any]] = field(default_factory=dict)
    plans: dict[str, dict[str, Any]] = field(default_factory=dict)
    billing: dict[str, dict[str, Any]] = field(default_factory=dict)
    ai_month: dict[str, int] = field(default_factory=dict)  # this month's AI questions per person
    ideas: dict[str, int] = field(default_factory=dict)  # ideas per person
    items: dict[str, int] = field(default_factory=dict)  # desk items per person
    widgets: Counter[str] = field(default_factory=Counter)  # desk items by kind
    taken_at: datetime = field(default_factory=_now)


def scan_census(table: Any, now: datetime | None = None) -> Census:
    """Reads every record the admin numbers need in one pass over the table."""
    now = now or _now()
    month_sk = f"AIMONTH#{now:%Y-%m}"
    census = Census(taken_at=now)
    owner: dict[str, str] = {}  # idea id -> user id
    items_per_idea: Counter[str] = Counter()
    kwargs: dict[str, Any] = {
        "ProjectionExpression": "PK, SK, GSI1PK, #plan, #source, #status, #interval, onboardedAt, lastSeenAt, "
        "#count, customerId, updatedAt, #body",
        "ExpressionAttributeNames": {
            "#plan": "plan",
            "#source": "source",
            "#status": "status",
            "#interval": "interval",
            "#count": "count",
            "#body": "body",
        },
    }
    while True:
        page = table.scan(**kwargs)
        for rec in page["Items"]:
            pk, sk = str(rec["PK"]), str(rec["SK"])
            if pk.startswith("USER#"):
                uid = pk[5:]
                if sk == "PROFILE":
                    census.profiles[uid] = rec
                elif sk == "PLAN":
                    census.plans[uid] = rec
                elif sk == "BILLING":
                    census.billing[uid] = rec
                elif sk == month_sk:
                    census.ai_month[uid] = int(rec.get("count", 0))
            elif pk.startswith("IDEA#"):
                idea = pk[5:]
                if sk == "META" and str(rec.get("GSI1PK", "")).startswith("USER#"):
                    owner[idea] = str(rec["GSI1PK"])[5:]
                elif sk.startswith("ITEM#"):
                    items_per_idea[idea] += 1
                    try:
                        census.widgets[str(json.loads(rec.get("body") or "{}").get("kind") or "unknown")] += 1
                    except ValueError:
                        census.widgets["unknown"] += 1
        if "LastEvaluatedKey" not in page:
            break
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    for idea, uid in owner.items():
        census.ideas[uid] = census.ideas.get(uid, 0) + 1
        census.items[uid] = census.items.get(uid, 0) + items_per_idea.get(idea, 0)
    return census


def account_state(uid: str, census: Census, now: datetime | None = None) -> dict[str, Any]:
    """Where a person stands: paid, comped (a paid plan given by an admin), trial, free, or new
    (signed up but never opened the app). `mrr` is their monthly revenue at list price."""
    now = now or _now()
    bill = census.billing.get(uid)
    if bill and bill.get("status") in KEEPS_PLAN and bill.get("plan") in ("pro", "founding"):
        plan = PLANS[bill["plan"]]
        interval = "year" if bill.get("interval") == "year" else "month"
        mrr = plan.price_year / 12 if interval == "year" else plan.price_month
        return {
            "state": "paid",
            "plan": plan.id,
            "planName": plan.name,
            "interval": interval,
            "mrr": round(mrr, 2),
            "billingStatus": bill.get("status"),
            "customerId": bill.get("customerId"),
        }
    stored = census.plans.get(uid)
    profile = census.profiles.get(uid)
    out: dict[str, Any] = {"customerId": bill.get("customerId") if bill else None, "mrr": 0}
    if bill:
        out["billingStatus"] = bill.get("status")
    if stored and stored.get("plan") in ("pro", "founding"):
        return out | {"state": "comped", "plan": stored["plan"], "planName": PLANS[stored["plan"]].name}
    if stored and stored.get("plan") == "free":
        return out | {"state": "free", "plan": "free", "planName": "Free", "planSet": True}
    if profile:
        started = _parse(profile.get("onboardedAt"))
        ends = started + timedelta(days=TRIAL_DAYS) if started else None
        if ends and now < ends:
            return out | {"state": "trial", "plan": "pro", "planName": "Pro trial", "trialEndsAt": _iso(ends)}
        return out | {"state": "free", "plan": "free", "planName": "Free", "trialEndsAt": _iso(ends) if ends else None}
    return out | {"state": "new", "plan": None, "planName": "Not started"}


# ---- Cognito ------------------------------------------------------------------------------------


def _cognito_user(raw: dict[str, Any]) -> dict[str, Any]:
    attrs = {a["Name"]: a["Value"] for a in raw.get("Attributes", raw.get("UserAttributes", []))}
    username = str(raw["Username"])
    google = username.lower().startswith("google_") or "Google" in attrs.get("identities", "")
    created = raw.get("UserCreateDate")
    return {
        "id": attrs.get("sub", username),
        "username": username,
        "email": attrs.get("email", ""),
        "name": attrs.get("name", ""),
        "picture": attrs.get("picture", ""),
        "signedUpWith": "Google" if google else "email",
        "enabled": bool(raw.get("Enabled", True)),
        "status": raw.get("UserStatus", ""),
        "createdAt": _iso(created) if isinstance(created, datetime) else (str(created) if created else None),
    }


class Directory:
    """The user pool, as the admin area sees it."""

    def __init__(self, pool_id: str, client: Any | None = None):
        self.pool_id = pool_id
        self.client = client or boto3.client("cognito-idp")

    def users(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {"UserPoolId": self.pool_id, "Limit": 60}
        while True:
            page = self.client.list_users(**kwargs)
            out += [_cognito_user(u) for u in page.get("Users", [])]
            if not page.get("PaginationToken"):
                return out
            kwargs["PaginationToken"] = page["PaginationToken"]

    def admins(self) -> set[str]:
        """User ids (sub) in the platform-admins group."""
        out: set[str] = set()
        kwargs: dict[str, Any] = {"UserPoolId": self.pool_id, "GroupName": ADMIN_GROUP, "Limit": 60}
        while True:
            page = self.client.list_users_in_group(**kwargs)
            out |= {_cognito_user(u)["id"] for u in page.get("Users", [])}
            if not page.get("NextToken"):
                return out
            kwargs["NextToken"] = page["NextToken"]

    def username_of(self, user_id: str) -> str:
        """The Cognito username for a user id (sub); LookupError if there is none."""
        if '"' in user_id or "\\" in user_id:
            raise LookupError(user_id)
        page = self.client.list_users(UserPoolId=self.pool_id, Filter=f'sub = "{user_id}"', Limit=1)
        users = page.get("Users", [])
        if not users:
            raise LookupError(user_id)
        return str(users[0]["Username"])

    def set_enabled(self, user_id: str, enabled: bool) -> None:
        """Turns the person's sign-in off (and signs them out everywhere) or back on.

        Signing out revokes refresh tokens; an access token already issued keeps working until it
        expires (at most 60 minutes, auth.py's client setting)."""
        username = self.username_of(user_id)
        if enabled:
            self.client.admin_enable_user(UserPoolId=self.pool_id, Username=username)
        else:
            self.client.admin_disable_user(UserPoolId=self.pool_id, Username=username)
            self.client.admin_user_global_sign_out(UserPoolId=self.pool_id, Username=username)

    def set_admin(self, user_id: str, admin: bool) -> None:
        """Adds the person to the platform-admins group, or takes them out. Takes effect at their next sign-in."""
        username = self.username_of(user_id)
        call = self.client.admin_add_user_to_group if admin else self.client.admin_remove_user_from_group
        call(UserPoolId=self.pool_id, Username=username, GroupName=ADMIN_GROUP)


# ---- CloudWatch ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class MetricQuery:
    """One series: a metric (namespace, name, dimensions, statistic) or a metric math expression."""

    id: str
    namespace: str = ""
    name: str = ""
    dims: tuple[tuple[str, str], ...] = ()
    stat: str = "Sum"
    expression: str = ""

    def to_api(self, period: int) -> dict[str, Any]:
        if self.expression:
            return {"Id": self.id, "Expression": self.expression, "Period": period, "ReturnData": True}
        return {
            "Id": self.id,
            "MetricStat": {
                "Metric": {
                    "Namespace": self.namespace,
                    "MetricName": self.name,
                    "Dimensions": [{"Name": k, "Value": v} for k, v in self.dims],
                },
                "Period": period,
                "Stat": self.stat,
            },
            "ReturnData": True,
        }


def buckets(start: datetime, end: datetime, period: int) -> list[datetime]:
    out, t = [], start
    while t < end:
        out.append(t)
        t += timedelta(seconds=period)
    return out


def metric_series(
    cloudwatch: Any, queries: list[MetricQuery], start: datetime, end: datetime, period: int
) -> dict[str, list[float | None]]:
    """Each query's values in `period`-second buckets from `start` to `end`. Missing buckets are 0 for
    sums and None for other statistics (an average of nothing is not zero)."""
    times = buckets(start, end, period)
    index = {int(t.timestamp()): i for i, t in enumerate(times)}
    out: dict[str, list[float | None]] = {
        q.id: [0.0 if q.stat == "Sum" or q.expression else None] * len(times) for q in queries
    }
    for i in range(0, len(queries), 500):  # GetMetricData takes up to 500 queries
        chunk = queries[i : i + 500]
        kwargs: dict[str, Any] = {
            "MetricDataQueries": [q.to_api(period) for q in chunk],
            "StartTime": start,
            "EndTime": end,
            "ScanBy": "TimestampAscending",
        }
        while True:
            page = cloudwatch.get_metric_data(**kwargs)
            for result in page.get("MetricDataResults", []):
                series = out[result["Id"]]
                for ts, value in zip(result.get("Timestamps", []), result.get("Values", []), strict=False):
                    slot = index.get(int(ts.timestamp()))
                    if slot is not None:
                        series[slot] = round(float(value), 2)
            if not page.get("NextToken"):
                break
            kwargs["NextToken"] = page["NextToken"]
    return out


def total(values: list[float | None]) -> float:
    return round(sum(v for v in values if v is not None), 2)


def peak(values: list[float | None]) -> float | None:
    present = [v for v in values if v is not None]
    return max(present) if present else None


def mean(values: list[float | None]) -> float | None:
    present = [v for v in values if v is not None]
    return round(sum(present) / len(present), 1) if present else None


def sign_in_queries(pool_id: str, prefix: str = "signin") -> list[MetricQuery]:
    """Successful sign-ins to the user pool: password sign-ins plus Google (federation) sign-ins.

    SEARCH finds the series whatever app client or identity provider they carry (it only finds
    metrics that have reported in the last two weeks)."""
    return [
        MetricQuery(
            f"{prefix}",
            expression=(
                f'SUM(SEARCH(\'{{AWS/Cognito,UserPool,UserPoolClient}} MetricName="SignInSuccesses" '
                f"UserPool=\"{pool_id}\"', 'Sum'))"
            ),
        ),
        MetricQuery(
            f"{prefix}fed",
            expression=(
                f"SUM(SEARCH('{{AWS/Cognito,IdentityProvider,UserPool,UserPoolClient}} "
                f'MetricName="FederationSuccesses" UserPool="{pool_id}"\', \'Sum\'))'
            ),
        ),
    ]


# ---- Logs ---------------------------------------------------------------------------------------

ERROR_PATTERN = '{ $.level = "ERROR" || $.status = "timeout" || $.status = "error" }'


def recent_errors(logs: Any, groups: list[str], since: datetime, limit: int = 40) -> list[dict[str, Any]]:
    """The newest error lines from the Lambdas' JSON logs (Powertools ERROR lines, timeouts and crashes)."""
    found: list[dict[str, Any]] = []
    for group in groups:
        kwargs: dict[str, Any] = {
            "logGroupName": group,
            "startTime": int(since.timestamp() * 1000),
            "filterPattern": ERROR_PATTERN,
            "limit": 200,
        }
        try:
            for _ in range(10):  # events come oldest first; enough pages for a day of errors
                page = logs.filter_log_events(**kwargs)
                for ev in page.get("events", []):
                    found.append(_error_line(group, ev))
                if not page.get("nextToken"):
                    break
                kwargs["nextToken"] = page["nextToken"]
        except logs.exceptions.ResourceNotFoundException:
            continue
    found.sort(key=lambda e: e["time"], reverse=True)
    return found[:limit]


def _error_line(group: str, ev: dict[str, Any]) -> dict[str, Any]:
    try:
        rec = json.loads(ev.get("message") or "{}")
    except ValueError:
        rec = {"message": ev.get("message", "")}
    if not isinstance(rec, dict):
        rec = {"message": str(rec)}
    record = rec.get("record") if isinstance(rec.get("record"), dict) else {}
    message = rec.get("message") or (
        f"Lambda {record.get('status')}: {record.get('errorType', '')}".strip() if record else ""
    )
    trace = str(rec.get("exception") or "")
    return {
        "time": _iso(datetime.fromtimestamp(ev["timestamp"] / 1000, UTC)),
        "function": group.rsplit("/", 1)[-1],
        "message": str(message)[:500],
        "errorType": rec.get("exception_name") or record.get("errorType"),
        "where": rec.get("location"),
        "requestId": rec.get("function_request_id") or rec.get("requestId") or record.get("requestId"),
        "trace": trace[-1500:] if trace else None,
    }


ROUTES_QUERY = """
fields routeKey, status, latencyMs
| filter ispresent(routeKey) and routeKey != "-"
| stats count(*) as requests, avg(latencyMs) as avgMs, pct(latencyMs, 95) as p95Ms,
        sum(status >= 500) as errors5xx, sum(status >= 400 and status < 500) as errors4xx by routeKey
| sort requests desc
| limit 60
"""


def route_stats(logs: Any, group: str, start: datetime, end: datetime, wait_seconds: float = 18) -> dict[str, Any]:
    """Requests, latency and errors per API route, from API Gateway's access logs."""
    query = logs.start_query(
        logGroupName=group,
        startTime=int(start.timestamp()),
        endTime=int(end.timestamp()),
        queryString=ROUTES_QUERY,
    )["queryId"]
    deadline = time.monotonic() + wait_seconds
    while True:
        res = logs.get_query_results(queryId=query)
        if res["status"] in ("Complete", "Failed", "Cancelled", "Timeout", "Unknown"):
            break
        if time.monotonic() > deadline:
            return {"status": "Running", "routes": []}
        time.sleep(0.5)
    routes = []
    for row in res.get("results", []):
        cells = {c["field"]: c["value"] for c in row}

        def num(key: str, cells: dict[str, str] = cells) -> float:
            try:
                return round(float(cells.get(key) or 0), 1)
            except ValueError:
                return 0.0

        routes.append(
            {
                "route": cells.get("routeKey", ""),
                "requests": int(num("requests")),
                "avgMs": num("avgMs"),
                "p95Ms": num("p95Ms"),
                "errors5xx": int(num("errors5xx")),
                "errors4xx": int(num("errors4xx")),
            }
        )
    return {"status": res["status"], "routes": routes}


# ---- The admin area -----------------------------------------------------------------------------


@dataclass
class Resources:
    """What the backend tab looks at (names from the Lambda's environment)."""

    functions: list[str]
    http_api_id: str
    table_name: str
    access_log_group: str


class AdminArea:
    def __init__(
        self,
        table_name: str,
        *,
        pool_id: str,
        resources: Resources,
        resource: Any | None = None,
        cognito: Any | None = None,
        cloudwatch: Any | None = None,
        logs: Any | None = None,
    ):
        self.resource = resource or boto3.resource("dynamodb")
        self.table = self.resource.Table(table_name)
        self.table_name = table_name
        self.pool_id = pool_id
        self.directory = Directory(pool_id, cognito)
        self.res = resources
        self._cloudwatch = cloudwatch
        self._logs = logs
        self._census: Census | None = None

    @property
    def cloudwatch(self) -> Any:
        if self._cloudwatch is None:
            self._cloudwatch = boto3.client("cloudwatch")
        return self._cloudwatch

    @property
    def logs(self) -> Any:
        if self._logs is None:
            self._logs = boto3.client("logs")
        return self._logs

    def census(self, refresh: bool = False) -> Census:
        now = _now()
        if refresh or self._census is None or (now - self._census.taken_at).total_seconds() > CENSUS_TTL_SECONDS:
            self._census = scan_census(self.table, now)
        return self._census

    # ---- Overview -------------------------------------------------------------------------------

    def overview(self, days: int = 30, refresh: bool = False, now: datetime | None = None) -> dict[str, Any]:
        now = now or _now()
        census = self.census(refresh)
        people = self.directory.users()
        today = now.date()
        start = today - timedelta(days=days - 1)
        dates = [start + timedelta(days=i) for i in range(days)]
        prev_start = start - timedelta(days=days)

        states = Counter()
        revenue = Counter()
        mrr = 0.0
        past_due = 0
        ids = {p["id"] for p in people} | set(census.profiles)
        for uid in ids:
            st = account_state(uid, census, now)
            states[st["state"]] += 1
            if st["state"] == "paid":
                mrr += st["mrr"]
                revenue[f"{st['plan']}_{st['interval']}"] += 1
                past_due += st.get("billingStatus") == "past_due"

        joined: Counter[date] = Counter()
        for prof in census.profiles.values():
            t = _parse(prof.get("onboardedAt"))
            if t:
                joined[t.date()] += 1
        signups = [{"date": d.isoformat(), "count": joined.get(d, 0)} for d in dates]
        signups_prev = sum(n for d, n in joined.items() if prev_start <= d < start)

        stats = UsageStats(self.table_name, self.resource).days(start, today)
        midnight = datetime.combine(start, datetime.min.time(), UTC)
        end = datetime.combine(today + timedelta(days=1), datetime.min.time(), UTC)
        cw = self._daily_metrics(midnight, end)
        activity = []
        for i, d in enumerate(dates):
            row = stats.get(d.isoformat(), {})
            activity.append(
                {
                    "date": d.isoformat(),
                    "active": row.get("active", 0),
                    "logins": int((cw.get("signin") or [0] * days)[i] or 0)
                    + int((cw.get("signinfed") or [0] * days)[i] or 0),
                    "aiCalls": row.get("aiCalls", 0),
                    "aiQuestions": row.get("aiQuestions", 0),
                    "aiPreviews": row.get("aiPreviews", 0),
                    "aiFailures": row.get("aiFailures", 0),
                    "inputTokens": row.get("inputTokens", 0)
                    + row.get("cacheReadTokens", 0)
                    + row.get("cacheWriteTokens", 0),
                    "outputTokens": row.get("outputTokens", 0),
                    "errors": int((cw.get("errors") or [0] * days)[i] or 0),
                }
            )

        feedback = self.feedback_since(now - timedelta(days=days))
        founding = PlanStore(self.table_name, self.resource).founding()
        return {
            "generatedAt": _iso(now),
            "censusAt": _iso(census.taken_at),
            "days": days,
            "accounts": {
                "total": len(ids),
                "paid": states["paid"],
                "comped": states["comped"],
                "trial": states["trial"],
                "free": states["free"],
                "new": states["new"],
                "disabled": sum(1 for p in people if not p["enabled"]),
            },
            "revenue": {
                "mrr": round(mrr, 2),
                "arr": round(mrr * 12, 2),
                "subscriptions": dict(revenue),
                "pastDue": past_due,
                "currency": "USD",
            },
            "founding": {"seats": FOUNDING_SEATS, "taken": founding["taken"], "left": founding["left"]},
            "signups": {"series": signups, "total": sum(s["count"] for s in signups), "previous": signups_prev},
            "activity": activity,
            "support": {
                "total": len(feedback),
                "problems": sum(1 for f in feedback if f.get("kind") == "problem"),
                "averageRating": round(sum(int(f["rating"]) for f in feedback) / len(feedback), 1)
                if feedback
                else None,
                "recent": feedback[:8],
            },
            "content": {
                "ideas": sum(census.ideas.values()),
                "items": sum(census.items.values()),
                "widgets": [{"kind": k, "count": n} for k, n in census.widgets.most_common()],
            },
        }

    def _daily_metrics(self, start: datetime, end: datetime) -> dict[str, list[float | None]]:
        queries = [
            *sign_in_queries(self.pool_id),
            *[
                MetricQuery(f"fe{i}", "AWS/Lambda", "Errors", (("FunctionName", f),))
                for i, f in enumerate(self.res.functions)
            ],
            MetricQuery("api5xx", "AWS/ApiGateway", "5xx", (("ApiId", self.res.http_api_id),)),
        ]
        ids = ",".join(f"fe{i}" for i in range(len(self.res.functions)))
        queries.append(MetricQuery("errors", expression=f"SUM([{ids},api5xx])" if ids else "api5xx"))
        try:
            return metric_series(self.cloudwatch, queries, start, end, 86400)
        except Exception:  # metrics are a nice-to-have on the overview; the backend tab reports failures
            return {}

    def feedback_since(self, since: datetime) -> list[dict[str, Any]]:
        """Feedback (the support inbox) sent since `since`, newest first."""
        store = FeedbackStore(self.table_name, self.resource)
        months, d = [], since.date().replace(day=1)
        while d <= _now().date():
            months.append(f"{d:%Y-%m}")
            d = date(d.year + (d.month == 12), d.month % 12 + 1, 1)
        out = [f for m in months for f in store.list_month(m) if str(f.get("createdAt", "")) >= _iso(since)]
        out.sort(key=lambda f: str(f.get("createdAt", "")), reverse=True)
        return [_plain(f) for f in out]

    # ---- People ---------------------------------------------------------------------------------

    def users(self, refresh: bool = False, now: datetime | None = None) -> list[dict[str, Any]]:
        now = now or _now()
        census = self.census(refresh)
        admins = self.directory.admins()
        out = []
        for person in self.directory.users():
            uid = person["id"]
            profile = census.profiles.get(uid, {})
            out.append(
                person
                | account_state(uid, census, now)
                | {
                    "admin": uid in admins,
                    "onboardedAt": profile.get("onboardedAt"),
                    "lastSeenAt": profile.get("lastSeenAt"),
                    "ideas": census.ideas.get(uid, 0),
                    "items": census.items.get(uid, 0),
                    "aiThisMonth": census.ai_month.get(uid, 0),
                }
            )
        out.sort(key=lambda u: str(u.get("createdAt") or ""), reverse=True)
        return out

    def set_plan(self, user_id: str, plan: str | None, admin_id: str) -> dict[str, Any]:
        """Gives the person a plan ("free" or "pro"), or None to go back to the trial rule.

        Refused for someone paying through Stripe: their plan follows their subscription."""
        census = self.census(refresh=True)
        if account_state(user_id, census)["state"] == "paid":
            raise PermissionError("This person pays through Stripe. Change their plan in Stripe instead.")
        PlanStore(self.table_name, self.resource).set_plan(
            user_id,
            plan,  # type: ignore[arg-type]
            source="admin",
            updated_by=admin_id,
        )
        self._census = None
        return account_state(user_id, self.census(refresh=True))

    # ---- Backend --------------------------------------------------------------------------------

    def backend(self, hours: int = 24, now: datetime | None = None) -> dict[str, Any]:
        now = now or _now()
        period = 3600 if hours <= 48 else 6 * 3600 if hours <= 24 * 7 else 86400
        end = datetime.fromtimestamp((int(now.timestamp()) // period + 1) * period, UTC)
        start = end - timedelta(hours=hours)
        start = datetime.fromtimestamp(int(start.timestamp()) // period * period, UTC)
        times = buckets(start, end, period)

        queries: list[MetricQuery] = []
        for i, fn in enumerate(self.res.functions):
            dims = (("FunctionName", fn),)
            queries += [
                MetricQuery(f"f{i}inv", "AWS/Lambda", "Invocations", dims),
                MetricQuery(f"f{i}err", "AWS/Lambda", "Errors", dims),
                MetricQuery(f"f{i}thr", "AWS/Lambda", "Throttles", dims),
                MetricQuery(f"f{i}avg", "AWS/Lambda", "Duration", dims, "Average"),
                MetricQuery(f"f{i}p95", "AWS/Lambda", "Duration", dims, "p95"),
                MetricQuery(f"f{i}max", "AWS/Lambda", "Duration", dims, "Maximum"),
                MetricQuery(f"f{i}conc", "AWS/Lambda", "ConcurrentExecutions", dims, "Maximum"),
            ]
        api = (("ApiId", self.res.http_api_id),)
        queries += [
            MetricQuery("apiCount", "AWS/ApiGateway", "Count", api),
            MetricQuery("api4xx", "AWS/ApiGateway", "4xx", api),
            MetricQuery("api5xx", "AWS/ApiGateway", "5xx", api),
            MetricQuery("apiP50", "AWS/ApiGateway", "Latency", api, "p50"),
            MetricQuery("apiP95", "AWS/ApiGateway", "Latency", api, "p95"),
        ]
        table = (("TableName", self.res.table_name),)
        queries += [
            MetricQuery("ddbRead", "AWS/DynamoDB", "ConsumedReadCapacityUnits", table),
            MetricQuery("ddbWrite", "AWS/DynamoDB", "ConsumedWriteCapacityUnits", table),
            MetricQuery("ddbReadThr", "AWS/DynamoDB", "ReadThrottleEvents", table),
            MetricQuery("ddbWriteThr", "AWS/DynamoDB", "WriteThrottleEvents", table),
        ]
        for m in ("Send", "Delivery", "Bounce", "Complaint", "Reject"):
            queries.append(MetricQuery(f"ses{m}", "AWS/SES", m))
        queries += sign_in_queries(self.pool_id)
        queries.append(
            MetricQuery(
                "refresh",
                expression=(
                    'SUM(SEARCH(\'{AWS/Cognito,UserPool,UserPoolClient} MetricName="TokenRefreshSuccesses" '
                    f"UserPool=\"{self.pool_id}\"', 'Sum'))"
                ),
            )
        )

        problems: list[str] = []
        try:
            s = metric_series(self.cloudwatch, queries, start, end, period)
        except Exception as err:  # noqa: BLE001 (shown to the admin)
            problems.append(f"CloudWatch metrics could not be read: {type(err).__name__}")
            s = {q.id: [] for q in queries}

        def tot(k: str) -> float:
            return total(s.get(k, []))

        functions = []
        for i, fn in enumerate(self.res.functions):
            inv, err = tot(f"f{i}inv"), tot(f"f{i}err")
            functions.append(
                {
                    "name": fn,
                    "invocations": int(inv),
                    "errors": int(err),
                    "errorRate": round(err / inv * 100, 2) if inv else 0,
                    "throttles": int(tot(f"f{i}thr")),
                    "avgMs": mean(s.get(f"f{i}avg", [])),
                    "p95Ms": peak(s.get(f"f{i}p95", [])),
                    "maxMs": peak(s.get(f"f{i}max", [])),
                    "peakConcurrency": peak(s.get(f"f{i}conc", [])),
                    "series": {
                        "invocations": s.get(f"f{i}inv", []),
                        "errors": s.get(f"f{i}err", []),
                        "p95Ms": s.get(f"f{i}p95", []),
                    },
                }
            )

        groups = [f"/aws/lambda/{fn}" for fn in self.res.functions]
        try:
            errors = recent_errors(self.logs, groups, now - timedelta(hours=hours))
        except Exception as err:  # noqa: BLE001
            problems.append(f"Logs could not be read: {type(err).__name__}")
            errors = []

        api_count = tot("apiCount")
        alerts = _alerts(functions, api_count, tot("api5xx"), s, tot)
        return {
            "generatedAt": _iso(now),
            "hours": hours,
            "periodSeconds": period,
            "times": [_iso(t) for t in times],
            "functions": functions,
            "api": {
                "requests": int(api_count),
                "errors4xx": int(tot("api4xx")),
                "errors5xx": int(tot("api5xx")),
                "p50Ms": mean(s.get("apiP50", [])),
                "p95Ms": peak(s.get("apiP95", [])),
                "series": {
                    "requests": s.get("apiCount", []),
                    "errors5xx": s.get("api5xx", []),
                    "p95Ms": s.get("apiP95", []),
                },
            },
            "database": {
                "readUnits": tot("ddbRead"),
                "writeUnits": tot("ddbWrite"),
                "throttles": int(tot("ddbReadThr") + tot("ddbWriteThr")),
            },
            "email": {m.lower(): int(tot(f"ses{m}")) for m in ("Send", "Delivery", "Bounce", "Complaint", "Reject")},
            "signIns": {
                "signIns": int(tot("signin") + tot("signinfed")),
                "tokenRefreshes": int(tot("refresh")),
            },
            "recentErrors": errors,
            "alerts": alerts,
            "problems": problems,
        }

    def routes(self, hours: int = 24, now: datetime | None = None) -> dict[str, Any]:
        now = now or _now()
        return route_stats(self.logs, self.res.access_log_group, now - timedelta(hours=hours), now)


def _alerts(
    functions: list[dict[str, Any]], api_count: float, api_5xx: float, s: dict, tot: Any
) -> list[dict[str, str]]:
    """Things that need attention, worst first: (level, message)."""
    out: list[dict[str, str]] = []
    for f in functions:
        if f["errors"] and f["errorRate"] >= 5:
            out.append({"level": "critical", "message": f"{f['name']}: {f['errorRate']}% of invocations failed."})
        elif f["errors"]:
            out.append({"level": "warning", "message": f"{f['name']}: {f['errors']} failed invocations."})
        if f["throttles"]:
            out.append({"level": "warning", "message": f"{f['name']}: throttled {f['throttles']} times."})
    if api_count and api_5xx / api_count >= 0.02:
        out.append(
            {"level": "critical", "message": f"API: {api_5xx / api_count:.1%} of requests ended in a server error."}
        )
    if tot("ddbReadThr") + tot("ddbWriteThr"):
        out.append({"level": "warning", "message": "DynamoDB throttled some requests."})
    sent = tot("sesSend")
    if sent and tot("sesBounce") / sent >= 0.05:
        out.append({"level": "warning", "message": "Email bounce rate is 5% or more: SES may pause sending above 10%."})
    if tot("sesComplaint"):
        out.append({"level": "warning", "message": "Someone marked an email as spam."})
    order = {"critical": 0, "warning": 1}
    return sorted(out, key=lambda a: order.get(a["level"], 2))


def _plain(rec: dict[str, Any]) -> dict[str, Any]:
    """DynamoDB numbers (Decimal) as int or float, for JSON."""
    from decimal import Decimal

    def conv(v: Any) -> Any:
        if isinstance(v, Decimal):
            return int(v) if v == int(v) else float(v)
        if isinstance(v, dict):
            return {k: conv(x) for k, x in v.items()}
        if isinstance(v, list | set):
            return [conv(x) for x in v]
        return v

    return conv(rec)
