#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:?Usage: letsencrypt.sh <domain> [email]}"
EMAIL="${2:-admin@${DOMAIN}}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root." >&2
  exit 1
fi

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  certbot python3-certbot-nginx

certbot --nginx --non-interactive --agree-tos --email "$EMAIL" --redirect -d "$DOMAIN"
systemctl enable --now certbot.timer
certbot renew --dry-run

echo "Certificate issued for ${DOMAIN}; renewal timer is active."
