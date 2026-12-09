"""Settings read from the Lambda environment (set by the Pulumi program)."""

import os
from dataclasses import dataclass
from functools import lru_cache

DEFAULT_APP_NAME = "Ideaboard"


@dataclass(frozen=True)
class Settings:
    stage: str
    table_name: str
    allowed_origins: tuple[str, ...]
    # The public product name (renameable); internal identifiers keep the code name "ideaboard".
    app_name: str = DEFAULT_APP_NAME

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
    )
