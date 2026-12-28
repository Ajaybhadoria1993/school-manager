#!/usr/bin/env bash
# Emails the owner when the database backups have stopped, and once more when they are back. Run every hour from cron, a while after
# backup.sh (README.md). It looks at what is really there, so it also notices when cron did not run backup.sh at all.
#   backup-watch.sh          look, and write when something is wrong
#   backup-watch.sh test     send a test email, to see that it arrives
# The email goes through the live app's own email settings, to BACKUP_ALERT_EMAIL, or else to the super admin. While the app is down
# nothing can be sent: it is tried again the next hour. A server that is off altogether cannot write to anyone.
set -euo pipefail
dir="${BACKUP_DIR:-/var/backups/educentrex}"
state="$dir/.alert-sent" # there while a problem is known; its age says when the owner was last told

send() { # subject, text
  local mongo app api
  mongo="$(docker ps -q --filter volume=educentrex_mongo_data)"
  if [ -n "$mongo" ]; then
    app="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$mongo")"
    api="$(docker ps -q --filter "label=com.docker.compose.project=$app" --filter label=com.docker.compose.service=api)"
  else
    # The database is down: the app that can write is found by the name Coolify gives it (the test server's begins with "test-").
    api="$(docker ps -q --filter 'name=^api-' | head -n 1)"
  fi
  [ -n "$api" ] || { echo "$(date '+%F %H:%M') email not sent: the app is not running" >&2; return 1; }
  docker exec -i -e ALERT_TO="${BACKUP_ALERT_EMAIL:-}" -e ALERT_SUBJECT="$1" -e ALERT_TEXT="$2" "$api" node - <<'JS'
const { env } = require("/app/dist/config/env");
const { sendEmail } = require("/app/dist/utils/email");
const { escapeHtml, renderEmailLayout } = require("/app/dist/templates/layout");
const { ALERT_TO, ALERT_SUBJECT: subject, ALERT_TEXT: text } = process.env;
const bodyHtml = text.split("\n").filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join("");
sendEmail({ to: ALERT_TO || process.env.SUPER_ADMIN_EMAIL, subject: `${env.appName}: ${subject}`, html: renderEmailLayout({ preheader: subject, heading: subject, bodyHtml }), text })
  .then(({ delivered }) => process.exit(delivered ? 0 : 1), () => process.exit(1));
JS
}

if [ "${1:-}" = test ]; then
  send "backup alert test" "This is a test. If the database backups ever stop, an email like this one will tell you." && echo "test email sent"
  exit
fi

older_than() { # minutes, file: true when it is older, or not there
  [ -z "$2" ] || [ ! -e "$2" ] || [ -n "$(find "$2" -mmin "+$1")" ]
}
newest() { find "$1" -maxdepth 1 -name 'school_erp-*.archive.gz' 2>/dev/null | sort | tail -n 1; }

# One missed hour can be a deploy; two are a problem.
problems=""
older_than 130 "$(newest "$dir/hourly")" && problems+="The hourly backup has stopped: no new one for more than 2 hours."$'\n'
older_than 1560 "$(newest "$dir")" && problems+="The daily backup has stopped: no new one for more than a day."$'\n'
older_than 130 "$dir/hourly/.in-r2" && problems+="Backups no longer reach Cloudflare R2: no copy for more than 2 hours."$'\n'

if [ -n "$problems" ]; then
  echo "$(date '+%F %H:%M') $problems"
  # Told at once, then once a day while it lasts.
  if older_than 1430 "$state"; then
    send "database backup problem" "$problems"$'\n'"The website keeps working, but if the server fails now, newer data can be lost. What went wrong: /var/log/educentrex-backup.log on the server." && touch "$state"
  fi
elif [ -e "$state" ]; then
  send "database backups work again" "The hourly backup, the daily backup and the copy in Cloudflare R2 are all up to date again." && rm "$state"
fi
