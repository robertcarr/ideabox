#!/usr/bin/env bash
# The AI's leader prompt: the coach persona every AI request starts from (CLAUDE.md, "LLM").
# Changing it takes effect on the next question; no deploy needed.
#   scripts/set_leader_prompt.sh show          print the prompt in use (stored, or the default)
#   scripts/set_leader_prompt.sh set FILE      use the text in FILE
#   scripts/set_leader_prompt.sh reset         go back to the default in backend/src/ideaboard_core/ai_prompts.py
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
source "$DIR/lib/aws_guard.sh"

STAGE="$IDEABOARD_STAGE"  # dev, or prod when IDEABOARD_STAGE=prod is set
ACTION="${1:-show}"
FILE="${2:-}"
case "$ACTION" in
  show|reset) ;;
  set) [[ -f "$FILE" ]] || { echo "usage: $0 set FILE (a text file with the prompt)" >&2; exit 2; } ;;
  *) echo "usage: $0 show | set FILE | reset" >&2; exit 2 ;;
esac

require_account "$STAGE"
WHO="$(aws sts get-caller-identity --query Arn --output text)"

cd "$ROOT/backend"
PYTHONPATH="$ROOT/backend/src" TABLE_NAME="ideaboard-$STAGE" AWS_DEFAULT_REGION="$IDEABOARD_REGION" \
  uv run --quiet python - "$ACTION" "$FILE" "$WHO" <<'PY'
import sys
from pathlib import Path

from ideaboard_core.ai_prompts import MAX_LEADER_PROMPT, PromptStore, default_leader_prompt
from ideaboard_core.config import get_settings

action, file, who = sys.argv[1:4]
settings = get_settings()
store = PromptStore(settings.table_name)
if action == "set":
    text = Path(file).read_text(encoding="utf-8").strip()
    if not text:
        sys.exit("The file is empty; use 'reset' to go back to the default.")
    if len(text) > MAX_LEADER_PROMPT:
        sys.exit(f"The prompt is {len(text)} characters; the limit is {MAX_LEADER_PROMPT}.")
    store.set_leader(text, who)
    print(f"Leader prompt set ({len(text)} characters). It applies from the next question.")
elif action == "reset":
    store.table.delete_item(Key={"PK": "CONFIG#ai", "SK": "LEADER_PROMPT"})
    print("Leader prompt reset to the default.")
else:
    stored = store.leader()
    print("In use: " + ("the stored prompt" if stored else "the default (nothing stored)") + "\n")
    print(stored or default_leader_prompt(settings.app_name))
PY
