"""Any Bedrock model, through Bedrock's Converse API, behind the interface the assistant already uses.

The assistant's loop (assistant.py) speaks Anthropic's Messages format: it calls
`client.beta.messages.create(...)` and reads `content`, `stop_reason`, `usage` and `model`.
This client accepts the same requests, translates them to Converse, and translates the
replies back, so a non-Claude model (e.g. Amazon Ergo) needs no change to the loop.
This is the translation layer decision D11 in docs/MVP_PLAN.md anticipated.

What does not carry over is dropped: prompt caching hints, effort, and the refusal fallback
(Claude features). Blocks the loop does not understand (e.g. a model's reasoning) are kept
as they came and passed back unchanged on the next turn, as Converse expects.
"""

from dataclasses import dataclass, field
from types import SimpleNamespace
from typing import Any

# Answers are short; this stays within what Bedrock's models accept for one reply.
MAX_OUTPUT_TOKENS = 4096

_STOP = {
    "end_turn": "end_turn",
    "stop_sequence": "end_turn",
    "tool_use": "tool_use",
    "max_tokens": "max_tokens",
    "model_context_window_exceeded": "max_tokens",
    "guardrail_intervened": "refusal",
    "content_filtered": "refusal",
}


@dataclass
class Block:
    """One part of a reply, shaped like an Anthropic content block."""

    type: str
    raw: dict[str, Any] = field(default_factory=dict)
    text: str = ""
    id: str = ""
    name: str = ""
    input: dict[str, Any] = field(default_factory=dict)


def _block(raw: dict[str, Any]) -> Block:
    if "text" in raw:
        return Block("text", raw, text=raw["text"])
    if "toolUse" in raw:
        use = raw["toolUse"]
        return Block("tool_use", raw, id=use["toolUseId"], name=use["name"], input=use.get("input") or {})
    return Block("other", raw)


def _content(part: Any) -> dict[str, Any] | None:
    """One Anthropic-format content part (a dict the loop wrote, or a Block from a reply) as Converse."""
    if isinstance(part, Block):
        # A block this SDK could not parse cannot be sent back faithfully; leave it out.
        return None if "SDK_UNKNOWN_MEMBER" in part.raw else part.raw
    kind = part.get("type")
    if kind == "text":
        return {"text": part["text"]}
    if kind == "tool_result":
        return {
            "toolResult": {
                "toolUseId": part["tool_use_id"],
                "content": [{"text": str(part.get("content") or "(empty)")}],
                "status": "error" if part.get("is_error") else "success",
            }
        }
    raise ValueError(f"Cannot send a {kind!r} block through Converse.")


def to_converse_messages(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for m in messages:
        parts = m["content"]
        if isinstance(parts, str):
            content = [{"text": parts}]
        else:
            content = [c for c in (_content(p) for p in parts) if c is not None]
        out.append({"role": m["role"], "content": content})
    return out


class ConverseClient:
    """Looks like `anthropic.Anthropic` to the assistant (`client.beta.messages.create`)."""

    def __init__(self, region: str, runtime: Any | None = None):
        if runtime is None:
            import boto3
            from botocore.config import Config

            runtime = boto3.client(
                "bedrock-runtime",
                region_name=region,
                config=Config(read_timeout=60, retries={"max_attempts": 3, "mode": "standard"}),
            )
        self._runtime = runtime
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(
        self,
        *,
        model: str,
        max_tokens: int,
        messages: list[dict[str, Any]],
        system: list[dict[str, Any]] | None = None,
        tools: list[dict[str, Any]] | None = None,
        **_claude_only: Any,  # output_config, cache_control: Claude features with no Converse equivalent
    ) -> Any:
        request: dict[str, Any] = {
            "modelId": model,
            "messages": to_converse_messages(messages),
            "inferenceConfig": {"maxTokens": min(max_tokens, MAX_OUTPUT_TOKENS)},
        }
        if system:
            request["system"] = [{"text": b["text"]} for b in system if b.get("text")]
        if tools:
            request["toolConfig"] = {
                "tools": [
                    {
                        "toolSpec": {
                            "name": t["name"],
                            "description": t["description"],
                            "inputSchema": {"json": t["input_schema"]},
                        }
                    }
                    for t in tools
                ]
            }
        reply = self._runtime.converse(**request)
        usage = reply.get("usage", {})
        return SimpleNamespace(
            content=[_block(b) for b in reply.get("output", {}).get("message", {}).get("content", [])],
            stop_reason=_STOP.get(reply.get("stopReason", ""), reply.get("stopReason", "end_turn")),
            model=model,
            usage=SimpleNamespace(
                input_tokens=usage.get("inputTokens", 0),
                output_tokens=usage.get("outputTokens", 0),
                cache_read_input_tokens=usage.get("cacheReadInputTokens", 0),
                cache_creation_input_tokens=usage.get("cacheWriteInputTokens", 0),
            ),
        )
