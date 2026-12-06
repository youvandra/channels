#!/usr/bin/env bash
# Fetches DB-IP "IP to Country Lite" (CC BY 4.0, no key, new file each month) for the API's
# trade-link geofence. Keeps the current file when the download fails or looks wrong; the API
# reopens the file when it changes. Run by bootstrap.sh and weekly by noyna-geoip.timer.
set -euo pipefail

DEST=${GEOIP_DB:-/var/lib/noyna/geo/dbip-country-lite.mmdb}
install -d -o root -g noyna -m 0755 "$(dirname "$DEST")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# This month's file appears on the 1st; early on that day only last month's exists.
for month in "$(date -u +%Y-%m)" "$(date -u -d '-1 month' +%Y-%m)"; do
  url="https://download.db-ip.com/free/dbip-country-lite-$month.mmdb.gz"
  if curl -fsSL --max-time 120 "$url" -o "$tmp/db.gz" && gunzip -c "$tmp/db.gz" >"$tmp/db.mmdb"; then
    # A real database is several MB and ends with the MaxMind metadata marker.
    if [ "$(stat -c %s "$tmp/db.mmdb")" -gt 1000000 ] && grep -aq 'MaxMind.com' "$tmp/db.mmdb"; then
      if [ -f "$DEST" ] && cmp -s "$tmp/db.mmdb" "$DEST"; then
        echo "geoip $month: unchanged"
      else
        install -o root -g noyna -m 0644 "$tmp/db.mmdb" "$DEST.new" && mv -f "$DEST.new" "$DEST"
        echo "geoip $month: $(du -h "$DEST" | cut -f1) -> $DEST"
      fi
      exit 0
    fi
  fi
done
echo "geoip: download failed, keeping $( [ -f "$DEST" ] && echo the current file || echo no file)" >&2
[ -f "$DEST" ]
