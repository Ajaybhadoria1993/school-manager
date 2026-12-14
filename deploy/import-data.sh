#!/usr/bin/env bash
# Copies the data of the old database (the one Render used) into this server's. It replaces what is here.
# Run before real use. The API is stopped while it copies and started again after.
set -euo pipefail
# The containers are found by what they are, whoever started them (Coolify, or docker compose).
mongo="$(docker ps -q --filter volume=educentrex_mongo_data)"
api="$(docker ps -aq --filter name='^api-' --filter name='^educentrex-api-')"
[ -n "$mongo" ] && [ -n "$api" ] || { echo "the app is not running" >&2; exit 1; }

# Typed at the prompt, so it is not saved in a file or in the shell's history.
read -rsp "Old database address (Render's MONGODB_URI): " OLD_URI; echo
read -rp "Name of the old database [test]: " OLD_DB; OLD_DB="${OLD_DB:-test}"
export OLD_URI OLD_DB

docker stop $api >/dev/null
trap 'docker start $api >/dev/null' EXIT
docker exec -e OLD_URI -e OLD_DB "$mongo" sh -c '
  mongodump --quiet --uri="$OLD_URI" --db="$OLD_DB" --archive |
  mongorestore --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
    --archive --drop --nsFrom="$OLD_DB.*" --nsTo="school_erp.*"
'
echo "copied"
