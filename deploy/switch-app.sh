#!/bin/bash
# Start the new version next to the running one, then switch nginx to it: no
# request is lost. Run as root. Two instances, callsign@3100 and callsign@3101;
# /etc/nginx/callsign-upstream.conf says which one nginx sends visitors to.
# If the new instance does not answer, it is stopped and the running one stays.
set -euo pipefail

exec 9>/run/callsign-switch.lock
flock -w 300 9

UPSTREAM=/etc/nginx/callsign-upstream.conf
active=$(grep -o '127.0.0.1:[0-9]*' "$UPSTREAM" 2>/dev/null | cut -d: -f2 || true)
active=${active:-3100}
if [ "$active" = "3100" ]; then next=3101; else next=3100; fi

echo "Starting the new version on port $next (port $active keeps serving)"
systemctl restart "callsign@$next"
code=000
for i in $(seq 1 120); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$next/" || true)
  [ "$code" = "200" ] && break
  systemctl is-active --quiet "callsign@$next" || break
  sleep 1
done
if [ "$code" != "200" ]; then
  echo "ERROR: the new version did not start (HTTP $code), port $active keeps serving"
  journalctl -u "callsign@$next" -n 20 --no-pager || true
  systemctl stop "callsign@$next" || true
  exit 1
fi
echo "Port $next answers after ${i}s: switching nginx"

echo "server 127.0.0.1:$next;" > "$UPSTREAM"
nginx -t -q
systemctl reload nginx

systemctl enable --quiet "callsign@$next"
systemctl disable --quiet "callsign@$active" 2>/dev/null || true
sleep 5
systemctl stop "callsign@$active" 2>/dev/null || true
echo "Switched to port $next"
