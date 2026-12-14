#!/usr/bin/env bash
# Copies the data of the old database (the one Render used) into this server's. It replaces what is here.
# Run before real use, then start the API again: docker compose restart api
set -euo pipefail
cd "$(dirname "$0")"

# Typed at the prompt, so it is not saved in a file or in the shell's history.
read -rsp "Old database address (Render's MONGODB_URI): " OLD_URI; echo
read -rp "Name of the old database [test]: " OLD_DB; OLD_DB="${OLD_DB:-test}"
export OLD_URI OLD_DB

docker compose up -d --wait mongo
docker compose stop api
docker compose exec -T -e OLD_URI -e OLD_DB mongo sh -c '
  mongodump --quiet --uri="$OLD_URI" --db="$OLD_DB" --archive |
  mongorestore --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
    --archive --drop --nsFrom="$OLD_DB.*" --nsTo="school_erp.*"
'
docker compose up -d api
echo "copied"
