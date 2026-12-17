"""The `api` Lambda: Ideaboard's HTTP API (behind API Gateway with a Cognito JWT authorizer).

Every route except /health acts for the signed-in person, whose identity comes from the
verified token. The data rules (what is valid, who may see what) live in ideaboard_core.
"""

import json
from datetime import date
from functools import lru_cache
from http import HTTPStatus
from typing import Any, Literal

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import Response, content_types
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools.utilities.typing import LambdaContext
from pydantic import BaseModel, Field, ValidationError

from ideaboard_core import __version__
from ideaboard_core.ai_prompts import MAX_PERSONAL_PROMPT, PromptStore
from ideaboard_core.assistant_store import MAX_QUESTION, AssistantStore
from ideaboard_core.auth import principal_from_event
from ideaboard_core.billing import Billing, BillingError, read_secret
from ideaboard_core.config import get_settings
from ideaboard_core.desk_store import MAX_DESCRIPTION, DeskStore, VersionConflict
from ideaboard_core.feedback_store import MAX_MESSAGE, FeedbackLimitReached, FeedbackStore
from ideaboard_core.http import ApiError, create_router
from ideaboard_core.items import ItemError
from ideaboard_core.notifications import person_from_pool, send_email, signup_message
from ideaboard_core.onboarding import ensure_onboarded
from ideaboard_core.plans import PLANS, AiLimitReached, PlanStore
from ideaboard_core.plugins import default_registry
from ideaboard_core.quick_questions import QuickQuestions, QuickQuestionStore, TourStore
from ideaboard_core.repository import NotFound
from ideaboard_core.usage_stats import UsageStats

logger = Logger(service="api")
tracer = Tracer(service="api")
app = create_router(logger)

MAX_MOVES = 200


@lru_cache(maxsize=1)
def get_store() -> DeskStore:
    return DeskStore(get_settings().table_name, default_registry())


@lru_cache(maxsize=1)
def get_questions() -> AssistantStore:
    return AssistantStore(get_settings().table_name)


_billing: Billing | None = None


def get_billing() -> Billing | None:
    """Payments, once the Stripe secret key is in its secret (docs/DEPLOY.md); None until then.

    Kept once found, but looked for again while missing, so a key put in after the Lambda started
    is picked up without a redeploy.
    """
    global _billing
    if _billing is None:
        settings = get_settings()
        key = read_secret(settings.stripe_secret_key_secret) if settings.stripe_secret_key_secret else ""
        if key:
            import stripe

            _billing = Billing(settings.table_name, stripe.StripeClient(key), app_url=settings.app_url)
    return _billing


_webhook_secret = ""


def get_webhook_secret() -> str:
    """The webhook's signing secret; looked for again while missing, like get_billing."""
    global _webhook_secret
    if not _webhook_secret:
        settings = get_settings()
        if settings.stripe_webhook_secret_secret:
            _webhook_secret = read_secret(settings.stripe_webhook_secret_secret)
    return _webhook_secret


@lru_cache(maxsize=1)
def get_quick_question_store() -> QuickQuestionStore:
    return QuickQuestionStore(get_settings().table_name)


@lru_cache(maxsize=1)
def get_plans() -> PlanStore:
    return PlanStore(get_settings().table_name)


@lru_cache(maxsize=1)
def get_prompts() -> PromptStore:
    return PromptStore(get_settings().table_name)


@lru_cache(maxsize=1)
def get_feedback() -> FeedbackStore:
    return FeedbackStore(get_settings().table_name)


@lru_cache(maxsize=1)
def get_usage() -> UsageStats:
    return UsageStats(get_settings().table_name)


def _record_active(event: dict[str, Any]) -> None:
    """Counts the caller as active today, for the admin area. Best-effort: never fails the request."""
    claims = ((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt", {}).get("claims") or {}
    if not claims.get("sub") or not get_settings().table_name:
        return
    try:
        get_usage().record_active(str(claims["sub"]))
    except Exception:
        logger.exception("Could not record activity")


@lru_cache(maxsize=1)
def get_lambda() -> Any:
    import boto3

    return boto3.client("lambda")


# ---- Errors -------------------------------------------------------------------------------


@app.exception_handler(NotFound)
def _not_found(err: NotFound) -> Response:
    return _json(HTTPStatus.NOT_FOUND, {"error": {"code": "not_found", "message": str(err)}})


@app.exception_handler(ItemError)
def _invalid_item(err: ItemError) -> Response:
    status = HTTPStatus.REQUEST_ENTITY_TOO_LARGE if err.too_large else HTTPStatus.BAD_REQUEST
    return _json(status, {"error": {"code": "too_large" if err.too_large else "invalid_item", "message": str(err)}})


@app.exception_handler(VersionConflict)
def _conflict(err: VersionConflict) -> Response:
    return _json(
        HTTPStatus.CONFLICT,
        {
            "error": {"code": "conflict", "message": "This was changed elsewhere. Showing the latest version."},
            "current": err.current,
        },
    )


def _json(status: HTTPStatus, body: dict[str, Any]) -> Response:
    return Response(status_code=status.value, content_type=content_types.APPLICATION_JSON, body=body)


def _user() -> str:
    return principal_from_event(app.current_event.raw_event).user_id


def _body(model: type[BaseModel]) -> Any:
    try:
        return model.model_validate(app.current_event.json_body or {})
    except (ValidationError, ValueError) as err:
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "The request body is not valid.") from err


# ---- Request bodies -------------------------------------------------------------------------

Tag = Field(min_length=1, max_length=32)


class NewIdea(BaseModel):
    title: str = Field(default="", max_length=200)


class IdeaPatch(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    tags: list[str] | None = Field(default=None, max_length=20)
    description: str | None = Field(default=None, max_length=MAX_DESCRIPTION)
    # Sending null clears the priority or the target date.
    priority: Literal["low", "medium", "high"] | None = None
    # When the person aims to finish the idea; a date (YYYY-MM-DD), stored as that string.
    targetDate: date | None = None  # noqa: N815 (matches the JSON)


class NewFeedback(BaseModel):
    rating: int = Field(ge=1, le=5)
    kind: Literal["suggestion", "missing", "problem", "praise"] = "suggestion"
    message: str = Field(default="", max_length=MAX_MESSAGE)
    # Where in the app it was sent from ("home", "idea"); never the idea's content.
    view: str | None = Field(default=None, max_length=40)
    appVersion: str | None = Field(default=None, max_length=40)  # noqa: N815 (matches the JSON)


class AiProfile(BaseModel):
    prompt: str = Field(default="", max_length=MAX_PERSONAL_PROMPT)


class QuestionAbout(BaseModel):
    """What a question is about: one idea's desk (its assistant bar), or one item on it (the
    sparkle button on the item)."""

    ideaId: str = Field(min_length=1, max_length=200)
    itemId: str | None = Field(default=None, min_length=1, max_length=200)


class NewQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=MAX_QUESTION)
    about: QuestionAbout | None = None


class LinkPreviewRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2_000)


class ItemPatch(BaseModel):
    patch: dict[str, Any]
    version: int | None = Field(default=None, ge=1)


class Move(BaseModel):
    id: str = Field(max_length=100)
    x: float
    y: float


class Moves(BaseModel):
    moves: list[Move] = Field(max_length=MAX_MOVES)


# ---- Routes ---------------------------------------------------------------------------------


@app.get("/health")
@tracer.capture_method
def health() -> dict[str, Any]:
    """Unauthenticated liveness check for monitors and deploy smoke tests."""
    settings = get_settings()
    return {"status": "ok", "app": settings.app_name, "stage": settings.stage, "version": __version__}


@app.get("/me")
@tracer.capture_method
def me() -> dict[str, Any]:
    """The signed-in person, as API Gateway verified them."""
    who = principal_from_event(app.current_event.raw_event)
    return {
        "id": who.user_id,
        "email": who.email,
        "name": who.name,
        "picture": who.picture,
        "isPlatformAdmin": who.is_platform_admin,
    }


def _onboard(user: str) -> bool:
    """Sets up a new person's account on their first visit (demo idea, trial) and tells the team.
    True if this request set it up (the site then reports a sign-up to analytics)."""
    settings = get_settings()
    new = ensure_onboarded(get_store(), user, settings.app_name)
    if new and settings.signup_notify_to:
        _notify_signup(settings)
    return new


def _notify_signup(settings: Any) -> None:
    """Best-effort: a failure is logged, and the person's sign-in goes on."""
    try:
        claims = app.current_event.request_context.authorizer.jwt_claim or {}
        username = str(claims.get("username") or claims.get("cognito:username") or claims.get("sub"))
        person = person_from_pool(settings.user_pool_id, username) if settings.user_pool_id else {}
        subject, text = signup_message(settings.app_name, settings.stage, person)
        send_email(settings.notify_from, settings.signup_notify_to, subject, text)
        logger.info("Sign-up email sent")
    except Exception:
        logger.exception("Sign-up email failed")


@app.get("/dashboard")
@tracer.capture_method
def dashboard() -> dict[str, Any]:
    """Home in one call. The first call for a new person creates their demo idea."""
    user = _user()
    new = _onboard(user)
    return get_store().dashboard(user) | ({"newAccount": True} if new else {})


@app.get("/ideas")
@tracer.capture_method
def list_ideas() -> dict[str, Any]:
    user = _user()
    new = _onboard(user)
    return {"ideas": get_store().list_idea_dicts(user)} | ({"newAccount": True} if new else {})


@app.post("/ideas")
@tracer.capture_method
def create_idea() -> Response:
    body = _body(NewIdea)
    return _json(HTTPStatus.CREATED, {"idea": get_store().create_idea(_user(), body.title)})


@app.patch("/ideas/<idea_id>")
@tracer.capture_method
def update_idea(idea_id: str) -> dict[str, Any]:
    body = _body(IdeaPatch)
    tags = None if body.tags is None else [t.strip().lower()[:32] for t in body.tags if t.strip()]
    changes = body.model_dump(include=body.model_fields_set)
    if tags is not None:
        changes["tags"] = tags
    return {"idea": get_store().update_idea(_user(), idea_id, changes)}


@app.delete("/ideas/<idea_id>")
@tracer.capture_method
def delete_idea(idea_id: str) -> Response:
    get_store().delete_idea(_user(), idea_id)
    return Response(status_code=HTTPStatus.NO_CONTENT.value)


@app.get("/ideas/<idea_id>/items")
@tracer.capture_method
def list_items(idea_id: str) -> dict[str, Any]:
    return {"items": get_store().list_item_dicts(_user(), idea_id)}


@app.post("/ideas/<idea_id>/items")
@tracer.capture_method
def create_item(idea_id: str) -> Response:
    data = app.current_event.json_body
    if not isinstance(data, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "Send the item as a JSON object.")
    return _json(HTTPStatus.CREATED, {"item": get_store().create_item(_user(), idea_id, data)})


@app.put("/ideas/<idea_id>/items/<item_id>")
@tracer.capture_method
def restore_item(idea_id: str, item_id: str) -> dict[str, Any]:
    """Puts back a deleted item with its original id (undo)."""
    data = app.current_event.json_body
    if not isinstance(data, dict):
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "Send the item as a JSON object.")
    return {"item": get_store().restore_item(_user(), idea_id, item_id, data)}


@app.patch("/ideas/<idea_id>/items/<item_id>")
@tracer.capture_method
def update_item(idea_id: str, item_id: str) -> dict[str, Any]:
    body = _body(ItemPatch)
    return {"item": get_store().update_item(_user(), idea_id, item_id, body.patch, body.version)}


@app.delete("/ideas/<idea_id>/items/<item_id>")
@tracer.capture_method
def delete_item(idea_id: str, item_id: str) -> Response:
    get_store().delete_item(_user(), idea_id, item_id)
    return Response(status_code=HTTPStatus.NO_CONTENT.value)


@app.post("/ideas/<idea_id>/moves")
@tracer.capture_method
def move_items(idea_id: str) -> dict[str, Any]:
    body = _body(Moves)
    return {"items": get_store().move_items(_user(), idea_id, [m.model_dump() for m in body.moves])}


# ---- AI coach settings ----------------------------------------------------------------------


@app.get("/me/ai-profile")
@tracer.capture_method
def get_ai_profile() -> dict[str, Any]:
    """The person's own prompt for the AI: who they are, how they work, what they want."""
    return {"aiProfile": {"prompt": get_prompts().personal(_user())}}


@app.put("/me/ai-profile")
@tracer.capture_method
def put_ai_profile() -> dict[str, Any]:
    body = _body(AiProfile)
    return {"aiProfile": {"prompt": get_prompts().set_personal(_user(), body.prompt)}}


@app.get("/me/quick-questions")
@tracer.capture_method
def get_quick_questions() -> dict[str, Any]:
    """The person's own quick questions for items, and where the built-in ones are hidden."""
    return {"quickQuestions": get_quick_question_store().get(_user())}


@app.put("/me/quick-questions")
@tracer.capture_method
def put_quick_questions() -> dict[str, Any]:
    body = _body(QuickQuestions)
    return {"quickQuestions": get_quick_question_store().put(_user(), body)}


class TourState(BaseModel):
    done: bool


@app.get("/me/tour")
@tracer.capture_method
def get_tour() -> dict[str, Any]:
    """Whether the person has finished or skipped the first-visit tour."""
    return {"tour": TourStore(get_settings().table_name).get(_user())}


@app.put("/me/tour")
@tracer.capture_method
def put_tour() -> dict[str, Any]:
    body = _body(TourState)
    return {"tour": TourStore(get_settings().table_name).set_done(_user(), body.done)}


# ---- Feedback -------------------------------------------------------------------------------


@app.post("/feedback")
@tracer.capture_method
def send_feedback() -> Response:
    body = _body(NewFeedback)
    try:
        saved = get_feedback().submit(
            _user(),
            rating=body.rating,
            kind=body.kind,
            message=body.message,
            view=body.view,
            app_version=body.appVersion,
        )
    except FeedbackLimitReached as err:
        raise ApiError(
            HTTPStatus.TOO_MANY_REQUESTS, "daily_limit", "Thanks for all the feedback today! Please send more tomorrow."
        ) from err
    logger.info("Feedback received", extra={"rating": body.rating, "kind": body.kind})
    return _json(HTTPStatus.CREATED, {"feedback": saved})


# ---- Assistant ------------------------------------------------------------------------------


@app.post("/assistant/questions")
@tracer.capture_method
def ask_question() -> Response:
    """Starts answering a question about the person's ideas; the answer arrives via GET (it can take a while)."""
    body = _body(NewQuestion)
    if not body.question.strip():
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "Ask a question first.")
    settings = get_settings()
    if not settings.assistant_function:
        raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "assistant_unavailable", "The assistant is not set up here yet.")
    user = _user()
    about = body.about.model_dump(exclude_none=True) if body.about else None
    if about:
        # Someone else's idea looks exactly like a missing one (list_items and get_idea raise NotFound).
        if about.get("itemId"):
            if not any(i["id"] == about["itemId"] for i in get_store().list_items(user, about["ideaId"])):
                raise NotFound("No such item.")
        else:
            get_store().get_idea(user, about["ideaId"])
    try:
        get_plans().take_ai_slot(user, safety_daily_cap=settings.ai_daily_questions)
    except AiLimitReached as err:
        code = "daily_limit" if err.period == "day" else "monthly_limit"
        raise ApiError(HTTPStatus.TOO_MANY_REQUESTS, code, _limit_message(user, err)) from err
    question = get_questions().create(user, body.question, about=about)
    get_lambda().invoke(
        FunctionName=settings.assistant_function,
        InvocationType="Event",
        Payload=json.dumps({"userId": user, "questionId": question["id"]}).encode(),
    )
    return _json(HTTPStatus.ACCEPTED, {"question": question})


# ---- Link previews ---------------------------------------------------------------------------


@app.post("/links/preview")
@tracer.capture_method
def preview_link() -> Response:
    """A link card's preview: the page's title, picture and a short summary.

    The assistant Lambda reads the page (public addresses only) and writes the summary; this waits
    for it. A page that cannot be read is a 422 with a message for the person.
    """
    body = _body(LinkPreviewRequest)
    settings = get_settings()
    if not settings.assistant_function:
        raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "previews_unavailable", "Link previews are not set up here.")
    if not body.url.startswith(("http://", "https://")):
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "Only http and https addresses can be previewed.")
    if not get_plans().take_link_preview(_user()):
        raise ApiError(
            HTTPStatus.TOO_MANY_REQUESTS, "preview_limit", "That's enough link previews for today. Try again tomorrow."
        )
    out = get_lambda().invoke(
        FunctionName=settings.assistant_function,
        InvocationType="RequestResponse",
        Payload=json.dumps({"task": "link_preview", "url": body.url}).encode(),
    )
    result = json.loads(out["Payload"].read() or b"{}")
    if out.get("FunctionError") or not isinstance(result, dict):
        logger.error("Link preview failed", extra={"error": result})
        raise ApiError(HTTPStatus.BAD_GATEWAY, "preview_failed", "The preview could not be made just now.")
    if "error" in result:
        raise ApiError(HTTPStatus.UNPROCESSABLE_ENTITY, "page_unreadable", str(result["error"])[:200])
    return _json(HTTPStatus.OK, {"preview": result["preview"]})


def _limit_message(user: str, err: AiLimitReached) -> str:
    """What to say when the AI allowance is used up, with the way forward for the person's plan."""
    plan = get_plans().subscription(user)["plan"]
    if err.period == "day":
        return f"You have used today's {err.limit} AI questions. You can ask more tomorrow."
    upgrade = (
        f" Pro includes {PLANS['pro'].ai_per_month} a month; see Plan & usage in your account menu."
        if plan.id == "free"
        else ""
    )
    return (
        f"You have used this month's {err.limit} AI questions on the {plan.name} plan.{upgrade} They renew on the 1st."
    )


@app.get("/founding")
@tracer.capture_method
def founding_spots() -> dict[str, Any]:
    """The founding offer for the homepage: spots in all and left. Public: it holds no one's data."""
    return {"founding": get_plans().founding()}


@app.get("/me/plan")
@tracer.capture_method
def get_plan() -> dict[str, Any]:
    """The person's plan, trial, AI allowance and use, and the plans on offer."""
    user = _user()
    overview = get_plans().overview(user, safety_daily_cap=get_settings().ai_daily_questions)
    founding = get_plans().founding()
    billing = get_billing().summary(user) if get_billing() else None
    return {"plan": {**overview, "billing": billing, "foundingLeft": founding["left"]}}


# ---- Payments (Stripe) ------------------------------------------------------------------------


class CheckoutRequest(BaseModel):
    plan: Literal["pro", "founding"]
    interval: Literal["month", "year"] = "month"


def _billing_or_503() -> Billing:
    billing = get_billing()
    if not billing:
        raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "billing_unavailable", "Payments are not set up here yet.")
    return billing


@app.post("/billing/checkout")
@tracer.capture_method
def start_checkout() -> dict[str, Any]:
    """Stripe's checkout page for a plan; the browser goes there, and the webhook applies the result."""
    body = _body(CheckoutRequest)
    who = principal_from_event(app.current_event.raw_event)
    try:
        url = _billing_or_503().checkout(who.user_id, who.email, body.plan, body.interval)
    except BillingError as err:
        raise ApiError(HTTPStatus.CONFLICT, err.code, str(err)) from err
    return {"url": url}


@app.post("/billing/portal")
@tracer.capture_method
def open_portal() -> dict[str, Any]:
    """Stripe's page for changing the card, switching plan or cancelling."""
    try:
        return {"url": _billing_or_503().portal(_user())}
    except BillingError as err:
        raise ApiError(HTTPStatus.CONFLICT, err.code, str(err)) from err


@app.post("/billing/webhook")
@tracer.capture_method
def stripe_webhook() -> Response:
    """Events from Stripe. Public, so every call must carry Stripe's valid signature."""
    billing = _billing_or_503()
    secret = get_webhook_secret()
    if not secret:
        raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "billing_unavailable", "Payments are not set up here yet.")
    payload = app.current_event.decoded_body or ""
    signature = app.current_event.headers.get("stripe-signature")
    try:
        event = billing.client.construct_event(payload, signature, secret)
    except Exception as err:  # a bad signature, or not Stripe's JSON at all
        logger.warning("Stripe webhook refused", extra={"reason": type(err).__name__})
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_signature", "Not a valid Stripe event.") from err
    done = billing.handle_event(event)
    logger.info("Stripe event", extra={"type": event["type"], "id": event["id"], "done": done})
    return _json(HTTPStatus.OK, {"received": True})


@app.get("/assistant/questions/<question_id>")
@tracer.capture_method
def get_question(question_id: str) -> dict[str, Any]:
    return {"question": get_questions().get(_user(), question_id)}


@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_HTTP)
@tracer.capture_lambda_handler
def handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    _record_active(event)
    return app.resolve(event, context)
