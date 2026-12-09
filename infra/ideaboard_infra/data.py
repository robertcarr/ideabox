"""The single DynamoDB table (docs/MVP_PLAN.md, section 4)."""

import pulumi_aws as aws

from .settings import Settings


def create_table(s: Settings, key: aws.kms.Key) -> aws.dynamodb.Table:
    attr = aws.dynamodb.TableAttributeArgs
    return aws.dynamodb.Table(
        f"{s.prefix}-table",
        name=s.prefix,
        billing_mode="PAY_PER_REQUEST",
        hash_key="PK",
        range_key="SK",
        attributes=[attr(name=n, type="S") for n in ("PK", "SK", "GSI1PK", "GSI1SK", "GSI2PK", "GSI2SK")],
        global_secondary_indexes=[
            aws.dynamodb.TableGlobalSecondaryIndexArgs(
                name=f"GSI{n}",
                key_schemas=[
                    aws.dynamodb.TableGlobalSecondaryIndexKeySchemaArgs(attribute_name=f"GSI{n}PK", key_type="HASH"),
                    aws.dynamodb.TableGlobalSecondaryIndexKeySchemaArgs(attribute_name=f"GSI{n}SK", key_type="RANGE"),
                ],
                projection_type="ALL",
            )
            for n in (1, 2)
        ],
        ttl=aws.dynamodb.TableTtlArgs(attribute_name="ttl", enabled=True),
        point_in_time_recovery=aws.dynamodb.TablePointInTimeRecoveryArgs(enabled=True),
        server_side_encryption=aws.dynamodb.TableServerSideEncryptionArgs(enabled=True, kms_key_arn=key.arn),
        deletion_protection_enabled=s.is_prod,
    )
