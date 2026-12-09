"""Code shared by every Ideaboard Lambda function, shipped as the `ideaboard_core` Lambda layer.

Keep this package free of anything specific to one function: configuration, auth,
errors, and HTTP helpers live here so the API, WebSocket, AI and MCP functions all
behave the same way (see docs/MVP_PLAN.md, section 3).
"""

__version__ = "0.1.0"
