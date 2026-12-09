"""Ideaboard as an MCP server (Model Context Protocol), over JSON-RPC 2.0.

Transport: Streamable HTTP in its stateless form. Each POST carries one JSON-RPC
message and gets one JSON response (or 202 for a notification). The tools are exactly
the registered plugins' tools, so a plugin that adds a tool adds it to MCP too.

Auth: requests arrive through API Gateway's Cognito JWT authorizer; the caller's
identity comes from the verified token, and every tool acts with that person's rights.
"""

import json
from collections.abc import Callable
from typing import Any

from aws_lambda_powertools import Logger
from pydantic import ValidationError

from .auth import Principal
from .plugins import Registry, ToolContext
from .repository import NotFound, Repository, RepositoryUnavailable

SUPPORTED_VERSIONS = ("2025-06-18", "2025-03-26")
LATEST_VERSION = SUPPORTED_VERSIONS[0]

PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603

logger = Logger(service="mcp")


def _error(msg_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


def _result(msg_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _tool_error(text: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": text}], "isError": True}


class McpServer:
    def __init__(self, registry: Registry, repository: Callable[[], Repository], app_name: str, version: str) -> None:
        self.registry = registry
        self.repository = repository
        self.app_name = app_name
        self.version = version

    def handle(self, message: Any, principal: Principal) -> dict[str, Any] | None:
        """One JSON-RPC message in; a response out, or None for a notification."""
        if (
            not isinstance(message, dict)
            or message.get("jsonrpc") != "2.0"
            or not isinstance(message.get("method"), str)
        ):
            return _error(message.get("id") if isinstance(message, dict) else None, INVALID_REQUEST, "Invalid request.")
        if "id" not in message:
            return None  # notifications (e.g. notifications/initialized) need no answer
        msg_id, method, params = message["id"], message["method"], message.get("params") or {}
        try:
            if method == "initialize":
                return _result(msg_id, self._initialize(params))
            if method == "ping":
                return _result(msg_id, {})
            if method == "tools/list":
                return _result(msg_id, {"tools": self._tools()})
            if method == "tools/call":
                return self._call(msg_id, params, principal)
            return _error(msg_id, METHOD_NOT_FOUND, f"Unknown method: {method}")
        except RepositoryUnavailable:
            raise  # the transport answers 503
        except Exception:
            logger.exception("MCP request failed", extra={"method": method})
            return _error(msg_id, INTERNAL_ERROR, "Internal error.")

    def _initialize(self, params: dict[str, Any]) -> dict[str, Any]:
        asked = params.get("protocolVersion")
        return {
            "protocolVersion": asked if asked in SUPPORTED_VERSIONS else LATEST_VERSION,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": self.app_name, "version": self.version},
            "instructions": (
                f"Tools for reading a person's {self.app_name} ideas and suggesting additions to them. "
                "Suggestions are never applied directly: the person keeps or discards each one."
            ),
        }

    def _tools(self) -> list[dict[str, Any]]:
        return [
            {
                "name": t.name,
                "title": t.title,
                "description": t.description,
                "inputSchema": t.input_model.model_json_schema(),
                "annotations": {
                    "readOnlyHint": t.access == "read",
                    "destructiveHint": False,
                    "idempotentHint": t.access == "read",
                    "openWorldHint": False,
                },
            }
            for t in self.registry.tools
        ]

    def _call(self, msg_id: Any, params: dict[str, Any], principal: Principal) -> dict[str, Any]:
        tool = self.registry.tool(str(params.get("name")))
        if tool is None:
            return _error(msg_id, INVALID_PARAMS, f"Unknown tool: {params.get('name')}")
        try:
            args = tool.input_model.model_validate(params.get("arguments") or {})
        except ValidationError as err:
            return _result(msg_id, _tool_error(f"Invalid arguments: {err.errors(include_url=False)}"))
        ctx = ToolContext(principal=principal, repo=self.repository(), app_name=self.app_name)
        try:
            output = tool.handler(ctx, args)
        except NotFound as err:
            return _result(msg_id, _tool_error(str(err)))
        except ValidationError as err:
            return _result(msg_id, _tool_error(f"Invalid item: {err.errors(include_url=False)}"))
        return _result(
            msg_id,
            {"content": [{"type": "text", "text": json.dumps(output)}], "structuredContent": output, "isError": False},
        )
