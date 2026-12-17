"""The `assistant` Lambda: answers one question with Claude on Amazon Bedrock.

The API starts it asynchronously with {"userId", "questionId"} and returns at once; the
person's browser checks GET /assistant/questions/{id} until the answer is ready. Answers can
take longer than API Gateway's 30-second limit, which is why this runs on its own.
"""

from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.utilities.typing import LambdaContext

from ideaboard_core.ai_prompts import PromptStore
from ideaboard_core.assistant import answer_question, idea_question, item_question, make_client, read_api_key
from ideaboard_core.assistant_store import AssistantStore
from ideaboard_core.auth import Principal
from ideaboard_core.config import get_settings
from ideaboard_core.desk_store import DeskStore
from ideaboard_core.link_preview import preview
from ideaboard_core.plugins import default_registry
from ideaboard_core.plugins.base import ToolContext
from ideaboard_core.usage_stats import UsageStats
from ideaboard_core.web_page import PageError

logger = Logger(service="assistant")


@lru_cache(maxsize=1)
def get_stores() -> tuple[DeskStore, AssistantStore, PromptStore]:
    settings = get_settings()
    return (
        DeskStore(settings.table_name, default_registry()),
        AssistantStore(settings.table_name),
        PromptStore(settings.table_name),
    )


@lru_cache(maxsize=1)
def get_usage() -> UsageStats:
    return UsageStats(get_settings().table_name)


def _count(kind: str, usage: dict[str, Any] | None, ok: bool) -> None:
    """Adds the model request to the day's totals for the admin area; never fails the answer."""
    try:
        get_usage().record_ai(kind, usage, ok=ok)  # type: ignore[arg-type]
    except Exception:
        logger.exception("Could not record AI usage")


@lru_cache(maxsize=1)
def get_client() -> Any:
    settings = get_settings()
    api_key = read_api_key(settings.ai_api_key_secret) if settings.ai_provider == "anthropic" else None
    return make_client(
        settings.ai_provider, region=settings.ai_region, fallback_model=settings.ai_fallback_model, api_key=api_key
    )


def run(event: dict[str, Any], client: Any) -> str:
    """Answers the question in `event`; returns its final status.

    `client` is a Claude client, or a function that makes one (so a setup problem, such as a
    missing API key, ends the question with an error instead of leaving it waiting).
    """
    from anthropic import BetaFallbackState

    settings = get_settings()
    desk, questions, prompts = get_stores()
    user_id, question_id = str(event["userId"]), str(event["questionId"])
    questions.set_status(user_id, question_id, "running")
    try:
        if callable(client) and not hasattr(client, "beta"):
            client = client()
        ctx = ToolContext(principal=Principal(user_id=user_id), repo=desk, app_name=settings.app_name)
        registry = default_registry()
        question = questions.question_text(user_id, question_id)
        # Questions about one item stay read-only (its panel pins answers itself); others may suggest items.
        access: tuple[str, ...] = ("read", "suggest")
        about = questions.about(user_id, question_id)
        if about and about.get("itemId"):
            question = item_question(desk, registry, user_id, about, question)
            access = ("read",)
        elif about:
            question = idea_question(desk, user_id, about["ideaId"], question)
        # One fallback state per conversation: a question that fell back stays on the fallback model.
        with BetaFallbackState():
            answer = answer_question(
                client,
                model=settings.ai_model,
                registry=registry,
                ctx=ctx,
                question=question,
                today=datetime.now(UTC).date().isoformat(),
                leader=prompts.leader(),
                personal=prompts.personal(user_id),
                access=access,
            )
    except Exception:
        logger.exception("Answering failed", extra={"questionId": question_id})
        _count("question", None, ok=False)
        questions.set_status(
            user_id, question_id, "error", error="The assistant could not answer just now. Please try again."
        )
        return "error"
    logger.info("Answered", extra={"questionId": question_id, "usage": answer.usage})
    _count("question", answer.usage, ok=True)
    questions.set_status(
        user_id,
        question_id,
        "done",
        answer={"text": answer.text, "ideaIds": answer.idea_ids, "suggested": answer.suggested},
        usage=answer.usage,
    )
    return "done"


@logger.inject_lambda_context
def handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    if event.get("task") == "link_preview":
        return link_preview(event, get_client)
    return {"status": run(event, get_client)}


def link_preview(event: dict[str, Any], client: Any) -> dict[str, Any]:
    """A link card's preview, for the API Lambda (which waits for it): {"preview": ...} or {"error": message}."""
    try:
        return {
            "preview": preview(
                str(event["url"]),
                client,
                get_settings().ai_model,
                on_usage=lambda usage, ok: _count("preview", usage, ok),
            )
        }
    except PageError as err:
        logger.info("Link preview: page not readable", extra={"reason": str(err)})
        return {"error": str(err)}
