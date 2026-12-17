"""Builds every resource for one stage and returns the outputs the frontend and scripts need."""

import pulumi

from .api import create_api
from .auth import create_auth
from .data import create_table
from .email import create_email
from .hosting import create_app
from .kms import create_key
from .settings import Settings


def build(s: Settings) -> dict[str, pulumi.Input[str]]:
    key = create_key(s)
    table = create_table(s, key)
    web_app, web_branch, web_url, web_urls = create_app(s)
    # Every address the site is served at may sign in and call the API (plus localhost, except in prod).
    app_urls = [*s.dev_origins, *web_urls]
    auth = create_auth(s, app_urls)
    api = create_api(s, key, table, auth, web_url, app_urls, create_email(s))
    return {
        "appName": s.app_name,
        # Read by scripts/deploy_frontend.sh into VITE_GTM_ID; empty means no tracking.
        "gtmId": s.gtm_id or "",
        "stage": s.stage,
        "region": s.region,
        "apiUrl": api.url,
        "webUrl": web_url,
        "amplifyAppId": web_app.id,
        "amplifyBranch": web_branch.branch_name,
        "userPoolId": auth.pool.id,
        "userPoolClientId": auth.client.id,
        "authDomain": auth.domain,
        "tableName": table.name,
        "googleSignIn": "enabled" if s.google_enabled else "disabled",
        "aiProvider": s.ai_provider,
        "aiModel": s.models[0],
        "aiApiKeySecret": api.ai_api_key_secret.name,
        "stripeSecretKeySecret": api.stripe_secret_key.name,
        "stripeWebhookSecretSecret": api.stripe_webhook_secret.name,
    }
