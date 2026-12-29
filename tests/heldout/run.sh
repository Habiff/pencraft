#!/usr/bin/env sh
# Run the independent held-out corpus, security canaries and report builder.
# Run from the repository root:  sh tests/heldout/run.sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
RESULTS=${PENCRAFT_HELDOUT_RESULTS:-$ROOT/tests/heldout/results}
EVIDENCE=${PENCRAFT_EVIDENCE_DIR:-$ROOT/docs/evidence}
export PENCRAFT_HELDOUT_RESULTS="$RESULTS"
export PENCRAFT_EVIDENCE_DIR="$EVIDENCE"
mkdir -p "$RESULTS" "$EVIDENCE"

cd "$ROOT/desktop"

# 1. English + multilingual held-out corpus through the unchanged evaluator.
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.heldout-eval-corpus.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.heldout-eval-corpus.mjs --corpus ../tests/heldout/corpus --out "$RESULTS" --no-docs
rm -f scripts/.heldout-eval-corpus.mjs

# 2. Security/privacy canary fixtures.
STATUS=0
npx esbuild ../tests/heldout/run-security.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.heldout-security.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.heldout-security.mjs || STATUS=$?
rm -f scripts/.heldout-security.mjs

# 3. Build the evidence file and validate the corpus gold strings.
#    This runs even when a security fixture failed, so the report shows it.
cd "$ROOT"
node tests/heldout/build-report.mjs || STATUS=$?
exit "$STATUS"
