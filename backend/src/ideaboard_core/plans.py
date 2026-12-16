"""Subscription plans and AI allowances (CLAUDE.md, "Subscriptions"; costs in docs/COSTS_AND_PRICING.md).

Plans:
- **Free**: a small AI allowance.
- **Pro** (paid): a larger allowance, still capped per month and per day so one account cannot run up
  an unbounded model bill.
- **Trial**: every new account gets Pro for TRIAL_DAYS from its first sign-in, with no card; then Free.
- **Founding Pro**: Pro at half price for the first FOUNDING_SEATS subscribers, for as long as they stay
  subscribed. Spots are counted once and never given back (it is "the first 100"), so a founding
  member who leaves the plan pays the normal price if they return.

The plan a person is on is stored once it is chosen (by payment, later, or by an admin with
scripts/set_plan.sh). Without a stored plan, the trial rule decides.

Records:
  USER#<u> / PLAN             {plan, source, updatedAt, updatedBy}
  USER#<u> / PROFILE          {onboardedAt}  (written at first sign-in: the trial starts here)
  USER#<u> / AIMONTH#<y-m>    AI questions asked that month (UTC); expires via `ttl`
  USER#<u> / AIDAY#<date>     AI questions asked that day (UTC); expires via `ttl` (shared with assistant_store)
  CONFIG#plans / FOUNDING     {taken}: founding spots given so far
"""

import time
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

import boto3
from botocore.exceptions import ClientError

PlanId = Literal["free", "pro", "founding"]
TRIAL_DAYS = 7
FOUNDING_SEATS = 100


@dataclass(frozen=True)
class Plan:
    id: PlanId
    name: str
    blurb: str
    price_month: int  # USD; 0 for free
    price_year: int
    ai_per_month: int
    ai_per_day: int

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "blurb": self.blurb,
            "priceMonth": self.price_month,
            "priceYear": self.price_year,
            "aiPerMonth": self.ai_per_month,
            "aiPerDay": self.ai_per_day,
        }


# The plans and their allowances: change them here (prices are what the app shows; billing comes with Stripe).
PLANS: dict[PlanId, Plan] = {
    "free": Plan(
        "free", "Free", "Every desk feature, with a taste of the AI coach.", 0, 0, ai_per_month=30, ai_per_day=5
    ),
    "pro": Plan("pro", "Pro", "Every desk feature, and the AI coach as often as you need it.", 12, 120, 600, 50),
    "founding": Plan(
        "founding",
        "Founding Pro",
        "Everything in Pro at half price, for as long as you stay subscribed.",
        6,
        60,
        600,
        50,
    ),
}


class FoundingFull(Exception):
    """All founding spots are taken."""


class AiLimitReached(Exception):
    def __init__(self, period: Literal["day", "month"], limit: int):
        super().__init__(f"AI {period} limit of {limit} reached")
        self.period = period
        self.limit = limit


# Link previews (page read plus a short AI summary) a person may ask for in a day.
LINK_PREVIEWS_PER_DAY = 100


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(t: datetime) -> str:
    return t.isoformat().replace("+00:00", "Z")


def next_month(d: date) -> date:
    return date(d.year + (d.month == 12), d.month % 12 + 1, 1)


class PlanStore:
    def __init__(self, table_name: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)

    # ---- Which plan ---------------------------------------------------------------------

    def subscription(self, user_id: str, now: datetime | None = None) -> dict[str, Any]:
        """The person's plan: a stored choice, else Pro during the trial, else Free."""
        now = now or _now()
        stored = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "PLAN"}).get("Item")
        if stored and stored.get("plan") in PLANS:
            return {"plan": PLANS[stored["plan"]], "onTrial": False, "trialEndsAt": None}
        profile = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "PROFILE"}).get("Item") or {}
        started = profile.get("onboardedAt")
        if started:
            ends = datetime.fromisoformat(str(started).replace("Z", "+00:00")) + timedelta(days=TRIAL_DAYS)
            if now < ends:
                return {"plan": PLANS["pro"], "onTrial": True, "trialEndsAt": _iso(ends)}
            return {"plan": PLANS["free"], "onTrial": False, "trialEndsAt": _iso(ends)}
        # Not signed in before (the first request onboards them): the trial is about to start.
        return {"plan": PLANS["pro"], "onTrial": True, "trialEndsAt": _iso(now + timedelta(days=TRIAL_DAYS))}

    def set_plan(self, user_id: str, plan: PlanId | None, *, source: str, updated_by: str) -> None:
        """Puts the person on a plan (None goes back to the trial rule)."""
        key = {"PK": f"USER#{user_id}", "SK": "PLAN"}
        if plan is None:
            self.table.delete_item(Key=key)
            return
        if plan not in PLANS:
            raise ValueError(f"Unknown plan {plan!r}; use one of {sorted(PLANS)}.")
        if plan == "founding":
            raise ValueError("Founding spots are counted: use claim_founding_seat.")
        self.table.put_item(
            Item={**key, "plan": plan, "source": source, "updatedAt": _iso(_now()), "updatedBy": updated_by}
        )

    # ---- Founding members ---------------------------------------------------------------

    def founding(self) -> dict[str, Any]:
        """How many founding spots there are and how many are left (shown on the homepage)."""
        item = self.table.get_item(Key={"PK": "CONFIG#plans", "SK": "FOUNDING"}).get("Item") or {}
        taken = int(item.get("taken", 0))
        return {
            "seats": FOUNDING_SEATS,
            "taken": taken,
            "left": max(0, FOUNDING_SEATS - taken),
            "price": PLANS["founding"].public(),
        }

    def claim_founding_seat(self, user_id: str, *, source: str, updated_by: str) -> bool:
        """Puts the person on Founding Pro and counts the spot, together, so the count never passes
        FOUNDING_SEATS and nobody is counted twice. False if they already have a spot; FoundingFull
        if none are left."""
        client = self.table.meta.client
        name = self.table.name
        try:
            client.transact_write_items(
                TransactItems=[
                    {
                        "Update": {
                            "TableName": name,
                            "Key": {"PK": "CONFIG#plans", "SK": "FOUNDING"},
                            "UpdateExpression": "ADD taken :one",
                            "ConditionExpression": "attribute_not_exists(taken) OR taken < :seats",
                            "ExpressionAttributeValues": {":one": 1, ":seats": FOUNDING_SEATS},
                        }
                    },
                    {
                        "Put": {
                            "TableName": name,
                            "Item": {
                                "PK": f"USER#{user_id}",
                                "SK": "PLAN",
                                "plan": "founding",
                                "source": source,
                                "updatedAt": _iso(_now()),
                                "updatedBy": updated_by,
                            },
                            "ConditionExpression": "attribute_not_exists(PK) OR #p <> :founding",
                            "ExpressionAttributeNames": {"#p": "plan"},
                            "ExpressionAttributeValues": {":founding": "founding"},
                        }
                    },
                ]
            )
        except ClientError as err:
            if err.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            reasons = [r.get("Code") for r in err.response.get("CancellationReasons", [])]
            if reasons and reasons[0] == "ConditionalCheckFailed":
                raise FoundingFull from err
            return False
        return True

    def keep_founding_price(self, user_id: str, *, source: str, updated_by: str) -> None:
        """Founding Pro without counting a spot: only for someone who paid the founding price at
        checkout as the last spot went to someone else (billing.py). Everyone else uses
        claim_founding_seat."""
        self.table.put_item(
            Item={
                "PK": f"USER#{user_id}",
                "SK": "PLAN",
                "plan": "founding",
                "source": source,
                "updatedAt": _iso(_now()),
                "updatedBy": updated_by,
            }
        )

    # ---- AI allowance -------------------------------------------------------------------

    def ai_usage(self, user_id: str, now: datetime | None = None) -> dict[str, int]:
        now = now or _now()

        def count(sk: str) -> int:
            item = self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": sk}).get("Item") or {}
            return int(item.get("count", 0))

        return {"today": count(f"AIDAY#{now.date().isoformat()}"), "month": count(f"AIMONTH#{now:%Y-%m}")}

    def _take(self, user_id: str, sk: str, limit: int, keep_days: int) -> None:
        self.table.update_item(
            Key={"PK": f"USER#{user_id}", "SK": sk},
            UpdateExpression="ADD #c :one SET #t = if_not_exists(#t, :ttl)",
            ConditionExpression="attribute_not_exists(#c) OR #c < :limit",
            ExpressionAttributeNames={"#c": "count", "#t": "ttl"},
            ExpressionAttributeValues={":one": 1, ":limit": limit, ":ttl": int(time.time()) + keep_days * 86400},
        )

    def take_link_preview(self, user_id: str, now: datetime | None = None) -> bool:
        """Counts one link preview for today; False once the day's LINK_PREVIEWS_PER_DAY are used.

        Separate from AI questions: a short summary per link costs a tiny fraction of a question,
        and people should not lose questions by pasting links. The cap only stops runaway use.
        """
        now = now or _now()
        try:
            self._take(user_id, f"LINKDAY#{now.date().isoformat()}", LINK_PREVIEWS_PER_DAY, 3)
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return False
            raise
        return True

    def take_ai_slot(self, user_id: str, *, safety_daily_cap: int, now: datetime | None = None) -> dict[str, Any]:
        """Counts one AI question against the person's plan; raises AiLimitReached when the month or the
        day is used up. `safety_daily_cap` (a stack setting) caps every plan's day, whatever the plan says."""
        now = now or _now()
        sub = self.subscription(user_id, now)
        plan: Plan = sub["plan"]
        per_day = min(plan.ai_per_day, safety_daily_cap)
        month_sk, day_sk = f"AIMONTH#{now:%Y-%m}", f"AIDAY#{now.date().isoformat()}"
        try:
            self._take(user_id, month_sk, plan.ai_per_month, 40)
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise AiLimitReached("month", plan.ai_per_month) from err
            raise
        try:
            self._take(user_id, day_sk, per_day, 3)
        except ClientError as err:
            # Give the month's slot back: this question is not being asked.
            self.table.update_item(
                Key={"PK": f"USER#{user_id}", "SK": month_sk},
                UpdateExpression="ADD #c :minus",
                ExpressionAttributeNames={"#c": "count"},
                ExpressionAttributeValues={":minus": -1},
            )
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise AiLimitReached("day", per_day) from err
            raise
        return sub

    def overview(self, user_id: str, *, safety_daily_cap: int, now: datetime | None = None) -> dict[str, Any]:
        """Everything the "Plan & usage" screen shows."""
        now = now or _now()
        sub = self.subscription(user_id, now)
        plan: Plan = sub["plan"]
        usage = self.ai_usage(user_id, now)
        tomorrow = datetime.combine(now.date() + timedelta(days=1), datetime.min.time(), UTC)
        month_start = datetime.combine(next_month(now.date()), datetime.min.time(), UTC)
        return {
            "plan": plan.public() | {"aiPerDay": min(plan.ai_per_day, safety_daily_cap)},
            "onTrial": sub["onTrial"],
            "trialEndsAt": sub["trialEndsAt"],
            "usage": {"aiToday": usage["today"], "aiMonth": usage["month"]},
            "resets": {"day": _iso(tomorrow), "month": _iso(month_start)},
            "plans": [PLANS[p].public() for p in ("free", "pro")],  # the regular plans; founding is an offer
        }
