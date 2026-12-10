"""The MCP server: protocol handling, tools from plugins, and per-person data access."""

import json

import pytest

from ideaboard_core.auth import Principal
from ideaboard_core.mcp import INVALID_PARAMS, INVALID_REQUEST, LATEST_VERSION, METHOD_NOT_FOUND, McpServer
from ideaboard_core.plugins import default_registry
from ideaboard_core.repository import InMemoryRepository

DANA = Principal(user_id="dana")
SAM = Principal(user_id="sam")


@pytest.fixture
def repo():
    r = InMemoryRepository()
    idea = r.add_idea("dana", "Solar backpack", ["hardware"])
    r.add_item("dana", idea.id, {"kind": "sticky", "text": "Rain cover?", "color": "yellow"})
    r.add_idea("sam", "Sam's secret idea")
    return r


@pytest.fixture
def server(repo):
    return McpServer(default_registry(), lambda: repo, app_name="Ideaboard", version="0.1.0")


def rpc(server, method, params=None, who=DANA, msg_id=1):
    msg = {"jsonrpc": "2.0", "id": msg_id, "method": method}
    if params is not None:
        msg["params"] = params
    return server.handle(msg, who)


def call(server, name, arguments=None, who=DANA):
    return rpc(server, "tools/call", {"name": name, "arguments": arguments or {}}, who)["result"]


def test_initialize_negotiates_the_version_and_names_the_product(server):
    r = rpc(server, "initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "t"}})[
        "result"
    ]
    assert r["protocolVersion"] == "2025-03-26"
    assert r["serverInfo"] == {"name": "Ideaboard", "version": "0.1.0"}
    assert r["capabilities"] == {"tools": {"listChanged": False}}
    unknown = rpc(server, "initialize", {"protocolVersion": "1999-01-01"})["result"]
    assert unknown["protocolVersion"] == LATEST_VERSION


def test_product_name_is_configurable(repo):
    server = McpServer(default_registry(), lambda: repo, app_name="Sparkpad", version="0.1.0")
    assert rpc(server, "initialize", {})["result"]["serverInfo"]["name"] == "Sparkpad"


def test_notifications_get_no_response_and_ping_works(server):
    assert server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}, DANA) is None
    assert rpc(server, "ping") == {"jsonrpc": "2.0", "id": 1, "result": {}}


def test_lists_plugin_tools_with_schemas_and_safety_hints(server):
    tools = {t["name"]: t for t in rpc(server, "tools/list")["result"]["tools"]}
    assert set(tools) == {"list_ideas", "get_idea", "list_item_kinds", "suggest_item", "web_search", "read_web_page"}
    assert tools["get_idea"]["inputSchema"]["required"] == ["idea_id"]
    assert tools["get_idea"]["annotations"]["readOnlyHint"] is True
    assert tools["suggest_item"]["annotations"] == {
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": False,
        "openWorldHint": False,
    }


def test_reads_only_the_callers_ideas(server):
    dana = call(server, "list_ideas")["structuredContent"]["ideas"]
    assert [i["title"] for i in dana] == ["Solar backpack"]
    assert dana[0]["itemCount"] == 1
    sam = call(server, "list_ideas", who=SAM)["structuredContent"]["ideas"]
    assert [i["title"] for i in sam] == ["Sam's secret idea"]


def test_reading_someone_elses_idea_looks_like_it_does_not_exist(server, repo):
    sams = repo.list_ideas("sam")[0]
    r = call(server, "get_idea", {"idea_id": sams.id})
    assert r["isError"] is True
    assert "No idea" in r["content"][0]["text"]


def test_get_idea_returns_item_text(server, repo):
    idea = repo.list_ideas("dana")[0]
    r = call(server, "get_idea", {"idea_id": idea.id})
    assert r["isError"] is False
    assert r["structuredContent"]["items"][0]["text"] == "Rain cover?"
    assert json.loads(r["content"][0]["text"]) == r["structuredContent"]


def test_suggestions_are_validated_and_stored_as_pending(server, repo):
    idea = repo.list_ideas("dana")[0]
    ok = call(
        server,
        "suggest_item",
        {"idea_id": idea.id, "item": {"kind": "sticky", "text": "Try a lighter panel"}, "reason": "Weight"},
    )
    assert ok["isError"] is False
    stored = repo.list_items("dana", idea.id)[-1]
    assert stored["pending"] is True
    assert stored["createdBy"] == "assistant"
    assert stored["reason"] == "Weight"

    bad = call(
        server,
        "suggest_item",
        {"idea_id": idea.id, "item": {"kind": "sticky", "text": "x", "color": "neon"}, "reason": "r"},
    )
    assert bad["isError"] is True
    # Platform fields smuggled into the item are dropped, so a suggestion cannot pretend to be accepted.
    sneaky = {"kind": "sticky", "text": "x", "pending": False, "createdBy": "user"}
    call(server, "suggest_item", {"idea_id": idea.id, "item": sneaky, "reason": "r"})
    assert repo.list_items("dana", idea.id)[-1]["pending"] is True


def test_cannot_suggest_into_someone_elses_idea(server, repo):
    sams = repo.list_ideas("sam")[0]
    r = call(server, "suggest_item", {"idea_id": sams.id, "item": {"kind": "sticky", "text": "hi"}, "reason": "r"})
    assert r["isError"] is True
    assert repo.list_items("sam", sams.id) == []


def test_invalid_arguments_are_a_tool_error_not_a_crash(server):
    r = call(server, "get_idea", {})
    assert r["isError"] is True
    assert "Invalid arguments" in r["content"][0]["text"]


@pytest.mark.parametrize(
    ("message", "code"),
    [
        ({"jsonrpc": "1.0", "id": 1, "method": "ping"}, INVALID_REQUEST),
        ({"jsonrpc": "2.0", "id": 1}, INVALID_REQUEST),
        ("not an object", INVALID_REQUEST),
        ({"jsonrpc": "2.0", "id": 1, "method": "resources/list"}, METHOD_NOT_FOUND),
        ({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "rm_rf"}}, INVALID_PARAMS),
    ],
)
def test_protocol_errors(server, message, code):
    assert server.handle(message, DANA)["error"]["code"] == code


def test_unexpected_failures_do_not_leak_details(repo):
    def broken():
        raise RuntimeError("table arn:aws:dynamodb:secret")

    server = McpServer(default_registry(), broken, app_name="Ideaboard", version="0.1.0")
    r = rpc(server, "tools/call", {"name": "list_ideas", "arguments": {}})
    assert r["error"] == {"code": -32603, "message": "Internal error."}
