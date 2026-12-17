#!/usr/bin/env bash
# Builds the SPA with the dev stack's settings and publishes it to Amplify Hosting.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
source "$DIR/lib/aws_guard.sh"
source "$DIR/lib/pulumi_env.sh"

STAGE="$IDEABOARD_STAGE"  # dev, or prod when IDEABOARD_STAGE=prod is set
require_account "$STAGE"
use_ideaboard_pulumi_backend
export AWS_REGION="$IDEABOARD_REGION"

out() { (cd "$ROOT/infra" && pulumi stack output "$1" --stack "$STAGE"); }
APP_ID="$(out amplifyAppId)"
BRANCH="$(out amplifyBranch)"

echo "Writing frontend/.env.production.local from the $STAGE stack..."
cat > "$ROOT/frontend/.env.production.local" <<ENV
VITE_STAGE=$STAGE
VITE_APP_NAME=$(out appName)
VITE_API_URL=$(out apiUrl)
VITE_AUTH_DOMAIN=$(out authDomain)
VITE_USER_POOL_ID=$(out userPoolId)
VITE_USER_POOL_CLIENT_ID=$(out userPoolClientId)
VITE_REGION=$(out region)
VITE_GOOGLE_SIGN_IN=$(out googleSignIn)
VITE_GTM_ID=$(out gtmId 2>/dev/null || true)
VITE_APP_VERSION=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)$([ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ] && echo -dirty)
ENV

(cd "$ROOT/frontend" && npm ci --silent && npm run build)

ZIP="$(mktemp -d)/site.zip"
(cd "$ROOT/frontend/dist" && zip -qr "$ZIP" .)

echo "Uploading to Amplify app $APP_ID, branch $BRANCH..."
read -r JOB_ID UPLOAD_URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name "$BRANCH" \
  --query '[jobId, zipUploadUrl]' --output text)
curl -fsS -X PUT -T "$ZIP" "$UPLOAD_URL"
aws amplify start-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" >/dev/null

for _ in $(seq 1 60); do
  STATUS="$(aws amplify get-job --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" --query 'job.summary.status' --output text)"
  case "$STATUS" in
    SUCCEED) echo "Deployed: $(out webUrl)"; exit 0 ;;
    FAILED|CANCELLED) echo "Amplify deployment $STATUS" >&2; exit 1 ;;
  esac
  sleep 5
done
echo "Timed out waiting for Amplify job $JOB_ID" >&2
exit 1
