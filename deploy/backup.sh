#!/usr/bin/env bash
# A compressed copy of the database, kept for 14 days. Run daily from cron (README.md).
# These copies are on the same server; pull-backup.ps1 copies them to the owner's computer.
set -euo pipefail
dir="${BACKUP_DIR:-/var/backups/educentrex}"
mkdir -p "$dir"
chmod 700 "$dir"
file="$dir/school_erp-$(date +%F-%H%M).archive.gz"

# The database container is the one holding the data, whoever started it (docker compose here, or Coolify).
mongo="$(docker ps -q --filter volume=educentrex_mongo_data)"
[ -n "$mongo" ] || { echo "the database is not running" >&2; exit 1; }
docker exec "$mongo" sh -c 'mongodump --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db school_erp --archive --gzip' > "$file.part"
mv "$file.part" "$file"
find "$dir" -name 'school_erp-*.archive.gz' -mtime +14 -delete
echo "saved $file"
