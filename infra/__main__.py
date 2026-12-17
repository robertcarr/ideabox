"""Pulumi entry point. All resources are defined in ideaboard_infra.stack."""

import pulumi
import pulumi_aws as aws

from ideaboard_infra.guard import assert_account
from ideaboard_infra.settings import DEFAULT_AI_PROVIDER, Settings
from ideaboard_infra.stack import build

config = pulumi.Config("ideaboard")
stage = config.require("stage")

# Refuse to define anything unless these credentials are for this stage's account.
caller = aws.get_caller_identity()
assert_account(stage, caller.account_id)

settings = Settings(
    stage=stage,
    account_id=caller.account_id,
    region=aws.get_region().region,
    google_client_id=config.get("googleClientId"),
    google_client_secret=config.get_secret("googleClientSecret"),
    app_name=config.get("appName") or "Floatyard",
    ai_provider=config.get("aiProvider") or DEFAULT_AI_PROVIDER,
    ai_model=config.get("aiModel") or "",
    ai_fallback_model=config.get("aiFallbackModel") or "",
    ai_daily_questions=config.get_int("aiDailyQuestions") or 50,
    domain=config.get("domain") or None,
    signup_notify_email=config.get("signupNotifyEmail") or None,
    gtm_id=config.get("gtmId") or None,
)

for name, value in build(settings).items():
    pulumi.export(name, value)
