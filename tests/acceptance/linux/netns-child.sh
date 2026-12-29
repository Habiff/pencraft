#!/usr/bin/env sh
# Runs only inside run-netns.sh's fresh network namespace as root.
# No Node or Chromium runs here until loopback-only setup is checked.
set -u
STATUS_FILE=$1
RUN_UID=$2
RUN_GID=$3
RUN_SCRIPT=$4

if command -v ip >/dev/null 2>&1; then
  ip link set dev lo up || exit 77
elif command -v ifconfig >/dev/null 2>&1; then
  ifconfig lo up || exit 77
else
  exit 77
fi

count=0
for iface in /sys/class/net/*; do
  [ -e "$iface" ] || continue
  count=$((count + 1))
  [ "${iface##*/}" = lo ] || exit 77
done
[ "$count" = 1 ] || exit 77

set +e
setpriv --reuid="$RUN_UID" --regid="$RUN_GID" --clear-groups sh "$RUN_SCRIPT"
code=$?
set -e
printf '%s\n' "$code" > "$STATUS_FILE" || exit 78
exit "$code"