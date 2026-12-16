#!/usr/bin/env bash
# One-time setup in a stage's account (dev, or prod with IDEABOARD_STAGE=prod): an S3 bucket for
# Pulumi state and a KMS key for Pulumi secrets. Safe to run again; it only creates what is missing.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/aws_guard.sh"
source "$DIR/lib/pulumi_env.sh"

require_account "$IDEABOARD_STAGE"
export AWS_REGION="$IDEABOARD_REGION"
B="$IDEABOARD_STATE_BUCKET"

if aws s3api head-bucket --bucket "$B" 2>/dev/null; then
  echo "State bucket $B already exists."
else
  echo "Creating state bucket $B..."
  aws s3api create-bucket --bucket "$B" --create-bucket-configuration "LocationConstraint=$IDEABOARD_REGION" >/dev/null
fi
aws s3api put-public-access-block --bucket "$B" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket "$B" --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket "$B" --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms"},"BucketKeyEnabled":true}]}'
aws s3api put-bucket-policy --bucket "$B" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Sid\": \"DenyInsecureTransport\", \"Effect\": \"Deny\", \"Principal\": \"*\", \"Action\": \"s3:*\",
    \"Resource\": [\"arn:aws:s3:::$B\", \"arn:aws:s3:::$B/*\"],
    \"Condition\": {\"Bool\": {\"aws:SecureTransport\": \"false\"}}
  }]
}"

if aws kms describe-key --key-id "$IDEABOARD_SECRETS_KEY_ALIAS" >/dev/null 2>&1; then
  echo "Secrets key $IDEABOARD_SECRETS_KEY_ALIAS already exists."
else
  echo "Creating KMS key $IDEABOARD_SECRETS_KEY_ALIAS for Pulumi secrets..."
  KEY_ID="$(aws kms create-key --description 'Ideaboard Pulumi secrets' \
    --tags TagKey=Project,TagValue=ideaboard TagKey=ManagedBy,TagValue=bootstrap \
    --query KeyMetadata.KeyId --output text)"
  aws kms enable-key-rotation --key-id "$KEY_ID"
  aws kms create-alias --alias-name "$IDEABOARD_SECRETS_KEY_ALIAS" --target-key-id "$KEY_ID"
fi

echo
echo "Done. Next: scripts/deploy.sh (preview) and scripts/deploy.sh up (apply)."
