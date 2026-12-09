import pytest

from ideaboard_core.config import get_settings


@pytest.fixture(autouse=True)
def fresh_settings():
    """Settings are cached per process; each test starts from its own environment."""
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
