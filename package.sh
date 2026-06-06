#!/usr/bin/env bash
set -euo pipefail

OUT="${1:-prevent-infinite.zip}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# Files/directories commonly needed in the extension
FILES=(manifest.json content-script.js inject.js icons)
TO_ZIP=()
for f in "${FILES[@]}"; do
  if [ -e "$f" ]; then
    TO_ZIP+=("$f")
  fi
done

if [ ${#TO_ZIP[@]} -eq 0 ]; then
  echo "No extension files found to package in $ROOT" >&2
  exit 1
fi

rm -f "$OUT"
# Create a zip; for Firefox you can rename .zip to .xpi if desired
zip -r -X -q "$OUT" "${TO_ZIP[@]}" -x "*.DS_Store" >/dev/null

echo "Created $OUT with: ${TO_ZIP[*]}"
