#!/usr/bin/env bash
# Sets up or updates the Noyna box (Ubuntu 24.04, arm64), as root. Safe to run again: each
# run pulls REF, rebuilds, rewrites config from SSM and restarts the services.
#   deploy/aws/run-on-box.sh <instance-id> deploy/box/bootstrap.sh REF=main HOST=1-2-3-4.sslip.io BACKUP_BUCKET=...
# Box layout:
#   /opt/noyna            checkout of REF (read-only to the services)
#   /etc/noyna/keys       service keys from SSM /noyna/devnet/keys (0600, user noyna)
#   /etc/noyna/services.env  settings from SSM /noyna/devnet/env + the paths below
#   /etc/noyna/llm.env    LLM_PROVIDER / LLM_COMMAND, written by hand on the box, never in git
#   /var/lib/noyna        home of user noyna; data/ = registry, quote archive, agent state
#   /var/lib/noyna/geo    DB-IP country database for the trade-link geofence (geoip.sh)
set -euo pipefail

REF=${REF:-main}
HOST=${HOST:?HOST=<ip-with-dashes>.sslip.io or a domain}
BACKUP_BUCKET=${BACKUP_BUCKET:?}
REPO=${REPO:-https://github.com/youvandra/noyna.git}
BUN_VERSION=${BUN_VERSION:-1.3.14}
SERVICES=(keeper rollover resolver crank agents indexer api bot)
# SSM runs commands without HOME, which the bun installer and caddy read.
export DEBIAN_FRONTEND=noninteractive AWS_REGION=${AWS_REGION:-us-east-1} HOME=${HOME:-/root}
log() { printf '[bootstrap] %s\n' "$*"; }

# ---- packages ----
if ! command -v caddy >/dev/null; then
  log "apt: caddy, postgresql, tools"
  apt-get update -q
  apt-get install -yq debian-keyring debian-archive-keyring apt-transport-https curl gnupg git jq unzip
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
    gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt >/etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -yq caddy postgresql
fi
if ! command -v aws >/dev/null; then
  log "aws cli v2"
  tmp=$(mktemp -d)
  curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip -o "$tmp/aws.zip"
  unzip -q "$tmp/aws.zip" -d "$tmp" && "$tmp/aws/install" --update && rm -rf "$tmp"
fi
if [ "$(/usr/local/bin/bun --version 2>/dev/null)" != "$BUN_VERSION" ]; then
  log "bun $BUN_VERSION"
  curl -fsSL https://bun.sh/install | BUN_INSTALL=/usr/local bash -s "bun-v$BUN_VERSION" >/dev/null
fi

# ---- user and folders ----
id noyna >/dev/null 2>&1 || useradd --system --home-dir /var/lib/noyna --create-home --shell /bin/bash noyna
install -d -o noyna -g noyna -m 0750 /var/lib/noyna /var/lib/noyna/data
install -d -m 0755 /var/www/noyna
install -d -o root -g noyna -m 0750 /etc/noyna
install -d -o noyna -g noyna -m 0700 /etc/noyna/keys

# ---- code ----
if [ ! -d /opt/noyna/.git ]; then
  log "clone $REPO"
  git clone -q "$REPO" /opt/noyna
fi
git -C /opt/noyna fetch -q origin
git -C /opt/noyna checkout -q --detach "origin/$REF" 2>/dev/null || git -C /opt/noyna checkout -q --detach "$REF"
log "code at $(git -C /opt/noyna log --oneline -1)"
cd /opt/noyna
/usr/local/bin/bun install --frozen-lockfile >/dev/null
VITE_SITE_URL="https://$HOST" VITE_SOLANA_CLUSTER=devnet /usr/local/bin/bun run build >/dev/null
chown -R root:root /opt/noyna && chmod -R a+rX /opt/noyna

# ---- keys and settings from SSM ----
log "keys and settings from SSM"
aws ssm get-parameters-by-path --path /noyna/devnet/keys --with-decryption \
  --query 'Parameters[].[Name,Value]' --output json |
  jq -c '.[]' | while read -r row; do
    name=$(jq -r '.[0] | split("/") | last' <<<"$row")
    jq -r '.[1]' <<<"$row" >"/etc/noyna/keys/$name.json"
  done
chown noyna:noyna /etc/noyna/keys/*.json && chmod 0600 /etc/noyna/keys/*.json
{
  echo "KEY_DIR=/etc/noyna/keys"
  echo "DATA_DIR=/var/lib/noyna/data"
  echo "NEWS_SOURCE=coingecko"
  echo "BACKUP_BUCKET=$BACKUP_BUCKET"
  echo "DATABASE_URL=postgres:///noyna?host=/var/run/postgresql"
  echo "GEOIP_DB=/var/lib/noyna/geo/dbip-country-lite.mmdb"
  echo "SITE_URL=https://$HOST"
  echo "GIT_SHA=$(git -C /opt/noyna rev-parse --short HEAD)"
  aws ssm get-parameters-by-path --path /noyna/devnet/env --with-decryption \
    --query 'Parameters[].[Name,Value]' --output json |
    jq -r '.[] | "\(.[0] | split("/") | last)=\(.[1])"'
} >/etc/noyna/services.env.new
install -o root -g noyna -m 0640 /etc/noyna/services.env.new /etc/noyna/services.env
rm /etc/noyna/services.env.new
# Salt for the relayer's wallet and IP hashes: made once on the box, kept across deploys.
[ -f /etc/noyna/relay.env ] ||
  install -o root -g noyna -m 0640 /dev/stdin /etc/noyna/relay.env <<<"RELAY_SALT=$(openssl rand -hex 32)"
# Rules only until an LLM is set up on the box by hand.
[ -f /etc/noyna/llm.env ] || install -o root -g noyna -m 0640 /dev/stdin /etc/noyna/llm.env <<<"LLM_PROVIDER=none"

# ---- database: indexer writes, api reads ----
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='noyna'" | grep -q 1 ||
  sudo -u postgres createuser noyna
sudo -u postgres psql -tAc "select 1 from pg_database where datname='noyna'" | grep -q 1 ||
  sudo -u postgres createdb -O noyna noyna
log "migrate"
(cd /opt/noyna && sudo -u noyna env DATABASE_URL="postgres:///noyna?host=/var/run/postgresql" \
  /usr/local/bin/bun run --filter @app/db migrate >/dev/null)

# ---- GeoIP for the trade-link geofence (a failed download keeps links hidden, never blocks) ----
log "geoip"
GEOIP_DB=/var/lib/noyna/geo/dbip-country-lite.mmdb deploy/box/geoip.sh || log "geoip: no database yet, trade links hidden"

# ---- services, health, backup ----
install -m 0644 deploy/systemd/noyna@.service deploy/systemd/noyna-health.service \
  deploy/systemd/noyna-health.timer deploy/systemd/noyna-backup.service \
  deploy/systemd/noyna-backup.timer deploy/systemd/noyna-geoip.service \
  deploy/systemd/noyna-geoip.timer /etc/systemd/system/
for d in deploy/systemd/noyna@*.service.d; do
  install -d "/etc/systemd/system/$(basename "$d")"
  install -m 0644 "$d"/*.conf "/etc/systemd/system/$(basename "$d")/"
done
systemctl daemon-reload
for s in "${SERVICES[@]}"; do systemctl enable -q "noyna@$s"; systemctl restart "noyna@$s"; done
systemctl enable -q --now noyna-health.timer noyna-backup.timer noyna-geoip.timer
systemctl start noyna-health.service

# ---- web ----
sed "s/__HOST__/$HOST/" deploy/box/Caddyfile >/etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl reload-or-restart caddy

sleep 5
for s in "${SERVICES[@]}"; do printf '%-10s %s\n' "$s" "$(systemctl is-active "noyna@$s")"; done
log "done: https://$HOST/health and https://$HOST/api/health"
