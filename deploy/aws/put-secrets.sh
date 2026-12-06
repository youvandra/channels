#!/usr/bin/env bash
# Copies the service keys and service settings into SSM Parameter Store as SecureStrings,
# where only the box role can read them. Values are never printed.
#   deploy/aws/put-secrets.sh
# Keys:     $KEY_DIR/{keeper,resolver,relayer,house-*}.json -> /noyna/devnet/keys/<name>
# Settings: the names below, read from apps/services/.env  -> /noyna/devnet/env/<NAME>
# The upgrade authority / admin wallet never goes to the box.
set -euo pipefail

KEY_DIR=${KEY_DIR:-$HOME/.config/noyna/devnet}
ENV_FILE=${ENV_FILE:-apps/services/.env}
SETTINGS=(MAINNET_RPC DEVNET_RPC PYTH_API_KEY COINGECKO_API_KEY TELEGRAM_BOT_TOKEN)
export AWS_REGION=${AWS_REGION:-us-east-1} AWS_PAGER=""

put() { # name, value-source (file://path or literal through stdin-free arg)
  aws ssm put-parameter --name "$1" --type SecureString --overwrite --value "$2" >/dev/null
  printf 'put %s\n' "$1"
}

for f in "$KEY_DIR"/keeper.json "$KEY_DIR"/resolver.json "$KEY_DIR"/relayer.json "$KEY_DIR"/house-*.json; do
  [ -f "$f" ] || { printf 'missing %s\n' "$f" >&2; exit 1; }
  put "/noyna/devnet/keys/$(basename "$f" .json)" "file://$f"
done

for name in "${SETTINGS[@]}"; do
  line=$(grep -E "^$name=" "$ENV_FILE" | tail -1 || true)
  [ -n "$line" ] || { printf 'skip %s (not in %s)\n' "$name" "$ENV_FILE"; continue; }
  put "/noyna/devnet/env/$name" "${line#*=}"
done
