#!/usr/bin/env bash
# Field study, step 2: turn every PDF in research/field-study/pdfs into plain text, then build the
# labelling sheet. Needs pdftotext (Ubuntu/WSL: sudo apt install poppler-utils; macOS: brew install
# poppler; Windows: use WSL or Git Bash with poppler installed).
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p research/field-study/text
shopt -s nullglob
n=0
for f in research/field-study/pdfs/*.pdf; do
  out="research/field-study/text/$(basename "${f%.pdf}").txt"
  [ -f "$out" ] || pdftotext -layout "$f" "$out"
  n=$((n + 1))
done
echo "Extracted $n PDF(s) to research/field-study/text"
npx tsx scripts/field-study/make-sheet.ts
