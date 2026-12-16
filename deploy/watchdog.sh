#!/bin/bash
# Run every minute by callsign-watchdog.timer, as root. When the instance nginx
# sends visitors to has not answered for WATCH_FAILS checks in a row, switch
# to a fresh instance with switch-app.sh.
set -uo pipefail

UPSTREAM=/etc/nginx/callsign-upstream.conf
STATE=/run/callsign-watchdog.fails
WATCH_FAILS=${WATCH_FAILS:-3}
DIR="$(cd "$(dirname "$0")" && pwd)"

# a deployment is switching instances: not our business
exec 9>/run/callsign-switch.lock
flock -n 9 || exit 0
flock -u 9

active=$(grep -o '127.0.0.1:[0-9]*' "$UPSTREAM" 2>/dev/null | cut -d: -f2)
active=${active:-3100}
if curl -fs -o /dev/null --max-time 10 "http://127.0.0.1:$active/"; then
  rm -f "$STATE"
  exit 0
fi
fails=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 ))
echo "$fails" > "$STATE"
echo "port $active did not answer ($fails/$WATCH_FAILS)"
[ "$fails" -ge "$WATCH_FAILS" ] || exit 0
rm -f "$STATE"
echo "WARNING: port $active has not answered for $fails minutes, switching to a fresh instance"
exec "$DIR/switch-app.sh"
