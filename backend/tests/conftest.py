from types import SimpleNamespace as NS

import pytest

from ideaboard_core.config import get_settings


@pytest.fixture(autouse=True)
def fresh_settings():
    """Settings are cached per process; each test starts from its own environment."""
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def ddb_table(monkeypatch):
    """A moto DynamoDB table with the same keys and indexes as infra/ideaboard_infra/data.py."""
    import boto3
    from moto import mock_aws

    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-west-2")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="us-west-2")
        attrs = ["PK", "SK", "GSI1PK", "GSI1SK", "GSI2PK", "GSI2SK"]
        ddb.create_table(
            TableName="ideaboard-test",
            BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "PK", "KeyType": "HASH"}, {"AttributeName": "SK", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": a, "AttributeType": "S"} for a in attrs],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": f"GSI{n}",
                    "KeySchema": [
                        {"AttributeName": f"GSI{n}PK", "KeyType": "HASH"},
                        {"AttributeName": f"GSI{n}SK", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
                for n in (1, 2)
            ],
        )
        yield ddb


@pytest.fixture
def api(ddb_table, monkeypatch):
    """The API Lambda module, reloaded with test settings and the moto table."""
    monkeypatch.setenv("STAGE", "test")
    monkeypatch.setenv("TABLE_NAME", "ideaboard-test")
    monkeypatch.setenv("POWERTOOLS_TRACE_DISABLED", "true")
    import importlib

    import api.app as module

    module = importlib.reload(module)
    module.get_store.cache_clear()
    return module


@pytest.fixture
def assistant_api(api, monkeypatch):
    """The API with the assistant configured, and Lambda invocations captured instead of made."""
    from ideaboard_core.config import get_settings

    monkeypatch.setenv("ASSISTANT_FUNCTION", "ideaboard-test-assistant")
    monkeypatch.setenv("AI_DAILY_QUESTIONS", "2")
    get_settings.cache_clear()
    invoked: list[dict] = []
    api.get_questions.cache_clear()
    monkeypatch.setattr(api, "get_lambda", lambda: NS(invoke=lambda **kw: invoked.append(kw)))
    api.invoked = invoked
    return api
