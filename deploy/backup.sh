#!/usr/bin/env bash
# A compressed copy of the database. Run from cron (README.md): `backup.sh` once a day, kept for 14 days, and `backup.sh hourly` every hour,
# kept for 2 days in the folder "hourly" (so pull-backup.ps1 copies only the daily ones).
# These copies are on the same server. A copy also goes to R2 when the app has R2 settings, and pull-backup.ps1 copies them
# to the owner's computer.
set -euo pipefail
dir="${BACKUP_DIR:-/var/backups/educentrex}"
in_r2=""
keep_minutes=$((14 * 24 * 60))
case "${1:-}" in
  "") ;;
  hourly) dir="$dir/hourly"; in_r2="hourly/"; keep_minutes=$((2 * 24 * 60)) ;;
  *) echo "usage: backup.sh [hourly]" >&2; exit 2 ;;
esac
mkdir -p "$dir"
chmod 700 "$dir"
file="$dir/school_erp-$(date +%F-%H%M).archive.gz"
trap 'rm -f "$file.part"' EXIT

# The database container is the one holding the data, whoever started it (docker compose here, or Coolify).
mongo="$(docker ps -q --filter volume=educentrex_mongo_data)"
[ -n "$mongo" ] || { echo "the database is not running" >&2; exit 1; }
docker exec "$mongo" sh -c 'mongodump --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db school_erp --archive --gzip' > "$file.part"
gzip -t "$file.part"
mv "$file.part" "$file"
# Old ones go only after a new one is safely there.
find "$dir" -maxdepth 1 -name 'school_erp-*.archive.gz' -mmin "+$keep_minutes" -delete
echo "saved $file"

# The API container of the same app holds the R2 settings, so it does the upload.
app="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$mongo")"
api="$(docker ps -q --filter "label=com.docker.compose.project=$app" --filter label=com.docker.compose.service=api)"
if [ -n "$api" ] && docker exec "$api" sh -c '[ -n "$R2_BUCKET" ]'; then
  docker exec -i "$api" node dist/scripts/uploadBackup.js "$in_r2$(basename "$file")" < "$file"
  touch "$dir/.in-r2" # backup-watch.sh reads when the last copy reached R2
else
  echo "no copy in R2: the app is not running or has no R2 settings"
fi
