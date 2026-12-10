"""The Converse client: Anthropic-format requests in, Converse out, and replies translated back,
so the assistant's loop runs unchanged on any Bedrock model (no test calls Bedrock)."""

import pytest

from ideaboard_core.ai_converse import MAX_OUTPUT_TOKENS, ConverseClient
from ideaboard_core.assistant import answer_question, make_client
from ideaboard_core.auth import Principal
from ideaboard_core.desk_store import DeskStore
from ideaboard_core.onboarding import DEMO_TITLE, ensure_onboarded
from ideaboard_core.plugins import default_registry
from ideaboard_core.plugins.base import ToolContext

MODEL = "us.amazon.ergo-1.0"
REASONING = {"reasoningContent": {"reasoningText": {"text": "Look first.", "signature": "sig"}}}


def converse_reply(*content, stop="end_turn"):
    return {
        "output": {"message": {"role": "assistant", "content": list(content)}},
        "stopReason": stop,
        "usage": {"inputTokens": 90, "outputTokens": 12, "cacheReadInputTokens": 30},
    }


class FakeRuntime:
    def __init__(self, *replies):
        self.replies = list(replies)
        self.requests: list[dict] = []

    def converse(self, **request):
        self.requests.append(request)
        return self.replies.pop(0)


@pytest.fixture
def ctx(ddb_table):
    store = DeskStore("ideaboard-test", default_registry())
    ensure_onboarded(store, "dana", "Ideaboard")
    return ToolContext(principal=Principal(user_id="dana"), repo=store, app_name="Ideaboard")


def test_the_assistant_loop_runs_on_converse(ctx):
    runtime = FakeRuntime(
        converse_reply(REASONING, {"toolUse": {"toolUseId": "c1", "name": "list_ideas", "input": {}}}, stop="tool_use"),
        converse_reply({"text": f"You have one idea: {DEMO_TITLE}."}),
    )
    answer = answer_question(
        ConverseClient("us-west-2", runtime),
        model=MODEL,
        registry=default_registry(),
        ctx=ctx,
        question="How many ideas do I have?",
        today="2026-12-10",
        personal="I like short answers.",
    )
    assert answer.text == f"You have one idea: {DEMO_TITLE}."
    assert len(answer.idea_ids) == 1
    assert answer.usage["input_tokens"] == 180 and answer.usage["cache_read_input_tokens"] == 60
    assert answer.usage["model"] == MODEL and answer.usage["rounds"] == 2

    first, second = runtime.requests
    assert first["modelId"] == MODEL and first["inferenceConfig"] == {"maxTokens": MAX_OUTPUT_TOKENS}
    assert "coach" in first["system"][0]["text"] and "I like short answers." in first["system"][1]["text"]
    assert [t["toolSpec"]["name"] for t in first["toolConfig"]["tools"]] == [
        "get_idea",
        "list_ideas",
        "list_item_kinds",
        "read_web_page",
        "web_search",
    ]
    assert first["toolConfig"]["tools"][0]["toolSpec"]["inputSchema"]["json"]["type"] == "object"
    assert "output_config" not in first and "cache_control" not in first  # Claude-only, dropped
    assert first["messages"] == [{"role": "user", "content": [{"text": "How many ideas do I have?"}]}]

    # The reply goes back exactly as it came (reasoning included), then the tool's result.
    assistant_turn, results = second["messages"][1], second["messages"][2]
    assert assistant_turn == {"role": "assistant", "content": [REASONING, first_tool_use()]}
    result = results["content"][0]["toolResult"]
    assert result["toolUseId"] == "c1" and result["status"] == "success" and DEMO_TITLE in result["content"][0]["text"]


def first_tool_use():
    return {"toolUse": {"toolUseId": "c1", "name": "list_ideas", "input": {}}}


def test_tool_errors_and_stop_reasons_translate(ctx):
    runtime = FakeRuntime(
        converse_reply(
            {"toolUse": {"toolUseId": "x", "name": "get_idea", "input": {"idea_id": "nope"}}}, stop="tool_use"
        ),
        converse_reply(stop="guardrail_intervened"),
    )
    answer = answer_question(
        ConverseClient("us-west-2", runtime),
        model=MODEL,
        registry=default_registry(),
        ctx=ctx,
        question="Hi",
        today="2026-12-10",
    )
    assert answer.usage["stop"] == "refusal" and answer.text.startswith("I can't help with that one")
    result = runtime.requests[1]["messages"][2]["content"][0]["toolResult"]
    assert result["status"] == "error" and result["content"][0]["text"].startswith("Not found")


def test_blocks_this_sdk_could_not_read_are_not_sent_back(ctx):
    runtime = FakeRuntime(
        converse_reply({"SDK_UNKNOWN_MEMBER": {"name": "newThing"}}, first_tool_use(), stop="tool_use"),
        converse_reply({"text": "Done."}),
    )
    answer_question(
        ConverseClient("us-west-2", runtime),
        model=MODEL,
        registry=default_registry(),
        ctx=ctx,
        question="Hi",
        today="2026-12-10",
    )
    assert runtime.requests[1]["messages"][1]["content"] == [first_tool_use()]


def test_make_client_and_the_default_provider(monkeypatch):
    from ideaboard_core.config import DEFAULT_AI_MODEL, DEFAULT_AI_PROVIDER, get_settings

    assert isinstance(make_client("bedrock-converse", region="us-west-2", fallback_model=MODEL), ConverseClient)
    assert (DEFAULT_AI_PROVIDER, DEFAULT_AI_MODEL) == ("bedrock-converse", MODEL)
    monkeypatch.delenv("AI_PROVIDER", raising=False)
    monkeypatch.delenv("AI_MODEL", raising=False)
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.ai_provider == "bedrock-converse" and settings.ai_model == MODEL
    get_settings.cache_clear()
