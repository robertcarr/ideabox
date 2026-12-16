"""Sets up the stage's Stripe account for payments (backend/src/ideaboard_core/billing.py). Safe to run again.

    AWS_PROFILE=ideabox-dev uv run --project backend python scripts/stripe_setup.py

It reads the Stripe secret key from the stage's secret (put it in first: docs/DEPLOY.md, Payments) and:
- makes the products and prices for Pro and Founding Pro, monthly and yearly, from the amounts in
  ideaboard_core/plans.py, under the lookup keys the app asks for (floatyard_<plan>_<interval>);
- makes the webhook endpoint for POST /billing/webhook and stores its signing secret in the stage's
  secret (Stripe shows it only once, at creation; it is never printed);
- makes the customer portal settings (change card, see invoices, cancel at the end of the period).

It refuses live keys unless --live is given.
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend" / "src"))

import boto3  # noqa: E402
import stripe  # noqa: E402

from ideaboard_core.plans import PLANS  # noqa: E402

sys.path.insert(0, str(ROOT / "infra"))
from ideaboard_infra.guard import STAGE_ACCOUNTS  # noqa: E402

STAGE = os.environ.get("IDEABOARD_STAGE", "dev")  # dev, or prod when IDEABOARD_STAGE=prod is set
EVENTS = [
    "checkout.session.completed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
]
PRODUCTS = {"pro": "Floatyard Pro", "founding": "Floatyard Founding Pro"}


def stack_output(name: str) -> str:
    out = subprocess.run(  # noqa: S603 - fixed arguments, no user input
        ["pulumi", "stack", "output", name, "--stack", STAGE],  # noqa: S607 - pulumi on PATH, as in the deploy scripts
        cwd=ROOT / "infra",
        capture_output=True,
        text=True,
        check=True,
    )
    return out.stdout.strip()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--live", action="store_true", help="allow a live (sk_live_) key")
    args = parser.parse_args()

    account = boto3.client("sts").get_caller_identity()["Account"]
    if account != STAGE_ACCOUNTS[STAGE]:
        sys.exit(f"These AWS credentials are for account {account}; stage {STAGE} uses {STAGE_ACCOUNTS[STAGE]}.")
    secrets = boto3.client("secretsmanager")
    key_id = stack_output("stripeSecretKeySecret")
    key = (
        secrets.get_secret_value(SecretId=key_id).get("SecretString", "").strip() if _has_value(secrets, key_id) else ""
    )
    if not key.startswith(("sk_test_", "sk_live_", "rk_test_", "rk_live_")):
        sys.exit("The Stripe secret key is not in its secret yet (docs/DEPLOY.md, Payments).")
    if "_live_" in key and not args.live:
        sys.exit("That is a live key. Run again with --live if you mean to set up live payments.")
    client = stripe.StripeClient(key)
    mode = "live" if "_live_" in key else "test"
    print(f"Stripe {mode} mode.")

    # ---- Products and prices --------------------------------------------------------------
    for plan_id, product_name in PRODUCTS.items():
        plan = PLANS[plan_id]
        found = client.v1.products.search(params={"query": f"metadata['floatyard_plan']:'{plan_id}'"}).data
        product = found[0] if found else None
        if product is None:
            product = client.v1.products.create(
                params={"name": product_name, "description": plan.blurb, "metadata": {"floatyard_plan": plan_id}}
            )
            print(f"made product {product_name}")
        for interval, amount in (("month", plan.price_month), ("year", plan.price_year)):
            lookup = f"floatyard_{plan_id}_{interval}"
            existing = client.v1.prices.list(params={"lookup_keys": [lookup], "active": True, "limit": 1}).data
            cents = amount * 100
            if existing and existing[0].unit_amount == cents and existing[0].recurring.interval == interval:
                print(f"price {lookup}: US${amount} a {interval} (already there)")
                continue
            client.v1.prices.create(
                params={
                    "product": product.id,
                    "currency": "usd",
                    "unit_amount": cents,
                    "recurring": {"interval": interval},
                    "lookup_key": lookup,
                    "transfer_lookup_key": True,  # a changed amount takes the key over from the old price
                }
            )
            print(f"price {lookup}: US${amount} a {interval}")

    # ---- Webhook endpoint ------------------------------------------------------------------
    url = stack_output("apiUrl").rstrip("/") + "/billing/webhook"
    webhook_secret_id = stack_output("stripeWebhookSecretSecret")
    stored = (
        secrets.get_secret_value(SecretId=webhook_secret_id).get("SecretString", "")
        if _has_value(secrets, webhook_secret_id)
        else ""
    )
    endpoints = [e for e in client.v1.webhook_endpoints.list(params={"limit": 100}).data if e.url == url]
    if endpoints and stored.startswith("whsec_"):
        client.v1.webhook_endpoints.update(endpoints[0].id, params={"enabled_events": EVENTS})
        print(f"webhook {url} (already there)")
    else:
        for old in endpoints:  # its signing secret is unknown to us: replace it
            client.v1.webhook_endpoints.delete(old.id)
        made = client.v1.webhook_endpoints.create(
            params={"url": url, "enabled_events": EVENTS, "description": f"Floatyard {STAGE}"}
        )
        secrets.put_secret_value(SecretId=webhook_secret_id, SecretString=made.secret)
        print(f"webhook {url} (made; signing secret stored in {webhook_secret_id})")

    # ---- Customer portal -------------------------------------------------------------------
    configs = [c for c in client.v1.billing_portal.configurations.list(params={"active": True, "limit": 100}).data]
    ours = [c for c in configs if (c.metadata or {}).get("app") == "floatyard"]
    portal = {
        "business_profile": {"headline": "Manage your Floatyard subscription"},
        "features": {
            "payment_method_update": {"enabled": True},
            "invoice_history": {"enabled": True},
            "customer_update": {"enabled": True, "allowed_updates": ["email", "address"]},
            "subscription_cancel": {"enabled": True, "mode": "at_period_end"},
        },
    }
    if ours:
        client.v1.billing_portal.configurations.update(ours[0].id, params=portal)
        print("customer portal settings (updated)")
    else:
        client.v1.billing_portal.configurations.create(params={**portal, "metadata": {"app": "floatyard"}})
        print("customer portal settings (made)")
    print(json.dumps({"done": True, "mode": mode}))


def _has_value(secrets, secret_id: str) -> bool:
    try:
        secrets.get_secret_value(SecretId=secret_id)
        return True
    except secrets.exceptions.ResourceNotFoundException:
        return False


if __name__ == "__main__":
    main()
