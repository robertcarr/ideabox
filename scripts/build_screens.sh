#!/usr/bin/env bash
# Makes the homepage's screenshots (frontend/public/screens/*.webp) from the captures in .screens-raw/
# (scripts/capture_screens.mjs). Needs ImageMagick and cwebp.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RAW="$ROOT/.screens-raw"
OUT="$ROOT/frontend/public/screens"
mkdir -p "$OUT"
# name  width (pixels; shown at about half, so sharp on high-density screens)  crop (optional, of the capture)
while read -r name width crop; do
  magick "$RAW/$name.png" ${crop:+-crop "$crop" +repage} -resize "${width}x>" -strip "$RAW/$name.small.png"
  cwebp -quiet -q 82 -m 6 "$RAW/$name.small.png" -o "$OUT/$name.webp"
  rm "$RAW/$name.small.png"
  echo "$OUT/$name.webp $(magick identify -format '%wx%h' "$OUT/$name.webp") $(du -k "$OUT/$name.webp" | cut -f1) KB"
done <<LIST
desk 2400
ai-panel 900
plan 1800 2752x960+0+0
LIST
