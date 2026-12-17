"""Offline tests of the Pulumi program, using Pulumi's mock runtime (no AWS calls, no credentials).

Each test builds the whole stack against mocks, then checks the resources it asked for.
"""

import json
import os

os.environ["IDEABOARD_INFRA_TEST"] = "1"

import pulumi  # noqa: E402
import pytest  # noqa: E402

from ideaboard_infra.guard import WrongAccountError, assert_account  # noqa: E402
from ideaboard_infra.settings import Settings  # noqa: E402
from ideaboard_infra.stack import build  # noqa: E402

DEV = "476474658599"


class Recorder(pulumi.runtime.Mocks):
    def __init__(self) -> None:
        self.resources: list[pulumi.runtime.MockResourceArgs] = []

    def new_resource(self, args: pulumi.runtime.MockResourceArgs):
        self.resources.append(args)
        outputs = dict(args.inputs)
        rid = f"{args.name}-id"
        outputs.setdefault("arn", f"arn:aws:mock:us-west-2:{DEV}:{args.name}")
        if args.typ == "aws:apigatewayv2/api:Api":
            outputs["apiEndpoint"] = "https://abc123.execute-api.us-west-2.amazonaws.com"
            outputs["executionArn"] = f"arn:aws:execute-api:us-west-2:{DEV}:abc123"
        if args.typ == "aws:amplify/app:App":
            outputs["defaultDomain"] = "d1234.amplifyapp.com"
        if args.typ == "aws:kms/key:Key":
            outputs["keyId"] = "key-1"
        if args.typ == "aws:acm/certificate:Certificate":
            outputs["domainValidationOptions"] = [
                {
                    "resourceRecordName": "_x.auth.floatyard.net.",
                    "resourceRecordType": "CNAME",
                    "resourceRecordValue": "_y.acm.",
                }
            ]
        if args.typ == "aws:sesv2/emailIdentity:EmailIdentity":
            outputs["dkimSigningAttributes"] = {"tokens": ["tok0", "tok1", "tok2"]}
        if args.typ == "aws:cognito/userPoolDomain:UserPoolDomain":
            outputs["cloudfrontDistribution"] = "d111.cloudfront.net"
            outputs["cloudfrontDistributionZoneId"] = "Z2FDTNDATAQYW2"
        return [rid, outputs]

    def call(self, args: pulumi.runtime.MockCallArgs):
        if args.token == "aws:route53/getZone:getZone":
            return {"zoneId": "Z0ZONE", "name": args.args.get("name")}
        return {}


def synth(**overrides) -> list[pulumi.runtime.MockResourceArgs]:
    rec = Recorder()
    pulumi.runtime.set_mocks(rec, preview=False)
    settings = Settings(**{"stage": "dev", "account_id": DEV, "region": "us-west-2", **overrides})

    @pulumi.runtime.test
    def program():
        build(settings)

    program()
    return rec.resources


def of_type(resources, typ: str):
    return [r for r in resources if r.typ == typ]


def one(resources, typ: str):
    found = of_type(resources, typ)
    assert len(found) == 1, f"expected one {typ}, found {len(found)}"
    return found[0].inputs


# ---- Account guard -----------------------------------------------------------------


def test_dev_stage_accepts_only_the_dev_account():
    assert_account("dev", DEV)
    with pytest.raises(WrongAccountError, match="must deploy to account 476474658599"):
        assert_account("dev", "323594930047")


def test_stages_without_an_account_are_refused():
    with pytest.raises(WrongAccountError, match="No AWS account is assigned"):
        assert_account("staging", DEV)


def test_prod_and_dev_never_accept_each_others_account():
    assert_account("prod", "895130880733")
    with pytest.raises(WrongAccountError):
        assert_account("prod", DEV)
    with pytest.raises(WrongAccountError):
        assert_account("dev", "895130880733")


def test_dev_stack_config_pins_the_provider_to_the_dev_account():
    with open(os.path.join(os.path.dirname(__file__), "..", "Pulumi.dev.yaml")) as f:
        text = f.read()
    assert f'- "{DEV}"' in text
    assert "aws:allowedAccountIds" in text


# ---- Data ---------------------------------------------------------------------------


def test_table_is_encrypted_with_our_key_and_recoverable():
    table = one(synth(), "aws:dynamodb/table:Table")
    assert table["billingMode"] == "PAY_PER_REQUEST"
    assert table["serverSideEncryption"]["enabled"] is True
    assert table["serverSideEncryption"]["kmsKeyArn"].startswith("arn:")
    assert table["pointInTimeRecovery"]["enabled"] is True
    assert table["ttl"] == {"attributeName": "ttl", "enabled": True}
    assert sorted(i["name"] for i in table["globalSecondaryIndexes"]) == ["GSI1", "GSI2"]
    assert table["deletionProtectionEnabled"] is False  # dev; prod turns it on


def test_kms_key_rotates():
    assert one(synth(), "aws:kms/key:Key")["enableKeyRotation"] is True


# ---- Auth ---------------------------------------------------------------------------


def test_web_client_is_a_public_pkce_client_with_app_callbacks():
    client = one(synth(), "aws:cognito/userPoolClient:UserPoolClient")
    assert client["generateSecret"] is False
    assert client["allowedOauthFlows"] == ["code"]
    assert set(client["allowedOauthScopes"]) == {"openid", "email", "profile"}
    assert "http://localhost:5173/auth/callback" in client["callbackUrls"]
    assert "https://dev.d1234.amplifyapp.com/auth/callback" in client["callbackUrls"]
    assert client["preventUserExistenceErrors"] == "ENABLED"
    assert client["supportedIdentityProviders"] == ["COGNITO"]


def test_google_sign_in_is_added_only_when_configured():
    assert of_type(synth(), "aws:cognito/identityProvider:IdentityProvider") == []
    resources = synth(google_client_id="gid.apps.googleusercontent.com", google_client_secret="s3cret")
    google = one(resources, "aws:cognito/identityProvider:IdentityProvider")
    assert google["providerName"] == "Google"
    assert google["attributeMapping"]["picture"] == "picture"
    client = one(resources, "aws:cognito/userPoolClient:UserPoolClient")
    assert client["supportedIdentityProviders"] == ["COGNITO", "Google"]


def test_user_pool_signs_in_by_email_with_a_strong_password_policy():
    pool = one(synth(), "aws:cognito/userPool:UserPool")
    assert pool["usernameAttributes"] == ["email"]
    assert pool["passwordPolicy"]["minimumLength"] >= 12
    assert pool["mfaConfiguration"] == "OPTIONAL"


def test_platform_admins_group_exists():
    assert one(synth(), "aws:cognito/userGroup:UserGroup")["name"] == "platform-admins"


# ---- API ----------------------------------------------------------------------------


# Routes anyone may call: they hold no one's data (a health check, and the founding spots left for the homepage).
# Stripe's webhook is public too: it is checked against Stripe's signature, not a sign-in.
PUBLIC_ROUTES = {"GET /health", "GET /founding", "POST /billing/webhook"}


def test_only_health_and_the_founding_count_are_public_and_every_other_route_needs_a_jwt():
    routes = {r.inputs["routeKey"]: r.inputs for r in of_type(synth(), "aws:apigatewayv2/route:Route")}
    for key in PUBLIC_ROUTES:
        assert routes[key]["authorizationType"] == "NONE", key
    for key, route in routes.items():
        if key not in PUBLIC_ROUTES:
            assert route["authorizationType"] == "JWT", key
            assert route.get("authorizerId"), key
    assert {"GET /dashboard", "POST /ideas/{ideaId}/items", "PATCH /ideas/{ideaId}/items/{itemId}"} <= set(routes)


def test_jwt_authorizer_trusts_our_user_pool_and_client():
    auth = one(synth(), "aws:apigatewayv2/authorizer:Authorizer")
    assert auth["authorizerType"] == "JWT"
    assert auth["jwtConfiguration"]["issuer"].startswith("https://cognito-idp.us-west-2.amazonaws.com/")
    assert auth["jwtConfiguration"]["audiences"]


def test_cors_allows_only_the_app_and_local_dev():
    api = one(synth(), "aws:apigatewayv2/api:Api")
    assert api["corsConfiguration"]["allowOrigins"] == ["http://localhost:5173", "https://dev.d1234.amplifyapp.com"]


def lambdas(resources) -> dict[str, dict]:
    return {f.inputs["name"]: f.inputs for f in of_type(resources, "aws:lambda/function:Function")}


def policy_of(resources, fn: str) -> dict:
    import json

    found = [r for r in of_type(resources, "aws:iam/rolePolicy:RolePolicy") if r.name.endswith(f"-{fn}-policy")]
    assert len(found) == 1
    return json.loads(found[0].inputs["policy"])


def test_lambdas_run_on_arm64_with_tracing_encrypted_env_and_json_logs():
    fns = lambdas(synth())
    assert set(fns) == {"ideaboard-dev-api", "ideaboard-dev-assistant", "ideaboard-dev-admin"}
    for fn in fns.values():
        assert fn["architectures"] == ["arm64"]
        assert fn["runtime"] == "python3.12"
        assert fn["tracingConfig"] == {"mode": "Active"}
        assert fn["kmsKeyArn"].startswith("arn:")
        assert fn["loggingConfig"]["logFormat"] == "JSON"
        assert fn["environment"]["variables"]["STAGE"] == "dev"
        assert len(fn["layers"]) == 1


def test_assistant_uses_the_configured_claude_model_and_outlasts_api_gateway():
    fns = lambdas(synth(ai_model="anthropic.claude-sonnet-5-5"))
    assistant, api = fns["ideaboard-dev-assistant"], fns["ideaboard-dev-api"]
    assert assistant["environment"]["variables"]["AI_MODEL"] == "anthropic.claude-sonnet-5-5"
    assert assistant["timeout"] > 30 >= api["timeout"]
    assert api["environment"]["variables"]["ASSISTANT_FUNCTION"] == "ideaboard-dev-assistant"
    assert lambdas(synth())["ideaboard-dev-assistant"]["environment"]["variables"]["AI_MODEL"] == "us.amazon.ergo-1.0"


def test_provider_switch_picks_matching_models_and_the_key_secret():
    fns = lambdas(synth(ai_provider="anthropic"))
    env = fns["ideaboard-dev-assistant"]["environment"]["variables"]
    assert env["AI_PROVIDER"] == "anthropic"
    assert (env["AI_MODEL"], env["AI_FALLBACK_MODEL"]) == ("claude-haiku-5-5", "claude-sonnet-5-5")
    assert env["AI_API_KEY_SECRET"].startswith("arn:")
    default_env = lambdas(synth())["ideaboard-dev-assistant"]["environment"]["variables"]
    assert (default_env["AI_PROVIDER"], default_env["AI_MODEL"]) == ("bedrock-converse", "us.amazon.ergo-1.0")
    bedrock_env = lambdas(synth(ai_provider="bedrock"))["ideaboard-dev-assistant"]["environment"]["variables"]
    assert (bedrock_env["AI_MODEL"], bedrock_env["AI_FALLBACK_MODEL"]) == (
        "anthropic.claude-haiku-5-5",
        "anthropic.claude-sonnet-5-5",
    )
    with pytest.raises(ValueError, match="aiProvider"):
        synth(ai_provider="openai")


def test_secrets_are_encrypted_with_our_key_and_start_empty():
    resources = synth()
    secrets = {r.inputs["name"]: r.inputs for r in of_type(resources, "aws:secretsmanager/secret:Secret")}
    assert set(secrets) == {
        "ideaboard-dev/anthropic-api-key",
        "ideaboard-dev/stripe-secret-key",
        "ideaboard-dev/stripe-webhook-secret",
    }
    assert all(s["kmsKeyId"].startswith("arn:") for s in secrets.values())
    # The value is put in by hand, never through Pulumi.
    assert not of_type(resources, "aws:secretsmanager/secretVersion:SecretVersion")


def test_only_the_assistant_can_call_bedrock_and_only_the_api_can_start_it():
    resources = synth()
    assistant = [a for st in policy_of(resources, "assistant")["Statement"] for a in st["Action"]]
    api = [a for st in policy_of(resources, "api")["Statement"] for a in st["Action"]]
    assert "bedrock-mantle:CreateInference" in assistant and "lambda:InvokeFunction" not in assistant
    assert "lambda:InvokeFunction" in api and not any(a.startswith("bedrock") for a in api)
    # The API reads only Stripe's secrets (payments), never the AI provider's key.
    api_secrets = [
        st for st in policy_of(resources, "api")["Statement"] if "secretsmanager:GetSecretValue" in st["Action"]
    ]
    assert len(api_secrets) == 1 and len(api_secrets[0]["Resource"]) == 2
    assert "secretsmanager:GetSecretValue" in assistant
    bedrock = next(
        st for st in policy_of(resources, "assistant")["Statement"] if "bedrock-mantle:CreateInference" in st["Action"]
    )
    assert bedrock["Resource"] == f"arn:aws:bedrock-mantle:us-west-2:{DEV}:*"
    # Converse: only the configured model, through its US inference profile.
    converse = next(
        st for st in policy_of(resources, "assistant")["Statement"] if st["Action"] == ["bedrock:InvokeModel"]
    )
    assert converse["Resource"] == [
        "arn:aws:bedrock:*::foundation-model/amazon.ergo-1.0",
        f"arn:aws:bedrock:us-west-2:{DEV}:inference-profile/us.amazon.ergo-1.0",
    ]


def test_converse_permissions_follow_the_model_id():
    from ideaboard_infra.api import converse_resources

    assert converse_resources("us-west-2", DEV, {"amazon.nova-lite-v1:0"}) == [
        "arn:aws:bedrock:us-west-2::foundation-model/amazon.nova-lite-v1:0"
    ]
    assert converse_resources("us-west-2", DEV, {"global.amazon.ergo-1.0"}) == [
        "arn:aws:bedrock:*::foundation-model/amazon.ergo-1.0",
        "arn:aws:bedrock:::foundation-model/amazon.ergo-1.0",
        f"arn:aws:bedrock:us-west-2:{DEV}:inference-profile/global.amazon.ergo-1.0",
    ]


# Read-only actions that AWS cannot limit to a resource: only these may use "*".
NO_RESOURCE_LEVEL = {"cloudwatch:GetMetricData", "logs:GetQueryResults", "logs:StopQuery"}


def test_lambda_roles_have_no_wildcard_resources():
    import json

    for policy in (json.loads(r.inputs["policy"]) for r in of_type(synth(), "aws:iam/rolePolicy:RolePolicy")):
        for statement in policy["Statement"]:
            resources = statement["Resource"] if isinstance(statement["Resource"], list) else [statement["Resource"]]
            if "*" in resources:
                assert set(statement["Action"]) <= NO_RESOURCE_LEVEL


def test_only_the_admin_function_may_scan_the_table_and_manage_users():
    import json

    policies = [json.loads(r.inputs["policy"]) for r in of_type(synth(), "aws:iam/rolePolicy:RolePolicy")]
    scanners = [p for p in policies if any("dynamodb:Scan" in st["Action"] for st in p["Statement"])]
    managers = [p for p in policies if any("cognito-idp:AdminDisableUser" in st["Action"] for st in p["Statement"])]
    assert len(scanners) == len(managers) == 1
    assert scanners == managers


def test_admin_routes_need_sign_in_and_go_to_the_admin_function():
    resources = synth()
    routes = [r.inputs for r in of_type(resources, "aws:apigatewayv2/route:Route")]
    admin_routes = [r for r in routes if " /admin/" in r["routeKey"]]
    assert len(admin_routes) == 8
    assert all(r["authorizationType"] == "JWT" for r in admin_routes)
    assert len({r["target"] for r in admin_routes}) == 1
    assert {r["target"] for r in admin_routes}.isdisjoint(
        r["target"] for r in routes if " /admin/" not in r["routeKey"]
    )


def test_every_log_group_is_encrypted_with_retention():
    groups = of_type(synth(), "aws:cloudwatch/logGroup:LogGroup")
    assert len(groups) == 4  # api, assistant, admin, API Gateway access logs
    for g in groups:
        assert g.inputs["kmsKeyId"].startswith("arn:")
        assert g.inputs["retentionInDays"] == 30


def test_api_stage_is_throttled_and_logged():
    stage = one(synth(), "aws:apigatewayv2/stage:Stage")
    assert stage["defaultRouteSettings"]["throttlingRateLimit"] > 0
    assert "destinationArn" in stage["accessLogSettings"]


# ---- Hosting ------------------------------------------------------------------------


def test_spa_hosting_rewrites_routes_and_sends_security_headers():
    app = one(synth(), "aws:amplify/app:App")
    assert app["customRules"][0]["target"] == "/index.html"
    headers = app["customHeaders"]
    for expected in (
        "Strict-Transport-Security",
        "frame-ancestors 'none'",
        "script-src 'self'",
        "X-Content-Type-Options",
    ):
        assert expected in headers
    branch = one(synth(), "aws:amplify/branch:Branch")
    assert branch["enableAutoBuild"] is False


def test_csp_allows_tag_manager_only_when_a_container_is_set():
    import json

    def csp(**kw) -> str:
        headers = json.loads(one(synth(**kw), "aws:amplify/app:App")["customHeaders"])["customHeaders"][0]["headers"]
        return next(h["value"] for h in headers if h["key"] == "Content-Security-Policy")

    assert "googletagmanager" not in csp()
    with_gtm = csp(gtm_id="GTM-TEST")
    script_src = next(d for d in with_gtm.split("; ") if d.startswith("script-src"))
    assert "https://www.googletagmanager.com" in script_src
    assert "'unsafe-inline'" not in script_src
    assert "https://*.google-analytics.com" in next(d for d in with_gtm.split("; ") if d.startswith("connect-src"))


# ---- Product name ---------------------------------------------------------------------


def test_product_name_reaches_people_but_not_resource_names():
    resources = synth(app_name="Sparkpad")
    pool = one(resources, "aws:cognito/userPool:UserPool")
    assert pool["verificationMessageTemplate"]["emailSubject"] == "Your Sparkpad verification code"
    assert "Welcome to Sparkpad!" in pool["verificationMessageTemplate"]["emailMessage"]
    assert all(fn["environment"]["variables"]["APP_NAME"] == "Sparkpad" for fn in lambdas(resources).values())
    # Renaming must never recreate infrastructure: names keep the code name.
    assert pool["name"] == "ideaboard-dev-users"
    assert one(resources, "aws:dynamodb/table:Table")["name"] == "ideaboard-dev"


# ---- Prod and the site's own domain -----------------------------------------------------------

PROD = "895130880733"


def test_prod_never_lets_localhost_sign_in_or_call_the_api():
    resources = synth(stage="prod", account_id=PROD)
    client = one(resources, "aws:cognito/userPoolClient:UserPoolClient")
    assert not any("localhost" in str(u) for u in client["callbackUrls"] + client["logoutUrls"])
    cors = one(resources, "aws:apigatewayv2/api:Api")["corsConfiguration"]["allowOrigins"]
    assert not any("localhost" in str(o) for o in cors)
    dev_client = one(synth(), "aws:cognito/userPoolClient:UserPoolClient")
    assert "http://localhost:5173/auth/callback" in dev_client["callbackUrls"]  # dev keeps it for npm run dev


def test_the_domain_serves_the_site_and_www_goes_to_the_bare_domain():
    resources = synth(stage="prod", account_id=PROD, domain="floatyard.net")
    assoc = one(resources, "aws:amplify/domainAssociation:DomainAssociation")
    assert assoc["domainName"] == "floatyard.net"
    assert sorted(d["prefix"] for d in assoc["subDomains"]) == ["", "www"]
    rules = one(resources, "aws:amplify/app:App")["customRules"]
    assert rules[0] == {"source": "https://www.floatyard.net", "target": "https://floatyard.net", "status": "301"}
    client = one(resources, "aws:cognito/userPoolClient:UserPoolClient")
    assert "https://floatyard.net/auth/callback" in client["callbackUrls"]
    assert "https://floatyard.net" in one(resources, "aws:apigatewayv2/api:Api")["corsConfiguration"]["allowOrigins"]
    api = next(r.inputs for r in of_type(resources, "aws:lambda/function:Function") if r.name.endswith("-api-fn"))
    assert api["environment"]["variables"]["APP_URL"] == "https://floatyard.net"  # checkout returns here
    assert not of_type(synth(), "aws:amplify/domainAssociation:DomainAssociation")  # dev: Amplify address only


def test_prod_protects_its_data():
    resources = synth(stage="prod", account_id=PROD)
    assert one(resources, "aws:dynamodb/table:Table")["deletionProtectionEnabled"] is True
    assert one(resources, "aws:cognito/userPool:UserPool")["deletionProtection"] == "ACTIVE"


def test_sign_in_runs_at_the_sites_own_domain():
    resources = synth(stage="prod", account_id=PROD, domain="floatyard.net")
    cert = one(resources, "aws:acm/certificate:Certificate")
    assert cert["domainName"] == "auth.floatyard.net" and cert["validationMethod"] == "DNS"
    us_east_1 = next(r for r in resources if r.typ == "pulumi:providers:aws")
    assert us_east_1.inputs["region"] == "us-east-1" and PROD in str(us_east_1.inputs["allowedAccountIds"])
    domains = [r.inputs for r in of_type(resources, "aws:cognito/userPoolDomain:UserPoolDomain")]
    assert [d["domain"] for d in domains] == ["ideaboard-prod-880733", "auth.floatyard.net"]  # both keep working
    alias = next(r.inputs for r in of_type(resources, "aws:route53/record:Record") if r.inputs["type"] == "A")
    assert alias["name"] == "auth.floatyard.net" and alias["aliases"][0]["name"] == "d111.cloudfront.net"
    csp = json.loads(one(resources, "aws:amplify/app:App")["customHeaders"])
    assert "https://auth.floatyard.net" in str(csp)
    assert not of_type(synth(), "aws:acm/certificate:Certificate")  # dev: the amazoncognito.com address only


def test_new_account_notes_send_from_the_domain_to_one_verified_address():
    resources = synth(stage="prod", account_id=PROD, domain="floatyard.net", signup_notify_email="info@example.com")
    identities = sorted(r.inputs["emailIdentity"] for r in of_type(resources, "aws:sesv2/emailIdentity:EmailIdentity"))
    assert identities == ["floatyard.net", "info@example.com"]
    records = of_type(resources, "aws:route53/record:Record")
    dkim = sorted(
        (r.inputs["name"], r.inputs["records"][0]) for r in records if "_domainkey" in str(r.inputs.get("name"))
    )
    assert dkim == [(f"tok{n}._domainkey.floatyard.net", f"tok{n}.dkim.amazonses.com") for n in range(3)]
    api = next(r.inputs for r in of_type(resources, "aws:lambda/function:Function") if r.name.endswith("-api-fn"))
    env = api["environment"]["variables"]
    assert env["SIGNUP_NOTIFY_TO"] == "info@example.com"
    assert env["NOTIFY_FROM"] == "Floatyard <notifications@floatyard.net>"
    statements = policy_of(resources, "api")["Statement"]
    send = next(st for st in statements if st["Action"] == ["ses:SendEmail"])
    assert len(send["Resource"]) == 2  # only the app's two identities, never "*"
    assert any(st["Action"] == ["cognito-idp:AdminGetUser"] for st in statements)
    # Without the setting (as on dev): no SES at all, and the API cannot send email.
    plain = synth(stage="prod", account_id=PROD, domain="floatyard.net")
    assert not of_type(plain, "aws:sesv2/emailIdentity:EmailIdentity")
    assert not any("ses:SendEmail" in st["Action"] for st in policy_of(plain, "api")["Statement"])
