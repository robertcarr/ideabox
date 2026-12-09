"""Tests for the `api` Lambda, driven with API Gateway HTTP API (payload v2) events."""

import json
from dataclasses import dataclass
from typing import Any

import pytest


@dataclass
class FakeContext:
    function_name: str = "api"
    memory_limit_in_mb: int = 256
    invoked_function_arn: str = "arn:aws:lambda:us-west-2:476474658599:function:api"
    aws_request_id: str = "req-1"


def http_event(path: str, method: str = "GET", claims: dict[str, Any] | None = None, origin: str | None = None) -> dict:
    headers = {"origin": origin} if origin else {}
    ctx: dict[str, Any] = {
        "http": {"method": method, "path": path, "protocol": "HTTP/1.1", "sourceIp": "1.2.3.4", "userAgent": "test"},
        "requestId": "r1",
        "routeKey": f"{method} {path}",
        "stage": "$default",
    }
    if claims is not None:
        ctx["authorizer"] = {"jwt": {"claims": claims, "scopes": None}}
    return {
        "version": "2.0",
        "routeKey": f"{method} {path}",
        "rawPath": path,
        "rawQueryString": "",
        "headers": headers,
        "requestContext": ctx,
        "isBase64Encoded": False,
    }


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("STAGE", "test")
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://localhost:5173,https://dev.example.com")
    monkeypatch.setenv("POWERTOOLS_TRACE_DISABLED", "true")
    from ideaboard_core.config import get_settings

    get_settings.cache_clear()
    import importlib

    import api.app as module

    return importlib.reload(module)


def call(api, event) -> tuple[int, dict, dict]:
    res = api.handler(event, FakeContext())
    return res["statusCode"], json.loads(res["body"]), res.get("headers") or {}


def test_health_is_public(api):
    status, body, _ = call(api, http_event("/health"))
    assert status == 200
    assert body == {"status": "ok", "app": "Ideaboard", "stage": "test", "version": "0.1.0"}


def test_me_returns_the_verified_caller(api):
    claims = {
        "sub": "user-123",
        "email": "dana@example.com",
        "name": "Dana",
        "picture": "https://lh3.googleusercontent.com/a/x",
        "cognito:groups": "[platform-admins testers]",
    }
    status, body, _ = call(api, http_event("/me", claims=claims))
    assert status == 200
    assert body == {
        "id": "user-123",
        "email": "dana@example.com",
        "name": "Dana",
        "picture": "https://lh3.googleusercontent.com/a/x",
        "isPlatformAdmin": True,
    }


def test_me_without_verified_claims_is_401(api):
    status, body, _ = call(api, http_event("/me"))
    assert status == 401
    assert body["error"]["code"] == "not_authenticated"


def test_unknown_route_is_a_json_404(api):
    status, body, _ = call(api, http_event("/nope"))
    assert status == 404
    assert body["error"]["code"] == "not_found"


def test_cors_allows_only_configured_origins(api):
    _, _, headers = call(api, http_event("/health", origin="https://dev.example.com"))
    assert headers.get("Access-Control-Allow-Origin") == "https://dev.example.com"
    _, _, headers = call(api, http_event("/health", origin="https://evil.example.com"))
    assert "Access-Control-Allow-Origin" not in headers


def test_unexpected_errors_do_not_leak_details(api, monkeypatch):
    def boom():
        raise RuntimeError("secret table name in here")

    monkeypatch.setattr(api, "get_settings", boom)
    status, body, _ = call(api, http_event("/health"))
    assert status == 500
    assert body == {"error": {"code": "internal_error", "message": "Something went wrong. Please try again."}}


def test_health_reports_the_configured_product_name(api, monkeypatch):
    from ideaboard_core.config import get_settings

    monkeypatch.setenv("APP_NAME", "Sparkpad")
    get_settings.cache_clear()
    _, body, _ = call(api, http_event("/health"))
    assert body["app"] == "Sparkpad"
