"""Emails to the team about what happens in the app (Amazon SES): for now, a note for every new account.

A person's account is set up on their first visit after signing up (onboarding.py, whether they
used email or Google), so that is when the note is sent, exactly once per person. Sending is
best-effort: a failure is logged and never stops the person's sign-in.

The API is called with Cognito's access token, which does not carry the person's name or email, so
they are read from the user pool by username.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import boto3


def person_from_pool(pool_id: str, username: str, cognito: Any | None = None) -> dict[str, str]:
    """The person's email, name and how they signed up, from the user pool."""
    client = cognito or boto3.client("cognito-idp")
    user = client.admin_get_user(UserPoolId=pool_id, Username=username)
    attrs = {a["Name"]: a["Value"] for a in user.get("UserAttributes", [])}
    provider = (
        "Google"
        if username.lower().startswith("google_") or "identities" in attrs and "Google" in attrs["identities"]
        else "email"
    )
    return {"email": attrs.get("email", ""), "name": attrs.get("name", ""), "signedUpWith": provider}


def signup_message(app_name: str, stage: str, person: dict[str, str], when: datetime | None = None) -> tuple[str, str]:
    """(subject, plain text) of the note about a new account."""
    when = when or datetime.now(UTC)
    who = person.get("name") or person.get("email") or "Someone"
    subject = f"New {app_name} sign-up: {who}" + ("" if stage == "prod" else f" ({stage})")
    lines = [
        f"A new account was just set up on {app_name}{'' if stage == 'prod' else f' ({stage})'}.",
        "",
        f"Name:      {person.get('name') or '(not given)'}",
        f"Email:     {person.get('email') or '(not given)'}",
        f"Signed up: with {person.get('signedUpWith', 'email')}, {when:%Y-%m-%d %H:%M} UTC",
        "",
        "They start with the demo desk and the free Pro trial.",
    ]
    return subject, "\n".join(lines)


def send_email(sender: str, to: str, subject: str, text: str, ses: Any | None = None) -> None:
    client = ses or boto3.client("sesv2")
    client.send_email(
        FromEmailAddress=sender,
        Destination={"ToAddresses": [to]},
        Content={
            "Simple": {
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {"Text": {"Data": text, "Charset": "UTF-8"}},
            }
        },
    )
