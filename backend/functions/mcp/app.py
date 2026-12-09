"""The `mcp` Lambda: Ideaboard's MCP endpoint (POST /mcp), behind the Cognito JWT authorizer.

Not deployed yet (MCP is after the MVP, decision D8). To go live, return a DeskStore from
get_repository(). Until then, calls get a clear "not connected" error rather than empty data.
"""

import json
from typing import Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.utilities.typing import LambdaContext

from ideaboard_core import __version__
from ideaboard_core.auth import NotAuthenticated, principal_from_event
from ideaboard_core.config import get_settings
from ideaboard_core.mcp import INVALID_REQUEST, PARSE_ERROR, McpServer
from ideaboard_core.plugins import default_registry
from ideaboard_core.repository import Repository, RepositoryUnavailable

logger = Logger(service="mcp")
_registry = default_registry()


def get_repository() -> Repository:
    raise RepositoryUnavailable("Idea data is not connected to MCP yet.")


def _respond(status: int, body: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body) if body is not None else "",
    }


@logger.inject_lambda_context
def handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    method = (event.get("requestContext") or {}).get("http", {}).get("method", "")
    if method != "POST":
        return _respond(405, {"jsonrpc": "2.0", "id": None, "error": {"code": INVALID_REQUEST, "message": "Use POST."}})
    try:
        principal = principal_from_event(event)
    except NotAuthenticated:
        return _respond(401, {"jsonrpc": "2.0", "id": None, "error": {"code": INVALID_REQUEST, "message": "Sign in."}})
    try:
        message = json.loads(event.get("body") or "")
    except json.JSONDecodeError:
        return _respond(400, {"jsonrpc": "2.0", "id": None, "error": {"code": PARSE_ERROR, "message": "Parse error."}})

    server = McpServer(_registry, get_repository, get_settings().app_name, __version__)
    try:
        response = server.handle(message, principal)
    except RepositoryUnavailable as err:
        return _respond(
            503, {"jsonrpc": "2.0", "id": message.get("id"), "error": {"code": -32000, "message": str(err)}}
        )
    return _respond(202) if response is None else _respond(200, response)
