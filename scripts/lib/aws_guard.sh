#!/usr/bin/env bash
# Shared safety checks for scripts that touch AWS.
#
# Ideaboard infrastructure may only be created in the accounts listed here
# (see ARCHITECTURE.md). Every script that calls AWS must call require_account first.

IDEABOARD_DEV_ACCOUNT="476474658599"
IDEABOARD_PROD_ACCOUNT="895130880733"  # profile ideabox-prod; nothing deployed there yet
IDEABOARD_REGION="${IDEABOARD_REGION:-us-west-2}"

# The stage a script works on: dev unless IDEABOARD_STAGE=prod is set on purpose.
IDEABOARD_STAGE="${IDEABOARD_STAGE:-dev}"
case "$IDEABOARD_STAGE" in
  dev|prod) ;;
  *) echo "error: IDEABOARD_STAGE must be dev or prod, not '$IDEABOARD_STAGE'" >&2; exit 2 ;;
esac

# Usage: stage_account <stage>  -> the AWS account id that stage must use.
stage_account() {
  case "$1" in
    dev) echo "$IDEABOARD_DEV_ACCOUNT" ;;
    prod) echo "$IDEABOARD_PROD_ACCOUNT" ;;
  esac
}

# Usage: require_account <stage>
# Fails unless the current AWS credentials belong to that stage's account.
require_account() {
  local stage="${1:?stage required (dev or prod)}"
  local expected
  case "$stage" in
    dev) expected="$IDEABOARD_DEV_ACCOUNT" ;;
    prod) expected="$IDEABOARD_PROD_ACCOUNT" ;;
    *) echo "error: no AWS account is assigned to stage '$stage' yet" >&2; return 1 ;;
  esac

  local actual
  if ! actual="$(aws sts get-caller-identity --query Account --output text 2>&1)"; then
    echo "error: could not read the current AWS identity:" >&2
    echo "  $actual" >&2
    echo "Sign in to the $stage account ($expected), e.g. 'aws sso login --profile <profile>' and export AWS_PROFILE." >&2
    return 1
  fi
  if [[ "$actual" != "$expected" ]]; then
    echo "error: these credentials are for account $actual, but stage '$stage' must use $expected. Refusing to continue." >&2
    return 1
  fi
  echo "AWS account $actual confirmed for stage '$stage' (region $IDEABOARD_REGION)."
}
