import json

import pytest

from tests.test_api import FakeContext, http_event


@pytest.fixture
def mcp(monkeypatch):
    monkeypatch.setenv("POWERTOOLS_TRACE_DISABLED", "true")
    import importlib

    import mcp.app as module

    return importlib.reload(module)


def post(mcp, body, claims=None):
    event = http_event("/mcp", method="POST", claims=claims)
    event["body"] = body if isinstance(body, str) else json.dumps(body)
    res = mcp.handler(event, FakeContext())
    return res["statusCode"], json.loads(res["body"]) if res["body"] else None


def test_requires_sign_in(mcp):
    status, body = post(mcp, {"jsonrpc": "2.0", "id": 1, "method": "ping"})
    assert status == 401


def test_parse_errors_and_wrong_method(mcp):
    assert post(mcp, "{not json", claims={"sub": "u"})[1]["error"]["code"] == -32700
    event = http_event("/mcp", method="GET", claims={"sub": "u"})
    assert mcp.handler(event, FakeContext())["statusCode"] == 405


def test_protocol_works_and_data_tools_say_clearly_they_are_not_connected_yet(mcp):
    status, body = post(mcp, {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}, claims={"sub": "u"})
    assert status == 200 and body["result"]["serverInfo"]["name"] == "Ideaboard"
    status, body = post(mcp, {"jsonrpc": "2.0", "method": "notifications/initialized"}, claims={"sub": "u"})
    assert status == 202
    status, body = post(
        mcp, {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "list_ideas"}}, claims={"sub": "u"}
    )
    assert status == 503
    assert "not connected" in body["error"]["message"]
