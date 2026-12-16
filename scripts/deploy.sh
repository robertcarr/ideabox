#!/usr/bin/env bash
# Builds the backend and runs Pulumi for the dev stack.
#   scripts/deploy.sh          preview only (the default; changes nothing)
#   scripts/deploy.sh up       apply the changes (asks to confirm)
#   scripts/deploy.sh up --yes apply without asking (after reviewing a preview)
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
source "$DIR/lib/aws_guard.sh"
source "$DIR/lib/pulumi_env.sh"

ACTION="${1:-preview}"
shift || true
EXTRA=("$@")
STAGE="$IDEABOARD_STAGE"  # dev, or prod when IDEABOARD_STAGE=prod is set
case "$ACTION" in preview|up) ;; *) echo "usage: $0 [preview|up]" >&2; exit 2 ;; esac

require_account "$STAGE"
use_ideaboard_pulumi_backend

"$DIR/build_backend.sh"

cd "$ROOT/infra"
uv sync --quiet
if ! pulumi stack select "$STAGE" 2>/dev/null; then
  echo "Creating Pulumi stack '$STAGE' (secrets encrypted with $IDEABOARD_SECRETS_PROVIDER)..."
  pulumi stack init "$STAGE" --secrets-provider "$IDEABOARD_SECRETS_PROVIDER"
fi

if [[ "$ACTION" == "preview" ]]; then
  pulumi preview --stack "$STAGE" --diff
else
  pulumi up --stack "$STAGE" "${EXTRA[@]}"
  API_URL="$(pulumi stack output apiUrl --stack "$STAGE")"
  echo
  echo "Smoke test: $API_URL/health"
  curl -fsS "$API_URL/health" && echo
fi
