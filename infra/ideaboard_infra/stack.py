"""Builds every resource for one stage and returns the outputs the frontend and scripts need."""

import pulumi

from .api import create_api
from .auth import create_auth
from .data import create_table
from .hosting import create_app
from .kms import create_key
from .settings import Settings


def build(s: Settings) -> dict[str, pulumi.Input[str]]:
    key = create_key(s)
    table = create_table(s, key)
    web_app, web_branch, web_url = create_app(s)
    auth = create_auth(s, web_url)
    api = create_api(s, key, table, auth, web_url)
    return {
        "appName": s.app_name,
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
