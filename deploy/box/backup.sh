#!/usr/bin/env bash
# Daily backup to s3://$BACKUP_BUCKET/<date>/: the quote and snapshot archive (each file is
# named by its sha256, so the chain alone finds it), the room registry, and a dump of the
# indexer database. The database can also be rebuilt from the chain.
set -euo pipefail

BACKUP_BUCKET=${BACKUP_BUCKET:?}
DATA=${DATA_DIR:-/var/lib/noyna/data}
day=$(date -u +%F)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

tar -czf "$tmp/data.tar.gz" -C "$DATA" .
sudo -u postgres pg_dump --format=custom noyna >"$tmp/noyna.pgdump"
aws s3 cp --only-show-errors "$tmp/data.tar.gz" "s3://$BACKUP_BUCKET/$day/data.tar.gz"
aws s3 cp --only-show-errors "$tmp/noyna.pgdump" "s3://$BACKUP_BUCKET/$day/noyna.pgdump"
echo "backup $day: $(du -h "$tmp/data.tar.gz" | cut -f1) data, $(du -h "$tmp/noyna.pgdump" | cut -f1) db"
