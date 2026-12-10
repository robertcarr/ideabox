#!/usr/bin/env bash
# A person's subscription plan, set by hand until online payment exists (backend/src/ideaboard_core/plans.py).
#   scripts/set_plan.sh show EMAIL         their plan, trial and AI use this month
#   scripts/set_plan.sh pro EMAIL          put them on Pro
#   scripts/set_plan.sh free EMAIL         put them on Free
#   scripts/set_plan.sh trial EMAIL        remove a set plan, so the trial rule decides again
# The person is found by sign-in email in the stage's Cognito user pool.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
source "$DIR/lib/aws_guard.sh"

STAGE="dev"
ACTION="${1:-}"
EMAIL="${2:-}"
case "$ACTION" in
  show|pro|free|trial) [[ -n "$EMAIL" ]] || { echo "usage: $0 show|pro|free|trial EMAIL" >&2; exit 2; } ;;
  *) echo "usage: $0 show|pro|free|trial EMAIL" >&2; exit 2 ;;
esac
[[ "$EMAIL" =~ ^[^\"[:space:]]+@[^\"[:space:]]+$ ]] || { echo "That does not look like an email address." >&2; exit 2; }

require_account "$STAGE"
WHO="$(aws sts get-caller-identity --query Arn --output text)"
POOL="$(aws cognito-idp list-user-pools --max-results 60 --region "$IDEABOARD_REGION" \
  --query "UserPools[?Name=='ideaboard-$STAGE-users'].Id | [0]" --output text)"
[[ "$POOL" != "None" && -n "$POOL" ]] || { echo "No user pool ideaboard-$STAGE-users found." >&2; exit 1; }
SUB="$(aws cognito-idp list-users --user-pool-id "$POOL" --region "$IDEABOARD_REGION" \
  --filter "email = \"$EMAIL\"" --query "Users[0].Attributes[?Name=='sub'].Value | [0]" --output text)"
[[ "$SUB" != "None" && -n "$SUB" ]] || { echo "Nobody has signed up with $EMAIL on $STAGE." >&2; exit 1; }

cd "$ROOT/backend"
PYTHONPATH="$ROOT/backend/src" TABLE_NAME="ideaboard-$STAGE" AWS_DEFAULT_REGION="$IDEABOARD_REGION" \
  uv run --quiet python - "$ACTION" "$SUB" "$EMAIL" "$WHO" <<'PY'
import sys

from ideaboard_core.config import get_settings
from ideaboard_core.plans import PlanStore

action, user, email, who = sys.argv[1:5]
settings = get_settings()
store = PlanStore(settings.table_name)
if action in ("pro", "free"):
    store.set_plan(user, action, source="admin", updated_by=who)
elif action == "trial":
    store.set_plan(user, None, source="admin", updated_by=who)
o = store.overview(user, safety_daily_cap=settings.ai_daily_questions)
trial = f", on trial until {o['trialEndsAt'][:10]}" if o["onTrial"] else ""
print(f"{email}: {o['plan']['name']}{trial}")
print(f"AI questions: {o['usage']['aiMonth']} of {o['plan']['aiPerMonth']} this month, {o['usage']['aiToday']} of {o['plan']['aiPerDay']} today")
PY
