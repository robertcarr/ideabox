"""Payments with Stripe: checkout, the portal, and the webhook that sets people's plans."""

import hashlib
import hmac
import json
import time
from types import SimpleNamespace as NS

import pytest
import stripe

from ideaboard_core import plans
from ideaboard_core.billing import Billing, BillingError
from ideaboard_core.plans import PlanStore
from tests.test_api_desk import DANA, req

WHSEC = "whsec_test_secret"


class FakeStripe:
    """Stands in for stripe.StripeClient: records requests, answers like Stripe."""

    def __init__(self, prices=("floatyard_pro_month", "floatyard_pro_year", "floatyard_founding_month")):
        self.calls: list[tuple[str, dict]] = []
        self.subscriptions_by_id: dict[str, dict] = {}
        self.prices = set(prices)

        def rec(name, answer):
            def call(params=None, options=None):
                self.calls.append((name, params or {}))
                return answer(params or {})

            return call

        self.v1 = NS(
            prices=NS(
                list=rec(
                    "prices.list",
                    lambda p: {"data": [{"id": f"price_{k}"} for k in p["lookup_keys"] if k in self.prices]},
                )
            ),
            customers=NS(create=rec("customers.create", lambda p: {"id": "cus_dana"})),
            checkout=NS(
                sessions=NS(create=rec("checkout.create", lambda p: {"url": "https://checkout.stripe.test/s1"}))
            ),
            billing_portal=NS(
                sessions=NS(create=rec("portal.create", lambda p: {"url": "https://billing.stripe.test/p1"})),
                configurations=NS(
                    list=rec("portal.configs", lambda p: {"data": [{"id": "bpc_1", "metadata": {"app": "floatyard"}}]})
                ),
            ),
            subscriptions=NS(retrieve=lambda sid, params=None, options=None: self.subscriptions_by_id[sid]),
        )

    @staticmethod
    def construct_event(payload, signature, secret):
        return stripe.Webhook.construct_event(payload, signature, secret)


def subscription(sid="sub_1", status="active", plan="founding", interval="month", user="dana"):
    return {
        "id": sid,
        "object": "subscription",
        "status": status,
        "customer": "cus_dana",
        "metadata": {"userId": user, "plan": plan},
        "items": {
            "data": [{"price": {"lookup_key": f"floatyard_{plan}_{interval}", "recurring": {"interval": interval}}}]
        },
    }


@pytest.fixture
def billing(ddb_table):
    return Billing("ideaboard-test", FakeStripe(), app_url="https://app.example/")


# ---- Checkout and portal ------------------------------------------------------------------------


def test_checkout_sends_people_to_stripe_with_their_id_and_plan(billing):
    url = billing.checkout("dana", "dana@example.com", "pro", "month")
    assert url == "https://checkout.stripe.test/s1"
    calls = dict(billing.client.calls)
    assert calls["customers.create"] == {"email": "dana@example.com", "metadata": {"userId": "dana"}}
    session = calls["checkout.create"]
    assert session["mode"] == "subscription" and session["customer"] == "cus_dana"
    assert session["client_reference_id"] == "dana"
    assert session["line_items"] == [{"price": "price_floatyard_pro_month", "quantity": 1}]
    assert session["subscription_data"] == {"metadata": {"userId": "dana", "plan": "pro"}}
    assert session["success_url"] == "https://app.example/?billing=done"
    # A second checkout reuses the Stripe customer.
    billing.checkout("dana", "dana@example.com", "founding", "month")
    assert [c for c, _ in billing.client.calls].count("customers.create") == 1


def test_checkout_refuses_what_cannot_be_bought(billing, monkeypatch):
    with pytest.raises(BillingError) as err:
        billing.checkout("dana", None, "founding", "year")  # no such price in this Stripe account
    assert err.value.code == "price_missing"
    monkeypatch.setattr(plans, "FOUNDING_SEATS", 0)
    with pytest.raises(BillingError) as err:
        billing.checkout("dana", None, "founding", "month")
    assert err.value.code == "founding_full"
    billing.apply_subscription("sam", subscription(plan="pro", user="sam"))
    with pytest.raises(BillingError) as err:
        billing.checkout("sam", None, "pro", "month")
    assert err.value.code == "already_subscribed"


def test_portal_is_for_people_who_have_paid(billing):
    with pytest.raises(BillingError):
        billing.portal("dana")
    billing.checkout("dana", None, "pro", "month")
    assert billing.portal("dana") == "https://billing.stripe.test/p1"
    assert dict(billing.client.calls)["portal.create"] == {
        "customer": "cus_dana",
        "return_url": "https://app.example/",
        "configuration": "bpc_1",  # the app's own portal settings
    }


# ---- What Stripe's events do ----------------------------------------------------------------------


def test_a_paid_founding_checkout_counts_one_spot_even_when_stripe_repeats_it(billing):
    billing.client.subscriptions_by_id["sub_1"] = subscription()
    event = {
        "type": "checkout.session.completed",
        "data": {"object": {"mode": "subscription", "subscription": "sub_1", "client_reference_id": "dana"}},
    }
    assert billing.handle_event(event) == "dana: Founding Pro"
    billing.handle_event(event)  # Stripe may send it again
    store = PlanStore("ideaboard-test")
    assert store.subscription("dana")["plan"].id == "founding" and store.founding()["taken"] == 1
    assert billing.summary("dana") == {
        "subscribed": True,
        "status": "active",
        "plan": "founding",
        "interval": "month",
        "canManage": True,
    }


def test_subscription_changes_follow_its_state(billing):
    updated = {"type": "customer.subscription.updated", "data": {"object": subscription(plan="pro")}}
    assert billing.handle_event(updated) == "dana: Pro"
    late = {"type": "customer.subscription.updated", "data": {"object": subscription(plan="pro", status="past_due")}}
    billing.handle_event(late)  # Stripe is retrying the card: they keep Pro meanwhile
    assert PlanStore("ideaboard-test").subscription("dana")["plan"].id == "pro"
    deleted = {"type": "customer.subscription.deleted", "data": {"object": subscription(plan="pro", status="canceled")}}
    assert billing.handle_event(deleted) == "dana: subscription ended, now Free"
    assert PlanStore("ideaboard-test").subscription("dana")["plan"].id == "free"
    assert billing.summary("dana")["subscribed"] is False
    assert billing.handle_event({"type": "invoice.paid", "data": {"object": {}}}) == "ignored: invoice.paid"


def test_someone_who_paid_as_the_last_spot_went_keeps_the_founding_price(billing, monkeypatch):
    monkeypatch.setattr(plans, "FOUNDING_SEATS", 1)
    billing.apply_subscription("sam", subscription(user="sam"))
    assert "not counted" in billing.apply_subscription("dana", subscription())
    store = PlanStore("ideaboard-test")
    assert store.subscription("dana")["plan"].id == "founding" and store.founding()["taken"] == 1


# ---- The API ------------------------------------------------------------------------------------


def signed(payload: dict, secret=WHSEC) -> tuple[str, str]:
    body = json.dumps(payload)
    t = int(time.time())
    sig = hmac.new(secret.encode(), f"{t}.{body}".encode(), hashlib.sha256).hexdigest()
    return body, f"t={t},v1={sig}"


@pytest.fixture
def billing_api(api, billing, monkeypatch):
    monkeypatch.setattr(api, "get_billing", lambda: billing)
    monkeypatch.setattr(api, "get_webhook_secret", lambda: WHSEC)
    return api


def raw_post(api, path, body: str, headers: dict):
    from tests.test_api import FakeContext, http_event

    event = http_event(path, "POST")
    event["body"] = body
    event["headers"] = {**event.get("headers", {}), **headers}
    out = api.handler(event, FakeContext())
    return out["statusCode"], json.loads(out["body"] or "{}")


def test_api_starts_checkout_and_shows_billing_in_the_plan(billing_api):
    status, body = req(billing_api, "POST", "/billing/checkout", {"plan": "founding", "interval": "month"})
    assert status == 200 and body["url"].startswith("https://checkout.stripe.test/")
    assert req(billing_api, "POST", "/billing/checkout", {"plan": "gold"})[0] == 400
    plan = req(billing_api, "GET", "/me/plan")[1]["plan"]
    assert plan["foundingLeft"] == 100 and plan["billing"]["canManage"] is True
    assert req(billing_api, "POST", "/billing/portal")[1]["url"].startswith("https://billing.stripe.test/")


def test_api_without_stripe_says_payments_are_not_set_up(api, monkeypatch):
    monkeypatch.setattr(api, "get_billing", lambda: None)
    status, body = req(api, "POST", "/billing/checkout", {"plan": "pro"})
    assert status == 503 and body["error"]["code"] == "billing_unavailable"
    assert req(api, "GET", "/me/plan")[1]["plan"]["billing"] is None


def test_webhook_accepts_only_events_signed_by_stripe(billing_api):
    event = {
        "id": "evt_1",
        "object": "event",
        "type": "customer.subscription.updated",
        "data": {"object": subscription(plan="pro")},
    }
    body, sig = signed(event)
    assert raw_post(billing_api, "/billing/webhook", body, {"stripe-signature": sig})[0] == 200
    assert PlanStore("ideaboard-test").subscription("dana")["plan"].id == "pro"

    forged = {**event, "data": {"object": subscription(plan="founding", user="mallory")}}
    body, sig = signed(forged, secret="whsec_wrong")
    status, out = raw_post(billing_api, "/billing/webhook", body, {"stripe-signature": sig})
    assert status == 400 and out["error"]["code"] == "invalid_signature"
    assert raw_post(billing_api, "/billing/webhook", body, {})[0] == 400  # no signature at all
    assert PlanStore("ideaboard-test").subscription("mallory")["plan"].id != "founding"


def test_webhook_needs_no_sign_in_but_checkout_does(billing_api):
    assert req(billing_api, "POST", "/billing/checkout", {"plan": "pro"}, who=None)[0] == 401
    assert DANA  # the signed-in tests above run as Dana
