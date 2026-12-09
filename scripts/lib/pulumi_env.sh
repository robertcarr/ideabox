#!/usr/bin/env bash
# Points Pulumi at Ideaboard's own state backend for this shell only, so a global
# `pulumi login` used for other projects is never changed.

IDEABOARD_STATE_BUCKET="ideaboard-pulumi-state-${IDEABOARD_DEV_ACCOUNT}"
IDEABOARD_SECRETS_KEY_ALIAS="alias/ideaboard-pulumi-secrets"

use_ideaboard_pulumi_backend() {
  export PULUMI_BACKEND_URL="s3://${IDEABOARD_STATE_BUCKET}?region=${IDEABOARD_REGION}"
  export IDEABOARD_SECRETS_PROVIDER="awskms://${IDEABOARD_SECRETS_KEY_ALIAS}?region=${IDEABOARD_REGION}"
}
