"""The HTTP API: the shared Lambda layer, the `api` function, and API Gateway with a Cognito JWT authorizer."""

import json
from dataclasses import dataclass

import pulumi
import pulumi_aws as aws

from .auth import Auth
from .email import Email
from .settings import BACKEND_BUILD, Settings

RUNTIME = "python3.12"
ARCH = "arm64"
LOG_RETENTION_DAYS = 30
# Answering can take a while (several model calls and lookups); API Gateway would cut it off at 30 s.
ASSISTANT_TIMEOUT = 120

# (route, needs sign-in)
ROUTES: list[tuple[str, bool]] = [
    ("GET /health", False),
    ("GET /founding", False),
    # Called by Stripe, not by people: every call is checked against Stripe's signature instead.
    ("POST /billing/webhook", False),
    ("POST /billing/checkout", True),
    ("POST /billing/portal", True),
    ("GET /me", True),
    ("GET /dashboard", True),
    ("GET /ideas", True),
    ("POST /ideas", True),
    ("PATCH /ideas/{ideaId}", True),
    ("DELETE /ideas/{ideaId}", True),
    ("GET /ideas/{ideaId}/items", True),
    ("POST /ideas/{ideaId}/items", True),
    ("PUT /ideas/{ideaId}/items/{itemId}", True),
    ("PATCH /ideas/{ideaId}/items/{itemId}", True),
    ("DELETE /ideas/{ideaId}/items/{itemId}", True),
    ("POST /ideas/{ideaId}/moves", True),
    ("POST /feedback", True),
    ("GET /me/ai-profile", True),
    ("PUT /me/ai-profile", True),
    ("GET /me/quick-questions", True),
    ("PUT /me/quick-questions", True),
    ("GET /me/tour", True),
    ("PUT /me/tour", True),
    ("GET /me/plan", True),
    ("POST /assistant/questions", True),
    ("GET /assistant/questions/{questionId}", True),
    ("POST /links/preview", True),
]

# The admin area (M6): served by the `admin` Lambda, which also checks the platform-admins group.
ADMIN_ROUTES: list[str] = [
    "GET /admin/overview",
    "GET /admin/backend",
    "GET /admin/backend/routes",
    "GET /admin/users",
    "GET /admin/feedback",
    "PUT /admin/users/{userId}/access",
    "PUT /admin/users/{userId}/admin",
    "PUT /admin/users/{userId}/plan",
]


@dataclass
class Api:
    url: pulumi.Output[str]
    function: aws.lambda_.Function
    layer: aws.lambda_.LayerVersion
    ai_api_key_secret: aws.secretsmanager.Secret
    stripe_secret_key: aws.secretsmanager.Secret
    stripe_webhook_secret: aws.secretsmanager.Secret


def _artifact(path: str) -> pulumi.FileArchive:
    full = BACKEND_BUILD / path
    if not full.exists() and not pulumi.runtime.is_dry_run() and not _testing():
        raise FileNotFoundError(f"{full} is missing. Run scripts/build_backend.sh first.")
    return pulumi.FileArchive(str(full))


def _testing() -> bool:
    import os

    return os.environ.get("IDEABOARD_INFRA_TEST") == "1"


def create_api(
    s: Settings,
    key: aws.kms.Key,
    table: aws.dynamodb.Table,
    auth: Auth,
    web_url: pulumi.Input[str],
    app_urls: list[pulumi.Input[str]],
    email: "Email | None" = None,
) -> Api:
    layer = aws.lambda_.LayerVersion(
        f"{s.prefix}-core-layer",
        layer_name=f"{s.prefix}-core",
        description="ideaboard_core and its dependencies",
        code=_artifact("layer"),
        compatible_runtimes=[RUNTIME],
        compatible_architectures=[ARCH],
    )

    table_access = {
        "Effect": "Allow",
        "Action": [
            "dynamodb:GetItem",
            "dynamodb:PutItem",
            "dynamodb:UpdateItem",
            "dynamodb:DeleteItem",
            "dynamodb:Query",
            "dynamodb:BatchGetItem",
            "dynamodb:BatchWriteItem",
            "dynamodb:ConditionCheckItem",
        ],
        "Resource": ["{table}", "{table}/index/*"],
    }
    common_env = {
        "STAGE": s.stage,
        "APP_NAME": s.app_name,
        "TABLE_NAME": table.name,
        "POWERTOOLS_LOG_LEVEL": "INFO",
    }

    # The key for Anthropic's API, when that is the provider. Created empty: the value is put in by
    # hand (docs/DEPLOY.md) so it never passes through code, config or Pulumi state.
    ai_api_key_secret = aws.secretsmanager.Secret(
        f"{s.prefix}-anthropic-api-key",
        name=f"{s.prefix}/anthropic-api-key",
        description="API key for Anthropic's API (used when ideaboard:aiProvider is 'anthropic')",
        kms_key_id=key.arn,
        recovery_window_in_days=7,
    )
    model, fallback_model = s.models

    # Stripe (payments): the secret API key and the webhook signing secret. Created empty and filled
    # in by hand and by scripts/stripe_setup.py, so neither passes through code, config or Pulumi state.
    stripe_secret_key = aws.secretsmanager.Secret(
        f"{s.prefix}-stripe-secret-key",
        name=f"{s.prefix}/stripe-secret-key",
        description="Stripe secret API key (test mode on dev)",
        kms_key_id=key.arn,
        recovery_window_in_days=7,
    )
    stripe_webhook_secret = aws.secretsmanager.Secret(
        f"{s.prefix}-stripe-webhook-secret",
        name=f"{s.prefix}/stripe-webhook-secret",
        description="Signing secret of the Stripe webhook endpoint (POST /billing/webhook)",
        kms_key_id=key.arn,
        recovery_window_in_days=7,
    )

    # Answers questions with the configured model; started by the API, never called directly.
    assistant = _function(
        s,
        "assistant",
        key=key,
        layer=layer,
        table=table,
        statements=[
            table_access,
            {
                "Effect": "Allow",
                "Action": ["bedrock-mantle:CreateInference"],
                "Resource": f"arn:aws:bedrock-mantle:{s.region}:{s.account_id}:*",
            },
            {"Effect": "Allow", "Action": ["secretsmanager:GetSecretValue"], "Resource": ai_api_key_secret.arn},
            # Bedrock's Converse API: only the configured models (and the regions their inference profile routes to).
            {
                "Effect": "Allow",
                "Action": ["bedrock:InvokeModel"],
                "Resource": converse_resources(s.region, s.account_id, {model, fallback_model}),
            },
        ],
        env={
            **common_env,
            "AI_PROVIDER": s.ai_provider,
            "AI_MODEL": model,
            "AI_FALLBACK_MODEL": fallback_model,
            "AI_API_KEY_SECRET": ai_api_key_secret.arn,
            "AI_REGION": s.region,
            "POWERTOOLS_SERVICE_NAME": "assistant",
        },
        memory=512,
        timeout=ASSISTANT_TIMEOUT,
    )

    origins = app_urls
    function = _function(
        s,
        "api",
        key=key,
        layer=layer,
        table=table,
        statements=[
            table_access,
            {"Effect": "Allow", "Action": ["lambda:InvokeFunction"], "Resource": assistant.arn},
            {
                "Effect": "Allow",
                "Action": ["secretsmanager:GetSecretValue"],
                "Resource": [stripe_secret_key.arn, stripe_webhook_secret.arn],
            },
            *_email_statements(email, auth),
        ],
        env={
            **common_env,
            "ALLOWED_ORIGINS": pulumi.Output.all(*origins).apply(lambda o: ",".join(o)),
            "APP_URL": web_url,
            "STRIPE_SECRET_KEY_SECRET": stripe_secret_key.arn,
            "STRIPE_WEBHOOK_SECRET_SECRET": stripe_webhook_secret.arn,
            **(
                {"SIGNUP_NOTIFY_TO": email.notify_to, "NOTIFY_FROM": email.sender, "USER_POOL_ID": auth.pool.id}
                if email
                else {}
            ),
            "ASSISTANT_FUNCTION": assistant.name,
            "AI_DAILY_QUESTIONS": str(s.ai_daily_questions),
            "POWERTOOLS_SERVICE_NAME": "api",
        },
        memory=512,
        timeout=25,  # link previews wait for a page read and a short summary (API Gateway allows 30)
    )

    http = aws.apigatewayv2.Api(
        f"{s.prefix}-http",
        name=f"{s.prefix}-http",
        protocol_type="HTTP",
        cors_configuration=aws.apigatewayv2.ApiCorsConfigurationArgs(
            allow_origins=origins,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["authorization", "content-type"],
            max_age=600,
        ),
    )

    authorizer = aws.apigatewayv2.Authorizer(
        f"{s.prefix}-jwt",
        api_id=http.id,
        name="cognito",
        authorizer_type="JWT",
        identity_sources=["$request.header.Authorization"],
        jwt_configuration=aws.apigatewayv2.AuthorizerJwtConfigurationArgs(
            issuer=auth.issuer,
            audiences=[auth.client.id],
        ),
    )

    integration = aws.apigatewayv2.Integration(
        f"{s.prefix}-api-integration",
        api_id=http.id,
        integration_type="AWS_PROXY",
        integration_uri=function.arn,
        payload_format_version="2.0",
    )
    target = integration.id.apply(lambda i: f"integrations/{i}")

    def route(route_key: str, signed_in: bool, route_target: pulumi.Input[str]) -> None:
        slug = route_key.replace(" ", "-").replace("/", "").replace("{", "").replace("}", "").replace("+", "").lower()
        aws.apigatewayv2.Route(
            f"{s.prefix}-route-{slug}",
            api_id=http.id,
            route_key=route_key,
            target=route_target,
            authorization_type="JWT" if signed_in else "NONE",
            authorizer_id=authorizer.id if signed_in else None,
        )

    for route_key, signed_in in ROUTES:
        route(route_key, signed_in, target)

    access_logs = aws.cloudwatch.LogGroup(
        f"{s.prefix}-http-access-logs",
        name=f"/aws/apigateway/{s.prefix}-http",
        retention_in_days=LOG_RETENTION_DAYS,
        kms_key_id=key.arn,
    )
    aws.apigatewayv2.Stage(
        f"{s.prefix}-http-stage",
        api_id=http.id,
        name="$default",
        auto_deploy=True,
        default_route_settings=aws.apigatewayv2.StageDefaultRouteSettingsArgs(
            throttling_burst_limit=100,
            throttling_rate_limit=50,
        ),
        access_log_settings=aws.apigatewayv2.StageAccessLogSettingsArgs(
            destination_arn=access_logs.arn,
            format=json.dumps(
                {
                    "requestId": "$context.requestId",
                    "ip": "$context.identity.sourceIp",
                    "method": "$context.httpMethod",
                    "path": "$context.path",
                    "routeKey": "$context.routeKey",
                    "status": "$context.status",
                    "latencyMs": "$context.responseLatency",
                    "integrationError": "$context.integrationErrorMessage",
                    "authorizerError": "$context.authorizer.error",
                    "user": "$context.authorizer.claims.sub",
                }
            ),
        ),
    )

    aws.lambda_.Permission(
        f"{s.prefix}-api-invoke",
        action="lambda:InvokeFunction",
        function=function.name,
        principal="apigateway.amazonaws.com",
        source_arn=http.execution_arn.apply(lambda arn: f"{arn}/*/*"),
    )

    admin = _admin_function(s, key=key, layer=layer, table=table, auth=auth, http=http, access_logs=access_logs)
    admin_integration = aws.apigatewayv2.Integration(
        f"{s.prefix}-admin-integration",
        api_id=http.id,
        integration_type="AWS_PROXY",
        integration_uri=admin.arn,
        payload_format_version="2.0",
    )
    for route_key in ADMIN_ROUTES:
        route(route_key, True, admin_integration.id.apply(lambda i: f"integrations/{i}"))
    aws.lambda_.Permission(
        f"{s.prefix}-admin-invoke",
        action="lambda:InvokeFunction",
        function=admin.name,
        principal="apigateway.amazonaws.com",
        source_arn=http.execution_arn.apply(lambda arn: f"{arn}/*/*/admin/*"),
    )

    return Api(
        url=http.api_endpoint,
        function=function,
        layer=layer,
        ai_api_key_secret=ai_api_key_secret,
        stripe_secret_key=stripe_secret_key,
        stripe_webhook_secret=stripe_webhook_secret,
    )


# Cross-region inference profile ids start with a geography, e.g. "us.amazon.ergo-1.0".
_PROFILE_PREFIXES = ("us.", "eu.", "apac.", "jp.", "au.", "ca.", "global.")


def converse_resources(region: str, account_id: str, models: set[str]) -> list[str]:
    """What InvokeModel must allow for these model ids: an inference profile and the model it runs
    in each region it routes to, or a model called directly in this region."""
    resources: set[str] = set()
    for m in models:
        prefix = next((p for p in _PROFILE_PREFIXES if m.startswith(p)), None)
        if prefix:
            base = m[len(prefix) :]
            resources.add(f"arn:aws:bedrock:{region}:{account_id}:inference-profile/{m}")
            resources.add(f"arn:aws:bedrock:*::foundation-model/{base}")
            if prefix == "global.":
                resources.add(f"arn:aws:bedrock:::foundation-model/{base}")
        else:
            resources.add(f"arn:aws:bedrock:{region}::foundation-model/{m}")
    return sorted(resources)


def _function(
    s: Settings,
    name: str,
    *,
    key: aws.kms.Key,
    layer: aws.lambda_.LayerVersion,
    table: aws.dynamodb.Table,
    statements: list[dict],
    env: dict[str, pulumi.Input[str]],
    memory: int,
    timeout: int,
) -> aws.lambda_.Function:
    """A Lambda with its own role, encrypted log group and least-privilege policy.

    `statements` may use "{table}" in resources and any pulumi Output as a resource.
    """
    role = aws.iam.Role(
        f"{s.prefix}-{name}-role",
        assume_role_policy=json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}
                ],
            }
        ),
    )
    aws.iam.RolePolicyAttachment(
        f"{s.prefix}-{name}-xray",
        role=role.name,
        policy_arn="arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess",
    )
    fn_name = f"{s.prefix}-{name}"
    log_group = aws.cloudwatch.LogGroup(
        f"{s.prefix}-{name}-logs",
        name=f"/aws/lambda/{fn_name}",
        retention_in_days=LOG_RETENTION_DAYS,
        kms_key_id=key.arn,
    )

    def render(args: list) -> str:
        logs, table_arn, key_arn, *resolved = args
        out = [
            {"Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"], "Resource": f"{logs}:*"},
            {"Effect": "Allow", "Action": ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey"], "Resource": key_arn},
        ]
        for st, resource in zip(statements, resolved, strict=True):
            res = resource if not isinstance(resource, list) else [r.replace("{table}", table_arn) for r in resource]
            if isinstance(res, str):
                res = res.replace("{table}", table_arn)
            out.append({**st, "Resource": res})
        return json.dumps({"Version": "2012-10-17", "Statement": out})

    # Least privilege: its own log group, the stage key, and what `statements` grant.
    aws.iam.RolePolicy(
        f"{s.prefix}-{name}-policy",
        role=role.id,
        policy=pulumi.Output.all(log_group.arn, table.arn, key.arn, *[st["Resource"] for st in statements]).apply(
            render
        ),
    )

    return aws.lambda_.Function(
        f"{s.prefix}-{name}-fn",
        name=fn_name,
        runtime=RUNTIME,
        architectures=[ARCH],
        handler="app.handler",
        code=_artifact(f"functions/{name}"),
        layers=[layer.arn],
        role=role.arn,
        memory_size=memory,
        timeout=timeout,
        kms_key_arn=key.arn,
        tracing_config=aws.lambda_.FunctionTracingConfigArgs(mode="Active"),
        logging_config=aws.lambda_.FunctionLoggingConfigArgs(log_format="JSON", log_group=log_group.name),
        environment=aws.lambda_.FunctionEnvironmentArgs(variables=env),
        opts=pulumi.ResourceOptions(depends_on=[log_group]),
    )


def _admin_function(
    s: Settings,
    *,
    key: aws.kms.Key,
    layer: aws.lambda_.LayerVersion,
    table: aws.dynamodb.Table,
    auth: Auth,
    http: aws.apigatewayv2.Api,
    access_logs: aws.cloudwatch.LogGroup,
) -> aws.lambda_.Function:
    """The admin area's API. The only function that may scan the table, manage users in Cognito and
    read CloudWatch; it checks the platform-admins group on every request."""
    watched = [f"{s.prefix}-{n}" for n in ("api", "assistant", "admin")]
    log_groups = [f"arn:aws:logs:{s.region}:{s.account_id}:log-group:/aws/lambda/{f}" for f in watched]
    model, fallback_model = s.models
    return _function(
        s,
        "admin",
        key=key,
        layer=layer,
        table=table,
        statements=[
            {
                "Effect": "Allow",
                "Action": [
                    "dynamodb:GetItem",
                    "dynamodb:PutItem",
                    "dynamodb:DeleteItem",
                    "dynamodb:Query",
                    "dynamodb:Scan",
                ],
                "Resource": ["{table}"],
            },
            {
                "Effect": "Allow",
                "Action": [
                    "cognito-idp:ListUsers",
                    "cognito-idp:ListUsersInGroup",
                    "cognito-idp:AdminDisableUser",
                    "cognito-idp:AdminEnableUser",
                    "cognito-idp:AdminUserGlobalSignOut",
                    "cognito-idp:AdminAddUserToGroup",
                    "cognito-idp:AdminRemoveUserFromGroup",
                ],
                "Resource": auth.pool.arn,
            },
            # Read-only, and CloudWatch has no resource-level control for reading metrics.
            {"Effect": "Allow", "Action": ["cloudwatch:GetMetricData"], "Resource": "*"},
            {
                "Effect": "Allow",
                "Action": ["logs:FilterLogEvents", "logs:StartQuery"],
                "Resource": [*[f"{g}:*" for g in log_groups], access_logs.arn.apply(lambda a: f"{a}:*")],
            },
            {"Effect": "Allow", "Action": ["logs:GetQueryResults", "logs:StopQuery"], "Resource": "*"},
        ],
        env={
            "STAGE": s.stage,
            "APP_NAME": s.app_name,
            "TABLE_NAME": table.name,
            "POWERTOOLS_LOG_LEVEL": "INFO",
            "POWERTOOLS_SERVICE_NAME": "admin",
            "USER_POOL_ID": auth.pool.id,
            "HTTP_API_ID": http.id,
            "ACCESS_LOG_GROUP": access_logs.name,
            "MONITORED_FUNCTIONS": ",".join(watched),
            # Shown on the backend tab (the admin Lambda never calls the model).
            "AI_PROVIDER": s.ai_provider,
            "AI_MODEL": model,
            "AI_FALLBACK_MODEL": fallback_model,
            "AI_DAILY_QUESTIONS": str(s.ai_daily_questions),
        },
        memory=1024,
        timeout=29,
    )


def _email_statements(email: "Email | None", auth: Auth) -> list[dict]:
    """New-account notes: send from the app's verified identities only, and read people from this pool only."""
    if not email:
        return []
    return [
        {"Effect": "Allow", "Action": ["ses:SendEmail"], "Resource": email.identity_arns},
        {"Effect": "Allow", "Action": ["cognito-idp:AdminGetUser"], "Resource": auth.pool.arn},
    ]
