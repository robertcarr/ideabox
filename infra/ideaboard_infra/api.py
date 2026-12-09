"""The HTTP API: the shared Lambda layer, the `api` function, and API Gateway with a Cognito JWT authorizer."""

import json
from dataclasses import dataclass

import pulumi
import pulumi_aws as aws

from .auth import Auth
from .settings import BACKEND_BUILD, LOCAL_DEV_ORIGIN, Settings

RUNTIME = "python3.12"
ARCH = "arm64"
LOG_RETENTION_DAYS = 30

# (route, needs sign-in)
ROUTES: list[tuple[str, bool]] = [
    ("GET /health", False),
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
]


@dataclass
class Api:
    url: pulumi.Output[str]
    function: aws.lambda_.Function
    layer: aws.lambda_.LayerVersion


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
) -> Api:
    layer = aws.lambda_.LayerVersion(
        f"{s.prefix}-core-layer",
        layer_name=f"{s.prefix}-core",
        description="ideaboard_core and its dependencies",
        code=_artifact("layer"),
        compatible_runtimes=[RUNTIME],
        compatible_architectures=[ARCH],
    )

    role = aws.iam.Role(
        f"{s.prefix}-api-role",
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
        f"{s.prefix}-api-xray",
        role=role.name,
        policy_arn="arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess",
    )

    fn_name = f"{s.prefix}-api"
    log_group = aws.cloudwatch.LogGroup(
        f"{s.prefix}-api-logs",
        name=f"/aws/lambda/{fn_name}",
        retention_in_days=LOG_RETENTION_DAYS,
        kms_key_id=key.arn,
    )

    # Least privilege: its own log group, the table and its indexes, and the stage key.
    aws.iam.RolePolicy(
        f"{s.prefix}-api-policy",
        role=role.id,
        policy=pulumi.Output.all(log_group.arn, table.arn, key.arn).apply(
            lambda a: json.dumps(
                {
                    "Version": "2012-10-17",
                    "Statement": [
                        {
                            "Effect": "Allow",
                            "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
                            "Resource": f"{a[0]}:*",
                        },
                        {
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
                            "Resource": [a[1], f"{a[1]}/index/*"],
                        },
                        {
                            "Effect": "Allow",
                            "Action": ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey"],
                            "Resource": a[2],
                        },
                    ],
                }
            )
        ),
    )

    origins = [LOCAL_DEV_ORIGIN, web_url]
    function = aws.lambda_.Function(
        f"{s.prefix}-api-fn",
        name=fn_name,
        runtime=RUNTIME,
        architectures=[ARCH],
        handler="app.handler",
        code=_artifact("functions/api"),
        layers=[layer.arn],
        role=role.arn,
        memory_size=512,
        timeout=15,
        kms_key_arn=key.arn,
        tracing_config=aws.lambda_.FunctionTracingConfigArgs(mode="Active"),
        logging_config=aws.lambda_.FunctionLoggingConfigArgs(log_format="JSON", log_group=log_group.name),
        environment=aws.lambda_.FunctionEnvironmentArgs(
            variables={
                "STAGE": s.stage,
                "APP_NAME": s.app_name,
                "TABLE_NAME": table.name,
                "ALLOWED_ORIGINS": pulumi.Output.all(*origins).apply(lambda o: ",".join(o)),
                "POWERTOOLS_SERVICE_NAME": "api",
                "POWERTOOLS_LOG_LEVEL": "INFO",
            }
        ),
        opts=pulumi.ResourceOptions(depends_on=[log_group]),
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

    for route_key, signed_in in ROUTES:
        slug = route_key.replace(" ", "-").replace("/", "").replace("{", "").replace("}", "").replace("+", "").lower()
        aws.apigatewayv2.Route(
            f"{s.prefix}-route-{slug}",
            api_id=http.id,
            route_key=route_key,
            target=target,
            authorization_type="JWT" if signed_in else "NONE",
            authorizer_id=authorizer.id if signed_in else None,
        )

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

    return Api(url=http.api_endpoint, function=function, layer=layer)
