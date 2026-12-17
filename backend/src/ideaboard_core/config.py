"""Settings read from the Lambda environment (set by the Pulumi program)."""

import os
from dataclasses import dataclass
from functools import lru_cache

DEFAULT_APP_NAME = "Floatyard"
# The provider and model are settings. For now: Amazon Ergo 1.0 on Bedrock, through the Converse
# API (its US cross-region inference profile), while Claude on Bedrock waits on AWS's account review.
# For Claude, a declined question (a safety refusal) is retried once on the fallback model; Converse
# has no such fallback, so its fallback is the same model. Model names differ by provider.
DEFAULT_AI_PROVIDER = "bedrock-converse"
DEFAULT_AI_MODELS = {
    "bedrock-converse": ("us.amazon.ergo-1.0", "us.amazon.ergo-1.0"),
    "bedrock": ("anthropic.claude-haiku-5-5", "anthropic.claude-sonnet-5-5"),
    "anthropic": ("claude-haiku-5-5", "claude-sonnet-5-5"),
}
DEFAULT_AI_MODEL, DEFAULT_AI_FALLBACK_MODEL = DEFAULT_AI_MODELS[DEFAULT_AI_PROVIDER]
DEFAULT_AI_DAILY_QUESTIONS = 50


@dataclass(frozen=True)
class Settings:
    stage: str
    table_name: str
    allowed_origins: tuple[str, ...]
    # The public product name (renameable); internal identifiers keep the code name "ideaboard".
    app_name: str = DEFAULT_APP_NAME
    ai_provider: str = DEFAULT_AI_PROVIDER
    ai_model: str = DEFAULT_AI_MODEL
    ai_fallback_model: str = DEFAULT_AI_FALLBACK_MODEL
    ai_region: str = "us-west-2"
    ai_daily_questions: int = DEFAULT_AI_DAILY_QUESTIONS
    # The Lambda that answers questions (the API starts it and returns at once).
    assistant_function: str = ""
    # Secrets Manager secret holding the provider's API key (Anthropic's API only).
    ai_api_key_secret: str = ""
    # Payments (Stripe): where the app lives (for checkout return links) and the secrets' ARNs.
    app_url: str = ""
    stripe_secret_key_secret: str = ""
    stripe_webhook_secret_secret: str = ""
    # Team emails (notifications.py): who hears about new accounts, the sender, and the user pool to look people up in.
    signup_notify_to: str = ""
    notify_from: str = ""
    user_pool_id: str = ""

    @property
    def is_prod(self) -> bool:
        return self.stage == "prod"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    provider = os.environ.get("AI_PROVIDER", "").strip() or DEFAULT_AI_PROVIDER
    if provider not in DEFAULT_AI_MODELS:
        raise ValueError(f"Unknown AI_PROVIDER {provider!r}; use one of {sorted(DEFAULT_AI_MODELS)}.")
    origins = tuple(o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip())
    return Settings(
        stage=os.environ.get("STAGE", "local"),
        table_name=os.environ.get("TABLE_NAME", ""),
        allowed_origins=origins,
        app_name=os.environ.get("APP_NAME", "").strip() or DEFAULT_APP_NAME,
        ai_provider=provider,
        ai_model=os.environ.get("AI_MODEL", "").strip() or DEFAULT_AI_MODELS[provider][0],
        ai_fallback_model=os.environ.get("AI_FALLBACK_MODEL", "").strip() or DEFAULT_AI_MODELS[provider][1],
        ai_api_key_secret=os.environ.get("AI_API_KEY_SECRET", ""),
        ai_region=os.environ.get("AI_REGION", "").strip() or os.environ.get("AWS_REGION", "us-west-2"),
        ai_daily_questions=int(os.environ.get("AI_DAILY_QUESTIONS", "") or DEFAULT_AI_DAILY_QUESTIONS),
        assistant_function=os.environ.get("ASSISTANT_FUNCTION", ""),
        app_url=os.environ.get("APP_URL", "").rstrip("/"),
        stripe_secret_key_secret=os.environ.get("STRIPE_SECRET_KEY_SECRET", ""),
        stripe_webhook_secret_secret=os.environ.get("STRIPE_WEBHOOK_SECRET_SECRET", ""),
        signup_notify_to=os.environ.get("SIGNUP_NOTIFY_TO", ""),
        notify_from=os.environ.get("NOTIFY_FROM", ""),
        user_pool_id=os.environ.get("USER_POOL_ID", ""),
    )
