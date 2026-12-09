"""Settings read from the Lambda environment (set by the Pulumi program)."""

import os
from dataclasses import dataclass
from functools import lru_cache

DEFAULT_APP_NAME = "Ideaboard"
# Claude on Amazon Bedrock. The model is a setting: Haiku 5.5 for now; if it declines a
# question (a safety refusal), the same request is retried once on the fallback model.
DEFAULT_AI_MODEL = "anthropic.claude-haiku-5-5"
DEFAULT_AI_FALLBACK_MODEL = "anthropic.claude-sonnet-5-5"
DEFAULT_AI_DAILY_QUESTIONS = 50


@dataclass(frozen=True)
class Settings:
    stage: str
    table_name: str
    allowed_origins: tuple[str, ...]
    # The public product name (renameable); internal identifiers keep the code name "ideaboard".
    app_name: str = DEFAULT_APP_NAME
    ai_model: str = DEFAULT_AI_MODEL
    ai_fallback_model: str = DEFAULT_AI_FALLBACK_MODEL
    ai_region: str = "us-west-2"
    ai_daily_questions: int = DEFAULT_AI_DAILY_QUESTIONS
    # The Lambda that answers questions (the API starts it and returns at once).
    assistant_function: str = ""

    @property
    def is_prod(self) -> bool:
        return self.stage == "prod"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    origins = tuple(o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip())
    return Settings(
        stage=os.environ.get("STAGE", "local"),
        table_name=os.environ.get("TABLE_NAME", ""),
        allowed_origins=origins,
        app_name=os.environ.get("APP_NAME", "").strip() or DEFAULT_APP_NAME,
        ai_model=os.environ.get("AI_MODEL", "").strip() or DEFAULT_AI_MODEL,
        ai_fallback_model=os.environ.get("AI_FALLBACK_MODEL", "").strip() or DEFAULT_AI_FALLBACK_MODEL,
        ai_region=os.environ.get("AI_REGION", "").strip() or os.environ.get("AWS_REGION", "us-west-2"),
        ai_daily_questions=int(os.environ.get("AI_DAILY_QUESTIONS", "") or DEFAULT_AI_DAILY_QUESTIONS),
        assistant_function=os.environ.get("ASSISTANT_FUNCTION", ""),
    )
