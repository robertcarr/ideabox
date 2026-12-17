from dataclasses import dataclass
from pathlib import Path

import pulumi

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_BUILD = REPO_ROOT / "backend" / "build"
LOCAL_DEV_ORIGIN = "http://localhost:5173"


# (model, fallback model) per provider: Bedrock prefixes Anthropic's model names with "anthropic.".
# For now the default is Amazon Ergo on Bedrock (Converse API), while Claude on Bedrock awaits AWS's review.
DEFAULT_AI_PROVIDER = "bedrock-converse"
AI_MODELS = {
    "bedrock-converse": ("us.amazon.ergo-1.0", "us.amazon.ergo-1.0"),
    "bedrock": ("anthropic.claude-haiku-5-5", "anthropic.claude-sonnet-5-5"),
    "anthropic": ("claude-haiku-5-5", "claude-sonnet-5-5"),
}


@dataclass(frozen=True)
class Settings:
    stage: str
    account_id: str
    region: str
    google_client_id: str | None = None
    google_client_secret: pulumi.Input[str] | None = None
    # Public product name. Resource names keep the code name "ideaboard" so a rename never recreates them.
    app_name: str = "Floatyard"
    # The assistant: which provider serves Claude ("bedrock" or "anthropic"), and which models.
    # Empty model names mean that provider's defaults (AI_MODELS); names differ by provider.
    ai_provider: str = DEFAULT_AI_PROVIDER
    ai_model: str = ""
    ai_fallback_model: str = ""
    ai_daily_questions: int = 50
    # The site's own domain (e.g. floatyard.net), served by Amplify; its Route 53 zone must be in
    # this account. None: the Amplify address only.
    domain: str | None = None
    # Who is emailed about every new account (needs a domain to send from); None: no emails.
    signup_notify_email: str | None = None
    # Google Tag Manager container (e.g. GTM-XXXXXXX) loaded by the site; None: no tracking.
    gtm_id: str | None = None

    @property
    def dev_origins(self) -> list[str]:
        """Addresses for local development (npm run dev), allowed to sign in and call the API, but never in prod."""
        return [] if self.is_prod else [LOCAL_DEV_ORIGIN]

    @property
    def models(self) -> tuple[str, str]:
        """(model, fallback model) for the configured provider."""
        if self.ai_provider not in AI_MODELS:
            raise ValueError(f"ideaboard:aiProvider must be one of {sorted(AI_MODELS)}, not {self.ai_provider!r}.")
        default, fallback = AI_MODELS[self.ai_provider]
        return self.ai_model or default, self.ai_fallback_model or fallback

    @property
    def prefix(self) -> str:
        return f"ideaboard-{self.stage}"

    @property
    def is_prod(self) -> bool:
        return self.stage == "prod"

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)
