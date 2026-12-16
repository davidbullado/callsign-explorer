#!/bin/bash
# Install / update Callsign Explorer on an Ubuntu 24.04 droplet, next to other
# sites served by the same nginx (IPv4 Explorer). Run as root:
#   bash setup-droplet.sh [branch]
# Re-running it updates the code to the latest commit of the branch.
#
# The site answers on HOSTNAME (default callsign.dev.sarl), only through
# Cloudflare (proxied DNS record, SSL mode "Full (strict)"), with the
# Cloudflare Origin Certificate of /etc/ssl/cloudflare/ (it must cover the
# hostname, e.g. *.dev.sarl). Nothing else on the server is changed: its own
# user, systemd units, nginx site and ports (3100 / 3101).
set -euo pipefail

BRANCH="${1:-production}"
REPO="${REPO:-https://github.com/davidbullado/callsign-explorer.git}"
SITE_HOST="${SITE_HOST:-callsign.dev.sarl}"
APP_USER="callsign"
APP_HOME="/opt/callsign-explorer"
APP_DIR="$APP_HOME/app"
CERT=/etc/ssl/cloudflare/origin.pem
KEY=/etc/ssl/cloudflare/origin.key

[ "$(id -u)" -eq 0 ] || { echo "Run as root"; exit 1; }
[[ "$SITE_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || { echo "Invalid SITE_HOST: $SITE_HOST"; exit 1; }

echo "==> Packages"
for cmd in git curl nginx flock; do
  command -v "$cmd" >/dev/null || { export DEBIAN_FRONTEND=noninteractive; apt-get update -q; apt-get install -yq git curl nginx util-linux; break; }
done
if ! node -v 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -yq nodejs
fi
node -v

echo "==> Application user"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$APP_HOME" --shell /usr/sbin/nologin "$APP_USER"

echo "==> Code ($BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  sudo -u "$APP_USER" git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  sudo -u "$APP_USER" git -C "$APP_DIR" checkout --quiet -B "$BRANCH" "origin/$BRANCH"
else
  sudo -u "$APP_USER" git clone --quiet --branch "$BRANCH" "$REPO" "$APP_DIR"
fi
sudo -u "$APP_USER" git -C "$APP_DIR" log --oneline -1

echo "==> Build"
cd "$APP_DIR"
sudo -u "$APP_USER" -H npm ci --no-audit --no-fund
sudo -u "$APP_USER" -H npm run build
sudo -u "$APP_USER" -H npm prune --omit=dev --no-audit --no-fund

echo "==> Data"
# the site downloads the data itself when it has none, and refreshes it every
# day; fetching it here only checks that the sources answer from this server
sudo -u "$APP_USER" -H npm run fetch-data \
  || echo "WARNING: some data could not be downloaded (see above), the site keeps its current data"

echo "==> systemd units"
# two instances (ports 3100 and 3101): a new version starts next to the
# running one, and nginx switches to it once it answers (deploy/switch-app.sh)
cat > /etc/systemd/system/callsign@.service <<EOF
[Unit]
Description=Callsign Explorer (port %i)
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production PORT=%i HOST=127.0.0.1
ExecStart=/usr/bin/node --max-old-space-size=256 dist/app.js
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$APP_DIR/data

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/callsign-watchdog.service <<EOF
[Unit]
Description=Restart Callsign Explorer when it stops answering

[Service]
Type=oneshot
ExecStart=$APP_DIR/deploy/watchdog.sh
EOF

cat > /etc/systemd/system/callsign-watchdog.timer <<EOF
[Unit]
Description=Check every minute that Callsign Explorer answers

[Timer]
OnActiveSec=2min
OnBootSec=5min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now callsign-watchdog.timer
[ -s /etc/nginx/callsign-upstream.conf ] || echo "server 127.0.0.1:3100;" > /etc/nginx/callsign-upstream.conf

echo "==> nginx"
[ -s "$CERT" ] && [ -s "$KEY" ] || { echo "No Cloudflare Origin Certificate in $CERT: cannot serve HTTPS"; exit 1; }
openssl x509 -in "$CERT" -noout -checkhost "$SITE_HOST" | grep -q "does match" \
  || { echo "The certificate in $CERT does not cover $SITE_HOST"; exit 1; }

# Cloudflare's address ranges: the site only answers through Cloudflare.
# Refreshed at each setup, kept if unreachable.
CF_RANGES=/etc/nginx/callsign-cloudflare-ranges.conf
CF_REALIP=/etc/nginx/callsign-cloudflare-realip.conf
if cf4=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4) \
    && cf6=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6) \
    && cf=$(printf '%s\n%s\n' "$cf4" "$cf6") \
    && [ "$(echo "$cf4" | grep -cE '^[0-9.]+/[0-9]+$')" -ge 10 ]; then
  echo "$cf" | grep -E '^[0-9a-f.:]+/[0-9]+$' | sed 's/$/ 1;/' > "$CF_RANGES"
  { echo "$cf" | grep -E '^[0-9a-f.:]+/[0-9]+$' | sed 's/^/set_real_ip_from /; s/$/;/'
    echo "real_ip_header CF-Connecting-IP;"; } > "$CF_REALIP"
  echo "Cloudflare ranges: $(wc -l < "$CF_RANGES")"
elif [ ! -s "$CF_RANGES" ]; then
  echo "Cannot fetch Cloudflare's address ranges"; exit 1
else
  echo "WARNING: could not fetch Cloudflare's address ranges, keeping the current ones"
fi

cat > /etc/nginx/sites-available/callsign-explorer <<EOF
upstream callsign_app {
    include /etc/nginx/callsign-upstream.conf;
}

geo \$realip_remote_addr \$callsign_from_cloudflare {
    default 0;
    127.0.0.1 1;
    ::1 1;
    include $CF_RANGES;
}

server {
    listen 80;
    listen [::]:80;
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $SITE_HOST;
    ssl_certificate $CERT;
    ssl_certificate_key $KEY;

    include $CF_REALIP;
    if (\$callsign_from_cloudflare = 0) {
        return 403;
    }

    location / {
        proxy_pass http://callsign_app;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }
}
EOF
ln -sf /etc/nginx/sites-available/callsign-explorer /etc/nginx/sites-enabled/callsign-explorer
nginx -t
systemctl reload nginx

echo "==> New version"
"$APP_DIR/deploy/switch-app.sh"
echo "Done: https://$SITE_HOST (once its DNS record points here, proxied)"
