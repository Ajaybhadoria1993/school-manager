#!/usr/bin/env bash
# A compressed copy of the database, kept for 14 days. Run daily from cron (README.md).
# These copies are on the same server: also copy them somewhere else, or losing the server loses them.
set -euo pipefail
cd "$(dirname "$0")"
dir="${BACKUP_DIR:-/var/backups/educentrex}"
mkdir -p "$dir"
chmod 700 "$dir"
file="$dir/school_erp-$(date +%F-%H%M).archive.gz"

docker compose exec -T mongo sh -c 'mongodump --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db school_erp --archive --gzip' > "$file.part"
mv "$file.part" "$file"
find "$dir" -name 'school_erp-*.archive.gz' -mtime +14 -delete
echo "saved $file"
