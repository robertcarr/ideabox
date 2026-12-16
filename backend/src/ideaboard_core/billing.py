"""Payments with Stripe: checkout for Pro and Founding Pro, the customer portal, and Stripe's webhook.

How it fits together:
- Prices live in Stripe under fixed lookup keys (`floatyard_<plan>_<interval>`, made by
  scripts/stripe_setup.py), so the code never holds price ids or amounts of its own.
- Checkout uses Stripe's hosted page. The subscription carries the person's user id and plan in its
  metadata, so every later event can be matched to them without a lookup table.
- The webhook is the only thing that changes a paid plan: a successful checkout or an active
  subscription puts the person on Pro or Founding Pro; a cancelled or unpaid one moves them to Free.
  Stripe may send an event more than once or out of order: handling is idempotent and always follows
  the subscription's current state.
- Founding spots are counted when payment succeeds. If the last spot went to someone else in the
  meantime, the person still keeps the founding price they paid (the plan is set without counting).

Records:
  USER#<u> / BILLING   {customerId, subscriptionId, status, plan, interval, updatedAt}
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

import boto3

from .plans import FoundingFull, PlanStore

PaidPlan = Literal["pro", "founding"]
Interval = Literal["month", "year"]

# Subscription states in which the person keeps the plan they paid for (past_due: Stripe is retrying).
KEEPS_PLAN = {"active", "trialing", "past_due"}
# States in which it has ended.
ENDED = {"canceled", "unpaid", "incomplete_expired"}


class BillingError(Exception):
    """A request that cannot go ahead; `code` and the message are shown to the person."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def lookup_key(plan: PaidPlan, interval: Interval) -> str:
    return f"floatyard_{plan}_{interval}"


def plan_of_lookup_key(key: str | None) -> PaidPlan | None:
    if not key or not key.startswith("floatyard_"):
        return None
    plan = key.split("_")[1]
    return plan if plan in ("pro", "founding") else None  # type: ignore[return-value]


def _get(obj: Any, key: str, default: Any = None) -> Any:
    """Reads a field from a Stripe object or a plain dict (tests and webhook payloads)."""
    if obj is None:
        return default
    try:
        value = obj[key]
    except (KeyError, TypeError, IndexError):
        value = getattr(obj, key, default)
    return default if value is None else value


def read_secret(secret_id: str) -> str:
    """A secret's value, or "" while none has been put in yet."""
    client = boto3.client("secretsmanager")
    try:
        return client.get_secret_value(SecretId=secret_id).get("SecretString", "").strip()
    except client.exceptions.ResourceNotFoundException:
        return ""


class Billing:
    def __init__(self, table_name: str, client: Any, *, app_url: str, resource: Any | None = None):
        self.table = (resource or boto3.resource("dynamodb")).Table(table_name)
        self.client = client  # stripe.StripeClient
        self.plans = PlanStore(table_name, resource=resource)
        self.app_url = app_url.rstrip("/")

    # ---- Records ------------------------------------------------------------------------

    def record(self, user_id: str) -> dict[str, Any]:
        # Strongly consistent: _save reads and writes back, and the webhook may have just written.
        return (
            self.table.get_item(Key={"PK": f"USER#{user_id}", "SK": "BILLING"}, ConsistentRead=True).get("Item") or {}
        )

    def _save(self, user_id: str, **fields: Any) -> None:
        current = self.record(user_id)
        self.table.put_item(
            Item={
                **{k: v for k, v in current.items() if k not in ("PK", "SK")},
                **{k: v for k, v in fields.items() if v is not None},
                "PK": f"USER#{user_id}",
                "SK": "BILLING",
                "updatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            }
        )

    def summary(self, user_id: str) -> dict[str, Any]:
        """What the app shows: whether they pay through Stripe, and whether they can manage it there."""
        rec = self.record(user_id)
        return {
            "subscribed": rec.get("status") in KEEPS_PLAN,
            "status": rec.get("status"),
            "plan": rec.get("plan"),
            "interval": rec.get("interval"),
            "canManage": bool(rec.get("customerId")),
        }

    # ---- Checkout and portal --------------------------------------------------------------

    def checkout(self, user_id: str, email: str | None, plan: PaidPlan, interval: Interval) -> str:
        """The URL of Stripe's checkout page for this plan."""
        rec = self.record(user_id)
        if rec.get("status") in KEEPS_PLAN:
            raise BillingError(
                "already_subscribed", "You already have a subscription. Use Manage billing to change it."
            )
        if plan == "founding" and self.plans.founding()["left"] <= 0:
            raise BillingError("founding_full", "All founding spots are taken. Pro is still available.")
        prices = self.client.v1.prices.list(
            params={"lookup_keys": [lookup_key(plan, interval)], "active": True, "limit": 1}
        )
        data = _get(prices, "data", [])
        if not data:
            raise BillingError("price_missing", "This plan cannot be bought just now. Please try again later.")
        customer = rec.get("customerId")
        if not customer:
            made = self.client.v1.customers.create(
                params={**({"email": email} if email else {}), "metadata": {"userId": user_id}}
            )
            customer = _get(made, "id")
            self._save(user_id, customerId=customer)
        session = self.client.v1.checkout.sessions.create(
            params={
                "mode": "subscription",
                "customer": customer,
                "client_reference_id": user_id,
                "line_items": [{"price": _get(data[0], "id"), "quantity": 1}],
                "subscription_data": {"metadata": {"userId": user_id, "plan": plan}},
                "success_url": f"{self.app_url}/?billing=done",
                "cancel_url": f"{self.app_url}/?billing=cancelled",
            }
        )
        return str(_get(session, "url"))

    def portal(self, user_id: str) -> str:
        """The URL of Stripe's page for changing the card, switching plans or cancelling."""
        customer = self.record(user_id).get("customerId")
        if not customer:
            raise BillingError("no_billing", "You have not subscribed yet.")
        params: dict[str, Any] = {"customer": customer, "return_url": f"{self.app_url}/"}
        # The portal settings scripts/stripe_setup.py made (cancel at period end, invoices, card).
        configs = _get(
            self.client.v1.billing_portal.configurations.list(params={"active": True, "limit": 100}), "data", []
        )
        ours = [c for c in configs if _get(_get(c, "metadata", {}), "app") == "floatyard"]
        if ours:
            params["configuration"] = _get(ours[0], "id")
        session = self.client.v1.billing_portal.sessions.create(params=params)
        return str(_get(session, "url"))

    # ---- Webhook ----------------------------------------------------------------------------

    def handle_event(self, event: Any) -> str:
        """Applies one verified Stripe event; returns what was done (for the log)."""
        kind = _get(event, "type")
        obj = _get(_get(event, "data"), "object")
        if kind == "checkout.session.completed":
            if _get(obj, "mode") != "subscription" or not _get(obj, "subscription"):
                return "ignored: not a subscription"
            user = _get(obj, "client_reference_id")
            sub = self.client.v1.subscriptions.retrieve(_get(obj, "subscription"))
            return self.apply_subscription(user, sub)
        if kind in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
            user = _get(_get(obj, "metadata", {}), "userId")
            return self.apply_subscription(user, obj, deleted=kind.endswith("deleted"))
        return f"ignored: {kind}"

    def apply_subscription(self, user_id: str | None, sub: Any, *, deleted: bool = False) -> str:
        if not user_id:
            return "ignored: no user on the subscription"
        status = _get(sub, "status")
        items = _get(_get(sub, "items"), "data", [])
        price = _get(items[0], "price") if items else None
        plan = plan_of_lookup_key(_get(price, "lookup_key")) or _get(_get(sub, "metadata", {}), "plan")
        interval = _get(_get(price, "recurring"), "interval")
        self._save(
            user_id,
            customerId=_get(sub, "customer"),
            subscriptionId=_get(sub, "id"),
            status="canceled" if deleted else status,
            plan=plan,
            interval=interval,
        )
        if deleted or status in ENDED:
            self.plans.set_plan(user_id, "free", source="stripe", updated_by="stripe")
            return f"{user_id}: subscription ended, now Free"
        if status not in KEEPS_PLAN or plan not in ("pro", "founding"):
            return f"{user_id}: subscription {status}, plan unchanged"
        if plan == "pro":
            self.plans.set_plan(user_id, "pro", source="stripe", updated_by="stripe")
            return f"{user_id}: Pro"
        try:
            self.plans.claim_founding_seat(user_id, source="stripe", updated_by="stripe")
        except FoundingFull:
            # They paid the founding price as the last spot went: honour it, without a spot to count.
            self.plans.keep_founding_price(user_id, source="stripe", updated_by="stripe")
            return f"{user_id}: Founding Pro (paid as the last spot went; not counted)"
        return f"{user_id}: Founding Pro"
