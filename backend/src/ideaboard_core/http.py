"""The HTTP API router every API Lambda uses, with consistent errors, CORS and logging."""

from http import HTTPStatus

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, CORSConfig, Response, content_types
from aws_lambda_powertools.event_handler.exceptions import ServiceError

from .auth import NotAuthenticated
from .config import get_settings


class ApiError(ServiceError):
    """An error that is safe to show to the caller, with an HTTP status and a stable code."""

    def __init__(self, status: HTTPStatus, code: str, message: str):
        super().__init__(status.value, message)
        self.code = code


def _error(status: HTTPStatus, code: str, message: str) -> Response:
    return Response(
        status_code=status.value,
        content_type=content_types.APPLICATION_JSON,
        body={"error": {"code": code, "message": message}},
    )


def create_router(logger: Logger) -> APIGatewayHttpResolver:
    settings = get_settings()
    origins = list(settings.allowed_origins)
    cors = CORSConfig(allow_origin=origins[0], extra_origins=origins[1:], max_age=600) if origins else None
    app = APIGatewayHttpResolver(cors=cors)

    @app.exception_handler(NotAuthenticated)
    def _not_authenticated(_: NotAuthenticated) -> Response:
        return _error(HTTPStatus.UNAUTHORIZED, "not_authenticated", "Sign in to continue.")

    @app.exception_handler(ApiError)
    def _api_error(err: ApiError) -> Response:
        return _error(HTTPStatus(err.status_code), err.code, err.msg)

    @app.exception_handler(Exception)
    def _unexpected(err: Exception) -> Response:
        # Details go to the logs, never to the caller.
        logger.exception("Unhandled error", extra={"error_type": type(err).__name__})
        return _error(HTTPStatus.INTERNAL_SERVER_ERROR, "internal_error", "Something went wrong. Please try again.")

    @app.not_found
    def _not_found(_: Exception) -> Response:
        return _error(HTTPStatus.NOT_FOUND, "not_found", "No such route.")

    return app
