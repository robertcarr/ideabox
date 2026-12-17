#!/usr/bin/env bash
# Who can open the admin area (/admin): members of the platform-admins group in the stage's user pool.
#   scripts/set_admin.sh add EMAIL       make every account with this sign-in email an admin
#   scripts/set_admin.sh remove EMAIL    take them out of the group
#   scripts/set_admin.sh list            who is in the group
# Someone who signed up both with a password and with Google has two accounts with the same email;
# both are changed. The change shows once they sign out and in again (the group is in their token).
# Admins can also add and remove other admins from the admin area's People tab.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/aws_guard.sh"

STAGE="$IDEABOARD_STAGE"  # dev, or prod when IDEABOARD_STAGE=prod is set
ACTION="${1:-}"
EMAIL="${2:-}"
GROUP="platform-admins"
USAGE="usage: $0 add|remove EMAIL, or $0 list"
case "$ACTION" in
  add|remove) [[ "$EMAIL" =~ ^[^\"[:space:]]+@[^\"[:space:]]+$ ]] || { echo "$USAGE" >&2; exit 2; } ;;
  list) ;;
  *) echo "$USAGE" >&2; exit 2 ;;
esac

require_account "$STAGE"
POOL="$(aws cognito-idp list-user-pools --max-results 60 --region "$IDEABOARD_REGION" \
  --query "UserPools[?Name=='ideaboard-$STAGE-users'].Id | [0]" --output text)"
[[ "$POOL" != "None" && -n "$POOL" ]] || { echo "No user pool ideaboard-$STAGE-users found." >&2; exit 1; }

if [[ "$ACTION" == "list" ]]; then
  aws cognito-idp list-users-in-group --user-pool-id "$POOL" --group-name "$GROUP" --region "$IDEABOARD_REGION" \
    --query "Users[].[Attributes[?Name=='email'].Value | [0], Username, Enabled]" --output text
  exit 0
fi

mapfile -t USERS < <(aws cognito-idp list-users --user-pool-id "$POOL" --region "$IDEABOARD_REGION" \
  --filter "email = \"$EMAIL\"" --query "Users[].Username" --output text | tr '\t' '\n' | sed '/^$/d')
[[ ${#USERS[@]} -gt 0 ]] || { echo "Nobody has signed up with $EMAIL on $STAGE yet. Sign in once, then run this again." >&2; exit 1; }

for USERNAME in "${USERS[@]}"; do
  if [[ "$ACTION" == "add" ]]; then
    aws cognito-idp admin-add-user-to-group --user-pool-id "$POOL" --username "$USERNAME" \
      --group-name "$GROUP" --region "$IDEABOARD_REGION"
    echo "$EMAIL ($USERNAME) is now an admin on $STAGE."
  else
    aws cognito-idp admin-remove-user-from-group --user-pool-id "$POOL" --username "$USERNAME" \
      --group-name "$GROUP" --region "$IDEABOARD_REGION"
    echo "$EMAIL ($USERNAME) is no longer an admin on $STAGE."
  fi
done
echo "They see the change after signing out and in again."
