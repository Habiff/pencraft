#!/usr/bin/env sh
# Managed Linux admission wrapper for the isolated Pencraft acceptance candidate.
# Run only on the authorized Linux lane. Never on Vyva-Work.
set -eu
: "${PENCRAFT_SOURCE:?set exact isolated candidate checkout}"
: "${PENCRAFT_PLAYWRIGHT:?set directory containing node_modules/playwright}"
: "${PENCRAFT_GATE_OUT:?set managed output directory outside source}"
: "${PENCRAFT_ALERT_MODE:?set baseline or fixed}"

NODE_BIN=${NODE_BIN:-node}
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "$NODE_BIN" "$SCRIPT_DIR/run-chromium-gate.mjs" \
  --repo "$PENCRAFT_SOURCE" \
  --playwright "$PENCRAFT_PLAYWRIGHT" \
  --out "$PENCRAFT_GATE_OUT" \
  --alert-mode "$PENCRAFT_ALERT_MODE"