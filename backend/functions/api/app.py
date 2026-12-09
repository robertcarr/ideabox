"""The `api` Lambda: Ideaboard's HTTP API (behind API Gateway with a Cognito JWT authorizer).

M0 exposes only a health check and `/me`; ideas and desk items arrive in M1.
"""

from typing import Any

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools.utilities.typing import LambdaContext

from ideaboard_core import __version__
from ideaboard_core.auth import principal_from_event
from ideaboard_core.config import get_settings
from ideaboard_core.http import create_router

logger = Logger(service="api")
tracer = Tracer(service="api")
app = create_router(logger)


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


@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_HTTP)
@tracer.capture_lambda_handler
def handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    return app.resolve(event, context)
