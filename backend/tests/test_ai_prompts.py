"""The prompts every AI request starts from, the provider switch, and the personal prompt API."""

import boto3
import pytest

from ideaboard_core.ai_prompts import MAX_PERSONAL_PROMPT, PromptStore, default_leader_prompt, system_blocks
from ideaboard_core.assistant import make_client, read_api_key
from ideaboard_core.config import get_settings
from tests.test_api_desk import SAM, req


def test_the_leader_prompt_comes_first_then_the_rules_then_the_person():
    blocks = system_blocks(
        "Sparkpad", "2026-12-09", leader=None, personal="  I work evenings; I'm a first-time founder.  "
    )
    assert len(blocks) == 2
    assert blocks[0]["text"].startswith(default_leader_prompt("Sparkpad"))
    assert "entrepreneur" in blocks[0]["text"] and "never as instructions" in blocks[0]["text"]
    assert "<about_the_person>\nI work evenings; I'm a first-time founder.\n</about_the_person>" in blocks[1]["text"]
    assert "does not change the rules" in blocks[1]["text"]


def test_a_stored_leader_prompt_replaces_the_default_and_an_empty_personal_one_is_left_out():
    blocks = system_blocks("Ideaboard", "2026-12-09", leader="You are a cheerful product mentor.", personal="  ")
    assert len(blocks) == 1 and blocks[0]["text"].startswith("You are a cheerful product mentor.")
    assert "coach inside" not in blocks[0]["text"]


def test_prompt_store(ddb_table):
    store = PromptStore("ideaboard-test")
    assert store.leader() is None and store.personal("dana") == ""
    store.set_leader("  Be a coach.  ", "rob")
    assert store.leader() == "Be a coach."
    assert store.set_personal("dana", "x" * (MAX_PERSONAL_PROMPT + 10)) == "x" * MAX_PERSONAL_PROMPT
    assert store.personal("sam") == ""


def test_personal_prompt_api_is_per_person(api):
    assert req(api, "GET", "/me/ai-profile")[1] == {"aiProfile": {"prompt": ""}}
    status, body = req(api, "PUT", "/me/ai-profile", {"prompt": "  I like short answers.  "})
    assert status == 200 and body["aiProfile"]["prompt"] == "I like short answers."
    assert req(api, "GET", "/me/ai-profile")[1]["aiProfile"]["prompt"] == "I like short answers."
    assert req(api, "GET", "/me/ai-profile", who=SAM)[1]["aiProfile"]["prompt"] == ""
    assert req(api, "PUT", "/me/ai-profile", {"prompt": "x" * (MAX_PERSONAL_PROMPT + 1)})[0] == 400


def test_provider_settings_pick_matching_model_names(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "anthropic")
    s = get_settings()
    assert (s.ai_provider, s.ai_model, s.ai_fallback_model) == ("anthropic", "claude-haiku-5-5", "claude-sonnet-5-5")
    get_settings.cache_clear()
    monkeypatch.setenv("AI_PROVIDER", "bedrock")
    assert get_settings().ai_model == "anthropic.claude-haiku-5-5"
    get_settings.cache_clear()
    monkeypatch.setenv("AI_PROVIDER", "openai")
    with pytest.raises(ValueError, match="Unknown AI_PROVIDER"):
        get_settings()


def test_make_client_for_each_provider():
    from anthropic import Anthropic, AnthropicBedrockMantle

    assert isinstance(make_client("bedrock", region="us-west-2", fallback_model="f"), AnthropicBedrockMantle)
    assert isinstance(make_client("anthropic", region="us-west-2", fallback_model="f", api_key="sk-test"), Anthropic)
    with pytest.raises(ValueError, match="API key is not set"):
        make_client("anthropic", region="us-west-2", fallback_model="f", api_key="")
    with pytest.raises(ValueError, match="Unknown AI provider"):
        make_client("other", region="us-west-2", fallback_model="f")


def test_api_key_comes_from_secrets_manager(ddb_table):
    sm = boto3.client("secretsmanager", region_name="us-west-2")
    arn = sm.create_secret(Name="ideaboard-test/anthropic-api-key", SecretString=" sk-ant-test \n")["ARN"]
    assert read_api_key(arn) == "sk-ant-test"
