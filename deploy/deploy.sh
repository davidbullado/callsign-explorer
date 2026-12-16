#!/bin/bash
# Deploy the production branch on the droplet: download the setup script of
# that exact commit from GitHub and run it there (update, build, switch).
#
# The server address is not stored in this public repository: it uses the SSH
# alias of IPv4 Explorer's droplet (~/.ssh/config), or DEPLOY_HOST=user@host.
set -euo pipefail

HOST="${DEPLOY_HOST:-ipv4explorer}"
REPO="https://github.com/davidbullado/callsign-explorer"

# the branch URL is cached for a few minutes: use the commit
COMMIT="$(git ls-remote "$REPO.git" refs/heads/production | cut -f1)"
[ -n "$COMMIT" ] || { echo "Cannot find the production branch on GitHub"; exit 1; }
SETUP_URL="https://raw.githubusercontent.com/davidbullado/callsign-explorer/$COMMIT/deploy/setup-droplet.sh"

echo "==> Deploying production ${COMMIT:0:7} on $HOST"
ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST" \
  "curl -fsSL '$SETUP_URL' -o callsign-setup.sh && bash callsign-setup.sh"
