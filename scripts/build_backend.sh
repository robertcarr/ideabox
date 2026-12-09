#!/usr/bin/env bash
# Builds the Lambda artifacts that the Pulumi program deploys:
#   backend/build/layer/python/       ideaboard_core + its dependencies (the shared layer)
#   backend/build/functions/<name>/   each function's own code
# Dependencies are installed for Lambda's arm64 Linux runtime, whatever machine this runs on.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/backend"
OUT="$BACKEND/build"
PY_VERSION="3.12"

rm -rf "$OUT"
mkdir -p "$OUT/layer/python" "$OUT/functions"

echo "Exporting locked runtime dependencies..."
(cd "$BACKEND" && uv export --frozen --no-dev --no-hashes --no-emit-project -o "$OUT/requirements.txt" >/dev/null)

echo "Installing layer dependencies for Lambda (arm64, Python $PY_VERSION)..."
uv pip install \
  --quiet \
  --target "$OUT/layer/python" \
  --python-version "$PY_VERSION" \
  --python-platform aarch64-manylinux2014 \
  --only-binary :all: \
  -r "$OUT/requirements.txt"

# The Lambda Python runtime already ships boto3/botocore and their dependencies; bundling
# them again only slows cold starts (Powertools' own layer leaves them out too).
echo "Removing packages the Lambda runtime already provides..."
(cd "$OUT/layer/python" && rm -rf boto3* botocore* s3transfer* jmespath* dateutil python_dateutil* six.py six-* urllib3* bin)

echo "Adding ideaboard_core to the layer..."
cp -r "$BACKEND/src/ideaboard_core" "$OUT/layer/python/"

for fn in "$BACKEND"/functions/*/; do
  name="$(basename "$fn")"
  echo "Packaging function '$name'..."
  mkdir -p "$OUT/functions/$name"
  (cd "$fn" && find . -name '*.py' -not -path '*/__pycache__/*' -exec cp --parents {} "$OUT/functions/$name/" \;)
done

find "$OUT" -name '__pycache__' -type d -prune -exec rm -rf {} +
echo "Built: $(du -sh "$OUT/layer" | cut -f1) layer, $(ls "$OUT/functions" | wc -l) function(s) in $OUT"
