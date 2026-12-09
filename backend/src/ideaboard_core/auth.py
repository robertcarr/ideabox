"""Who is calling: the signed-in person, from the Cognito JWT that API Gateway has already verified.

API Gateway's JWT authorizer checks the token's signature, issuer, audience and expiry
before the Lambda runs, so this module only reads the verified claims. It never
trusts anything the client sends in headers or the body about identity.
"""

from dataclasses import dataclass, field
from typing import Any

PLATFORM_ADMIN_GROUP = "platform-admins"


class NotAuthenticated(Exception):
    """The request reached a route that needs a signed-in person, without verified claims."""


@dataclass(frozen=True)
class Principal:
    user_id: str
    email: str | None = None
    name: str | None = None
    picture: str | None = None
    groups: frozenset[str] = field(default_factory=frozenset)

    @property
    def is_platform_admin(self) -> bool:
        return PLATFORM_ADMIN_GROUP in self.groups


def _parse_groups(raw: Any) -> frozenset[str]:
    # HTTP API passes list claims as a string like "[a b]"; tolerate lists too.
    if isinstance(raw, list):
        return frozenset(str(g) for g in raw)
    if isinstance(raw, str):
        return frozenset(g for g in raw.strip("[]").replace(",", " ").split() if g)
    return frozenset()


def principal_from_event(event: dict[str, Any]) -> Principal:
    """The caller's identity from an API Gateway HTTP API (payload v2) event."""
    claims = ((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt", {}).get("claims")
    if not claims or not claims.get("sub"):
        raise NotAuthenticated("No verified identity on this request.")
    return Principal(
        user_id=str(claims["sub"]),
        email=claims.get("email"),
        name=claims.get("name") or claims.get("given_name"),
        picture=claims.get("picture"),
        groups=_parse_groups(claims.get("cognito:groups")),
    )
