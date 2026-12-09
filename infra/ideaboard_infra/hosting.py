"""Amplify Hosting for the single-page app (decision D1). Deployed from a zip by scripts/deploy_frontend.sh."""

import json

import pulumi
import pulumi_aws as aws

from .settings import Settings

# Every path without a file extension serves index.html, so client-side routes work on reload.
SPA_REWRITE = "</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>"


def security_headers(region: str) -> str:
    """Amplify customHeaders: HSTS, no framing, no sniffing, and a strict CSP.

    connect-src names this region's API Gateway and Cognito hosts rather than our exact URLs:
    the API and Cognito callbacks depend on the Amplify URL, so the exact URLs would make a cycle.
    """
    csp = "; ".join(
        [
            "default-src 'self'",
            "script-src 'self'",
            # MUI/emotion inject <style> tags at runtime.
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data:",
            f"connect-src 'self' https://*.execute-api.{region}.amazonaws.com "
            f"https://*.auth.{region}.amazoncognito.com https://cognito-idp.{region}.amazonaws.com",
            "frame-src https://docs.google.com",
            "frame-ancestors 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "object-src 'none'",
        ]
    )
    headers = {
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        "Content-Security-Policy": csp,
    }
    # JSON, not YAML: Amplify stores the headers as JSON, so YAML here would show as a change on every preview.
    return json.dumps(
        {"customHeaders": [{"pattern": "**", "headers": [{"key": k, "value": v} for k, v in headers.items()]}]},
        indent=2,
    )


def create_app(s: Settings) -> tuple[aws.amplify.App, aws.amplify.Branch, pulumi.Output[str]]:
    app = aws.amplify.App(
        f"{s.prefix}-web",
        name=f"{s.prefix}-web",
        description=f"{s.app_name} web app ({s.stage})",
        platform="WEB",
        custom_rules=[aws.amplify.AppCustomRuleArgs(source=SPA_REWRITE, target="/index.html", status="200")],
        custom_headers=security_headers(s.region),
    )
    branch = aws.amplify.Branch(
        f"{s.prefix}-web-branch",
        app_id=app.id,
        branch_name=s.stage,
        stage="PRODUCTION" if s.is_prod else "DEVELOPMENT",
        enable_auto_build=False,
    )
    url = pulumi.Output.concat("https://", branch.branch_name, ".", app.default_domain)
    return app, branch, url
