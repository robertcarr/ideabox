"""Amazon SES for team emails (backend/src/ideaboard_core/notifications.py): new-account notes.

Only with a site domain and a notification address (ideaboard:signupNotifyEmail):
- the domain is a verified sender, signed with DKIM (Easy DKIM; its three CNAME records go in the
  domain's Route 53 zone, in this account), sending as notifications@<domain>;
- the notification address is a verified recipient too: while SES is in its sandbox it only sends to
  verified addresses. AWS emails that address a link, which must be clicked once.
"""

from dataclasses import dataclass

import pulumi
import pulumi_aws as aws

from .settings import Settings


@dataclass
class Email:
    sender: str
    notify_to: str
    identity_arns: list[pulumi.Output[str]]


def create_email(s: Settings) -> Email | None:
    if not (s.domain and s.signup_notify_email):
        return None
    zone = aws.route53.get_zone_output(name=s.domain)
    domain = aws.sesv2.EmailIdentity(f"{s.prefix}-email-domain", email_identity=s.domain)
    tokens = domain.dkim_signing_attributes.apply(lambda a: a.tokens)
    for n in range(3):  # Easy DKIM always gives three tokens; fewer would fail the deploy, not publish bad records
        aws.route53.Record(
            f"{s.prefix}-email-dkim-{n}",
            zone_id=zone.zone_id,
            name=tokens.apply(lambda t, n=n: f"{t[n]}._domainkey.{s.domain}"),
            type="CNAME",
            ttl=1800,
            records=[tokens.apply(lambda t, n=n: f"{t[n]}.dkim.amazonses.com")],
        )
    recipient = aws.sesv2.EmailIdentity(f"{s.prefix}-email-notify-to", email_identity=s.signup_notify_email)
    return Email(
        sender=f"{s.app_name} <notifications@{s.domain}>",
        notify_to=s.signup_notify_email,
        identity_arns=[domain.arn, recipient.arn],
    )
