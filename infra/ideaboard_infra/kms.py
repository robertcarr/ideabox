"""One customer-managed KMS key per stage, for DynamoDB, logs and Lambda environment variables."""

import json

import pulumi_aws as aws

from .settings import Settings


def create_key(s: Settings) -> aws.kms.Key:
    policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "AccountAdministers",
                "Effect": "Allow",
                "Principal": {"AWS": f"arn:aws:iam::{s.account_id}:root"},
                "Action": "kms:*",
                "Resource": "*",
            },
            {
                "Sid": "CloudWatchLogsEncrypt",
                "Effect": "Allow",
                "Principal": {"Service": f"logs.{s.region}.amazonaws.com"},
                "Action": ["kms:Encrypt*", "kms:Decrypt*", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:Describe*"],
                "Resource": "*",
                "Condition": {
                    "ArnLike": {"kms:EncryptionContext:aws:logs:arn": f"arn:aws:logs:{s.region}:{s.account_id}:*"}
                },
            },
        ],
    }
    key = aws.kms.Key(
        f"{s.prefix}-key",
        description=f"Ideaboard {s.stage}: data, logs and Lambda environment",
        enable_key_rotation=True,
        deletion_window_in_days=30 if s.is_prod else 7,
        policy=json.dumps(policy),
    )
    aws.kms.Alias(f"{s.prefix}-key-alias", name=f"alias/{s.prefix}", target_key_id=key.key_id)
    return key
