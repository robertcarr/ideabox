"""Amplify Hosting for the single-page app (decision D1). Deployed from a zip by scripts/deploy_frontend.sh."""

import json

import pulumi
import pulumi_aws as aws

from .settings import Settings

# Every path without a file extension serves index.html, so client-side routes work on reload.
SPA_REWRITE = "</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>"


# Google Tag Manager and what its Google tags (GA4, Google Ads) load and send data to.
# GTM's "Custom HTML" tags would need inline scripts, which the CSP does not allow: use Google's own tag types.
GTM_SCRIPT_HOSTS = (
    "https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net"
)
GTM_CONNECT_HOSTS = (
    "https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com "
    "https://www.google.com https://googleads.g.doubleclick.net https://*.doubleclick.net"
)


def security_headers(region: str, domain: str | None = None, tag_manager: bool = False) -> str:
    """Amplify customHeaders: HSTS, no framing, no sniffing, and a strict CSP.

    With `tag_manager`, the CSP also allows Google Tag Manager and the Google tags it loads.

    connect-src names this region's API Gateway and Cognito hosts rather than our exact URLs:
    the API and Cognito callbacks depend on the Amplify URL, so the exact URLs would make a cycle.
    """
    csp = "; ".join(
        [
            "default-src 'self'",
            "script-src 'self'" + (f" {GTM_SCRIPT_HOSTS}" if tag_manager else ""),
            # MUI/emotion inject <style> tags at runtime.
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data:",
            f"connect-src 'self' https://*.execute-api.{region}.amazonaws.com "
            f"https://*.auth.{region}.amazoncognito.com https://cognito-idp.{region}.amazonaws.com"
            # Sign-in at the site's own domain (auth.py, _custom_sign_in_domain).
            + (f" https://auth.{domain}" if domain else "")
            + (f" {GTM_CONNECT_HOSTS}" if tag_manager else ""),
            # Google Sheets embeds; Tag Manager's preview mode and Google Ads use frames on their own hosts.
            "frame-src https://docs.google.com"
            + (" https://www.googletagmanager.com https://td.doubleclick.net" if tag_manager else ""),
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


def create_app(
    s: Settings,
) -> tuple[aws.amplify.App, aws.amplify.Branch, pulumi.Input[str], list[pulumi.Input[str]]]:
    """The app, its branch, the address people use, and every address it is served at.

    With a domain, the site is served at https://<domain> and https://www.<domain> (www redirects to
    the bare domain). Amplify makes the certificate and, since the Route 53 zone is in this account,
    the DNS records. The Amplify address keeps working too.
    """
    rules = [aws.amplify.AppCustomRuleArgs(source=SPA_REWRITE, target="/index.html", status="200")]
    if s.domain:
        # Checked first: one address for the site, so sign-in and links are always the same.
        rules.insert(
            0,
            aws.amplify.AppCustomRuleArgs(source=f"https://www.{s.domain}", target=f"https://{s.domain}", status="301"),
        )
    app = aws.amplify.App(
        f"{s.prefix}-web",
        name=f"{s.prefix}-web",
        description=f"{s.app_name} web app ({s.stage})",
        platform="WEB",
        custom_rules=rules,
        custom_headers=security_headers(s.region, s.domain, tag_manager=bool(s.gtm_id)),
    )
    branch = aws.amplify.Branch(
        f"{s.prefix}-web-branch",
        app_id=app.id,
        branch_name=s.stage,
        stage="PRODUCTION" if s.is_prod else "DEVELOPMENT",
        enable_auto_build=False,
    )
    amplify_url = pulumi.Output.concat("https://", branch.branch_name, ".", app.default_domain)
    if not s.domain:
        return app, branch, amplify_url, [amplify_url]
    aws.amplify.DomainAssociation(
        f"{s.prefix}-web-domain",
        app_id=app.id,
        domain_name=s.domain,
        sub_domains=[
            aws.amplify.DomainAssociationSubDomainArgs(branch_name=branch.branch_name, prefix=""),
            aws.amplify.DomainAssociationSubDomainArgs(branch_name=branch.branch_name, prefix="www"),
        ],
        # The certificate can take a while to issue; the deploy does not wait for it.
        wait_for_verification=False,
    )
    site = f"https://{s.domain}"
    return app, branch, site, [site, amplify_url]
