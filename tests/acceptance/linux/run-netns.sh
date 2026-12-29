#!/usr/bin/env sh
# Managed loopback-only network namespace launcher.
# Provision Node, Playwright, Chromium and source BEFORE calling this script.
# This launcher must run as root/CAP_NET_ADMIN; Chromium starts as a non-root
# UID/GID. Exit 77 means isolation capability is unavailable and the gate is
# NOT RUN. It never falls back to the host network.
set -eu
: "${PENCRAFT_SOURCE:?set exact isolated candidate checkout}"
: "${PENCRAFT_PLAYWRIGHT:?set directory containing node_modules/playwright}"
: "${PENCRAFT_GATE_OUT:?set managed output directory outside source}"
: "${PENCRAFT_ALERT_MODE:?set baseline or fixed}"
: "${NODE_BIN:=node}"
: "${PENCRAFT_RUN_UID:?set non-root UID for Chromium sandbox}"
: "${PENCRAFT_RUN_GID:?set non-root GID for Chromium sandbox}"

if [ "$(id -u)" != 0 ]; then
  echo "root/CAP_NET_ADMIN launcher required; egress gate NOT RUN" >&2
  exit 77
fi
if ! command -v unshare >/dev/null 2>&1 || ! command -v setpriv >/dev/null 2>&1; then
  echo "unshare or setpriv unavailable; egress gate NOT RUN" >&2
  exit 77
fi

RUN_SCRIPT="$PENCRAFT_SOURCE/tests/acceptance/linux/run-managed.sh"
HOST_NETNS=$(readlink /proc/self/ns/net)
STATUS_FILE="$PENCRAFT_GATE_OUT/netns-launcher-status.$$"
rm -f -- "$STATUS_FILE"
export PENCRAFT_HOST_NETNS="$HOST_NETNS"
export PENCRAFT_NETNS=1
export PENCRAFT_SOURCE PENCRAFT_PLAYWRIGHT PENCRAFT_GATE_OUT PENCRAFT_ALERT_MODE NODE_BIN PENCRAFT_HOST_NETNS

# The setup child runs only inside the new network namespace. It brings lo up,
# verifies no other interface exists, then drops root before invoking Node.
# No browser starts until Node itself verifies the namespace and routes.
set +e
unshare --net sh "$PENCRAFT_SOURCE/tests/acceptance/linux/netns-child.sh" \
  "$STATUS_FILE" "$PENCRAFT_RUN_UID" "$PENCRAFT_RUN_GID" "$RUN_SCRIPT"
status=$?
set -e

if [ ! -f "$STATUS_FILE" ]; then
  echo "network namespace/loopback capability setup failed (launcher exit $status): egress gate NOT RUN" >&2
  exit 77
fi
gate_status=$(cat "$STATUS_FILE")
rm -f -- "$STATUS_FILE"
case "$gate_status" in
  0) exit 0 ;;
  1) exit 1 ;;
  2) exit 2 ;;
  3) exit 3 ;;
  *) echo "namespace launcher could not complete gate (status $gate_status): NOT RUN" >&2; exit 77 ;;
esac