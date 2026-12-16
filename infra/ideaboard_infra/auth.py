"""Cognito: email + password sign-in, and Google when its client id and secret are configured."""

import json
from dataclasses import dataclass

import pulumi
import pulumi_aws as aws
from pulumi_aws import cognito

from . import login_branding
from .settings import Settings

PLATFORM_ADMIN_GROUP = "platform-admins"


@dataclass
class Auth:
    pool: aws.cognito.UserPool
    client: aws.cognito.UserPoolClient
    domain: pulumi.Output[str]
    issuer: pulumi.Output[str]


def create_auth(s: Settings, app_urls: list[pulumi.Input[str]]) -> Auth:
    pool = aws.cognito.UserPool(
        f"{s.prefix}-users",
        name=f"{s.prefix}-users",
        username_attributes=["email"],
        auto_verified_attributes=["email"],
        username_configuration=aws.cognito.UserPoolUsernameConfigurationArgs(case_sensitive=False),
        password_policy=aws.cognito.UserPoolPasswordPolicyArgs(
            minimum_length=12,
            require_lowercase=True,
            require_uppercase=True,
            require_numbers=True,
            require_symbols=False,
            temporary_password_validity_days=3,
        ),
        mfa_configuration="OPTIONAL",
        software_token_mfa_configuration=aws.cognito.UserPoolSoftwareTokenMfaConfigurationArgs(enabled=True),
        account_recovery_setting=aws.cognito.UserPoolAccountRecoverySettingArgs(
            recovery_mechanisms=[
                cognito.UserPoolAccountRecoverySettingRecoveryMechanismArgs(name="verified_email", priority=1)
            ]
        ),
        admin_create_user_config=aws.cognito.UserPoolAdminCreateUserConfigArgs(allow_admin_create_user_only=False),
        schemas=[
            aws.cognito.UserPoolSchemaArgs(
                name=n,
                attribute_data_type="String",
                mutable=True,
                required=False,
                string_attribute_constraints=cognito.UserPoolSchemaStringAttributeConstraintsArgs(
                    min_length="0", max_length="2048"
                ),
            )
            for n in ("name", "picture")
        ],
        verification_message_template=aws.cognito.UserPoolVerificationMessageTemplateArgs(
            default_email_option="CONFIRM_WITH_CODE",
            email_subject=f"Your {s.app_name} verification code",
            email_message=f"Welcome to {s.app_name}! Your verification code is {{####}}.",
        ),
        deletion_protection="ACTIVE" if s.is_prod else "INACTIVE",
    )

    aws.cognito.UserGroup(
        f"{s.prefix}-platform-admins",
        name=PLATFORM_ADMIN_GROUP,
        user_pool_id=pool.id,
        description="Ideaboard staff: access to /admin",
    )

    providers = ["COGNITO"]
    depends: list[pulumi.Resource] = []
    if s.google_enabled:
        google = aws.cognito.IdentityProvider(
            f"{s.prefix}-google",
            user_pool_id=pool.id,
            provider_name="Google",
            provider_type="Google",
            provider_details={
                "client_id": s.google_client_id,
                "client_secret": s.google_client_secret,
                "authorize_scopes": "openid email profile",
            },
            attribute_mapping={"email": "email", "name": "name", "picture": "picture", "username": "sub"},
        )
        providers.append("Google")
        depends.append(google)

    client = aws.cognito.UserPoolClient(
        f"{s.prefix}-web-client",
        name=f"{s.prefix}-web",
        user_pool_id=pool.id,
        # A browser app cannot keep a secret: authorization code flow with PKCE.
        generate_secret=False,
        allowed_oauth_flows_user_pool_client=True,
        allowed_oauth_flows=["code"],
        allowed_oauth_scopes=["openid", "email", "profile"],
        supported_identity_providers=providers,
        callback_urls=[pulumi.Output.concat(u, "/auth/callback") for u in app_urls],
        logout_urls=[pulumi.Output.concat(u, "/") for u in app_urls],
        explicit_auth_flows=["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
        prevent_user_existence_errors="ENABLED",
        enable_token_revocation=True,
        access_token_validity=60,
        id_token_validity=60,
        refresh_token_validity=30,
        token_validity_units=aws.cognito.UserPoolClientTokenValidityUnitsArgs(
            access_token="minutes", id_token="minutes", refresh_token="days"
        ),
        read_attributes=["email", "email_verified", "name", "picture"],
        write_attributes=["email", "name", "picture"],
        opts=pulumi.ResourceOptions(depends_on=depends),
    )

    # Hosted UI domain; prefixes are global per region, so include part of the account id.
    domain = aws.cognito.UserPoolDomain(
        f"{s.prefix}-auth-domain",
        domain=f"{s.prefix}-{s.account_id[-6:]}",
        user_pool_id=pool.id,
        # 2 = managed login, the sign-in pages that can be branded (see login_branding.py).
        managed_login_version=2,
    )
    aws.cognito.ManagedLoginBranding(
        f"{s.prefix}-login-branding",
        user_pool_id=pool.id,
        client_id=client.id,
        settings=json.dumps(login_branding.settings()),
        assets=login_branding.assets(s.app_name),
        # A client has one style: replace it by deleting the old one first.
        opts=pulumi.ResourceOptions(delete_before_replace=True),
    )
    hosted: pulumi.Input[str] = pulumi.Output.concat(domain.domain, ".auth.", s.region, ".amazoncognito.com")
    if s.domain:
        hosted = _custom_sign_in_domain(s, pool)
    issuer = pulumi.Output.concat("https://cognito-idp.", s.region, ".amazonaws.com/", pool.id)
    return Auth(pool=pool, client=client, domain=hosted, issuer=issuer)


def _custom_sign_in_domain(s: Settings, pool: aws.cognito.UserPool) -> str:
    """Sign-in at auth.<domain> (e.g. auth.floatyard.net) instead of an amazoncognito.com address.

    Cognito serves custom domains through CloudFront, so the certificate must be in us-east-1. It is
    validated through the domain's Route 53 zone (in this account), and an alias record points the
    name at Cognito. The amazoncognito.com address keeps working alongside it. Google's redirect URI
    is then https://auth.<domain>/oauth2/idpresponse.
    """
    host = f"auth.{s.domain}"
    zone = aws.route53.get_zone_output(name=s.domain)
    us_east_1 = aws.Provider(
        f"{s.prefix}-us-east-1",
        region="us-east-1",
        allowed_account_ids=[s.account_id],
        default_tags=aws.ProviderDefaultTagsArgs(
            tags={"Project": "ideaboard", "Stage": s.stage, "ManagedBy": "pulumi"}
        ),
    )
    cert = aws.acm.Certificate(
        f"{s.prefix}-auth-cert",
        domain_name=host,
        validation_method="DNS",
        opts=pulumi.ResourceOptions(provider=us_east_1),
    )
    check = cert.domain_validation_options[0]
    proof = aws.route53.Record(
        f"{s.prefix}-auth-cert-validation",
        zone_id=zone.zone_id,
        name=check.resource_record_name,
        type=check.resource_record_type,
        records=[check.resource_record_value],
        ttl=300,
        allow_overwrite=True,
    )
    valid = aws.acm.CertificateValidation(
        f"{s.prefix}-auth-cert-valid",
        certificate_arn=cert.arn,
        validation_record_fqdns=[proof.fqdn],
        opts=pulumi.ResourceOptions(provider=us_east_1),
    )
    custom = aws.cognito.UserPoolDomain(
        f"{s.prefix}-auth-custom-domain",
        domain=host,
        certificate_arn=valid.certificate_arn,
        user_pool_id=pool.id,
        managed_login_version=2,
    )
    aws.route53.Record(
        f"{s.prefix}-auth-alias",
        zone_id=zone.zone_id,
        name=host,
        type="A",
        aliases=[
            aws.route53.RecordAliasArgs(
                name=custom.cloudfront_distribution,
                zone_id=custom.cloudfront_distribution_zone_id,
                evaluate_target_health=False,
            )
        ],
    )
    return host
