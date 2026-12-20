#!/usr/bin/env bash
# A compressed copy of the database, kept for 14 days. Run daily from cron (README.md).
# These copies are on the same server. A copy also goes to R2 when the app has R2 settings, and pull-backup.ps1 copies them
# to the owner's computer.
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

# The API container of the same app holds the R2 settings, so it does the upload.
app="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$mongo")"
api="$(docker ps -q --filter "label=com.docker.compose.project=$app" --filter label=com.docker.compose.service=api)"
if [ -n "$api" ] && docker exec "$api" sh -c '[ -n "$R2_BUCKET" ]'; then
  docker exec -i "$api" node dist/scripts/uploadBackup.js "$(basename "$file")" < "$file"
else
  echo "no copy in R2: the app is not running or has no R2 settings"
fi
