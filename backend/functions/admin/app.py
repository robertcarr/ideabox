"""The `admin` Lambda: the admin area's API (M6), for members of the platform-admins Cognito group only.

It runs apart from the `api` Lambda so that only it holds the wide permissions the admin area needs
(scanning the table, managing users in Cognito, reading CloudWatch). API Gateway checks the token;
this checks the group on every route, so a signed-in person outside the group gets a 403.
"""

import os
from functools import lru_cache
from http import HTTPStatus
from typing import Any, Literal

from aws_lambda_powertools import Logger
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools.utilities.typing import LambdaContext
from pydantic import BaseModel, ValidationError

from ideaboard_core import __version__
from ideaboard_core.admin import AdminArea, Resources
from ideaboard_core.auth import Principal, principal_from_event
from ideaboard_core.config import get_settings
from ideaboard_core.http import ApiError, create_router

logger = Logger(service="admin")
app = create_router(logger)


@lru_cache(maxsize=1)
def get_area() -> AdminArea:
    settings = get_settings()
    return AdminArea(
        settings.table_name,
        pool_id=settings.user_pool_id,
        resources=Resources(
            functions=[f for f in os.environ.get("MONITORED_FUNCTIONS", "").split(",") if f],
            http_api_id=os.environ.get("HTTP_API_ID", ""),
            table_name=settings.table_name,
            access_log_group=os.environ.get("ACCESS_LOG_GROUP", ""),
        ),
    )


def _admin() -> Principal:
    who = principal_from_event(app.current_event.raw_event)
    if not who.is_platform_admin:
        logger.warning("Admin area refused", extra={"user": who.user_id})
        raise ApiError(HTTPStatus.FORBIDDEN, "forbidden", "This area is for administrators.")
    return who


def _int_param(name: str, default: int, low: int, high: int) -> int:
    raw = app.current_event.get_query_string_value(name, None)
    try:
        return max(low, min(high, int(raw))) if raw else default
    except ValueError:
        return default


def _refresh() -> bool:
    return app.current_event.get_query_string_value("refresh", "") in ("1", "true")


def _body(model: type[BaseModel]) -> Any:
    try:
        return model.model_validate(app.current_event.json_body or {})
    except (ValidationError, ValueError) as err:
        raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_request", "The request body is not valid.") from err


def _not_found(user_id: str) -> ApiError:
    return ApiError(HTTPStatus.NOT_FOUND, "not_found", f"No account {user_id}.")


# ---- Routes ---------------------------------------------------------------------------------------


@app.get("/admin/overview")
def overview() -> dict[str, Any]:
    _admin()
    return {"overview": get_area().overview(_int_param("days", 30, 7, 90), refresh=_refresh())}


@app.get("/admin/backend")
def backend() -> dict[str, Any]:
    _admin()
    settings = get_settings()
    data = get_area().backend(_int_param("hours", 24, 1, 24 * 30))
    data["config"] = {
        "stage": settings.stage,
        "version": __version__,
        "aiProvider": settings.ai_provider,
        "aiModel": settings.ai_model,
        "aiFallbackModel": settings.ai_fallback_model,
        "aiDailyQuestions": settings.ai_daily_questions,
        "region": os.environ.get("AWS_REGION", ""),
    }
    return {"backend": data}


@app.get("/admin/backend/routes")
def routes() -> dict[str, Any]:
    _admin()
    return {"routes": get_area().routes(_int_param("hours", 24, 1, 24 * 30))}


@app.get("/admin/users")
def users() -> dict[str, Any]:
    _admin()
    return {"users": get_area().users(refresh=_refresh())}


@app.get("/admin/feedback")
def feedback() -> dict[str, Any]:
    _admin()
    from datetime import UTC, datetime, timedelta

    days = _int_param("days", 90, 1, 365)
    return {"feedback": get_area().feedback_since(datetime.now(UTC) - timedelta(days=days))}


class AccessChange(BaseModel):
    enabled: bool


@app.put("/admin/users/<user_id>/access")
def set_access(user_id: str) -> dict[str, Any]:
    who = _admin()
    body = _body(AccessChange)
    if user_id == who.user_id and not body.enabled:
        raise ApiError(HTTPStatus.CONFLICT, "own_account", "You cannot turn off your own sign-in.")
    try:
        get_area().directory.set_enabled(user_id, body.enabled)
    except LookupError as err:
        raise _not_found(user_id) from err
    logger.info("Sign-in access changed", extra={"user": user_id, "enabled": body.enabled, "by": who.user_id})
    return {"user": {"id": user_id, "enabled": body.enabled}}


class AdminChange(BaseModel):
    admin: bool


@app.put("/admin/users/<user_id>/admin")
def set_admin(user_id: str) -> dict[str, Any]:
    who = _admin()
    body = _body(AdminChange)
    if user_id == who.user_id and not body.admin:
        raise ApiError(HTTPStatus.CONFLICT, "own_account", "Ask another administrator to remove you.")
    try:
        get_area().directory.set_admin(user_id, body.admin)
    except LookupError as err:
        raise _not_found(user_id) from err
    logger.info("Admin group changed", extra={"user": user_id, "admin": body.admin, "by": who.user_id})
    return {"user": {"id": user_id, "admin": body.admin}}


class PlanChange(BaseModel):
    # None: back to the automatic rule (the 7-day trial, then Free).
    plan: Literal["free", "pro"] | None


@app.put("/admin/users/<user_id>/plan")
def set_plan(user_id: str) -> dict[str, Any]:
    who = _admin()
    body = _body(PlanChange)
    try:
        state = get_area().set_plan(user_id, body.plan, who.user_id)
    except PermissionError as err:
        raise ApiError(HTTPStatus.CONFLICT, "pays_with_stripe", str(err)) from err
    logger.info("Plan changed by admin", extra={"user": user_id, "plan": body.plan, "by": who.user_id})
    return {"user": {"id": user_id, **state}}


@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_HTTP)
def handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    return app.resolve(event, context)
