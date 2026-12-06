#!/usr/bin/env bash
# Renders scripts/og/landing.html to apps/web/public/og.png (1200x630) with headless Chrome.
set -euo pipefail
cd "$(dirname "$0")/../.."
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --virtual-time-budget=3000 --allow-file-access-from-files \
  --screenshot="$PWD/apps/web/public/og.png" "file://$PWD/scripts/og/landing.html" 2>/dev/null
file apps/web/public/og.png
