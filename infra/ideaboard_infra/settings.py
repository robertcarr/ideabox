from dataclasses import dataclass
from pathlib import Path

import pulumi

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_BUILD = REPO_ROOT / "backend" / "build"
LOCAL_DEV_ORIGIN = "http://localhost:5173"


@dataclass(frozen=True)
class Settings:
    stage: str
    account_id: str
    region: str
    google_client_id: str | None = None
    google_client_secret: pulumi.Input[str] | None = None
    # Public product name. Resource names keep the code name "ideaboard" so a rename never recreates them.
    app_name: str = "Ideaboard"
    # The assistant: Claude on Amazon Bedrock (model ids as Bedrock names them).
    ai_model: str = "anthropic.claude-haiku-5-5"
    ai_fallback_model: str = "anthropic.claude-sonnet-5-5"
    ai_daily_questions: int = 50

    @property
    def prefix(self) -> str:
        return f"ideaboard-{self.stage}"

    @property
    def is_prod(self) -> bool:
        return self.stage == "prod"

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)
