#!/usr/bin/env bash
# Runs every check locally (there is no hosted CI): lint, types, tests and builds for the
# frontend, backend and infrastructure. Needs no AWS credentials. Run before committing.
#   scripts/check.sh            everything
#   scripts/check.sh frontend   one part: frontend | backend | infra
#   scripts/check.sh e2e        browser tests (Playwright; needs Chromium, e.g. CHROMIUM_PATH=/usr/bin/chromium)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PART="${1:-all}"

step() { printf '\n== %s\n' "$*"; }

frontend() {
  step "frontend"
  cd "$ROOT/frontend"
  npm ci --silent
  npm run lint
  npm run typecheck
  npm test
  npm run build
}

e2e() {
  step "e2e (Playwright)"
  cd "$ROOT/frontend"
  npm run e2e
}

backend() {
  step "backend"
  cd "$ROOT/backend"
  uv sync --python 3.12 --frozen --quiet
  uv run ruff check .
  uv run ruff format --check .
  uv run pytest -q
  "$ROOT/scripts/build_backend.sh"
}

infra() {
  step "infra (offline: Pulumi mock runtime)"
  cd "$ROOT/infra"
  uv sync --python 3.12 --frozen --quiet
  uv run ruff check .
  uv run ruff format --check .
  uv run pytest -q
}

case "$PART" in
  all) frontend; backend; infra ;;
  frontend|backend|infra|e2e) "$PART" ;;
  *) echo "usage: $0 [all|frontend|backend|infra|e2e]" >&2; exit 2 ;;
esac
printf '\nAll checks passed.\n'
