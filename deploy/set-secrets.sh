#!/usr/bin/env bash
# Asks for the passwords and keys (nothing shows while typing), saves them in api.env, restarts the API and tests email.
#   ssh -t root@SERVER bash /opt/educentrex/deploy/set-secrets.sh
set -euo pipefail
cd "$(dirname "$0")"
umask 077

ask() {
  local key="$1" label="$2" value
  read -rsp "$label (Enter = leave as it is): " value
  echo
  [ -n "$value" ] || return 0
  if [[ "$value" == *\'* ]]; then
    echo "  NOT saved: a single quote (') cannot be used"
    return 0
  fi
  # The value goes to awk through the environment, so any other character is kept exactly.
  KEY="$key" VALUE="$value" awk -v q="'" '
    index($0, ENVIRON["KEY"] "=") == 1 { print ENVIRON["KEY"] "=" q ENVIRON["VALUE"] q; next }
    { print }' api.env > api.env.new
  mv api.env.new api.env
  echo "  saved (${#value} characters)"
}

ask SUPER_ADMIN_PASSWORD "New admin password (8+, capital, small, number)"
ask SMTP_PASS "Mailbox password of support@"
ask TURNSTILE_SECRET_KEY "Turnstile secret key"

echo "Restarting the API..."
docker compose up -d --wait api

if grep -q "^SMTP_PASS=." api.env; then
  echo "Testing email..."
  docker compose exec -T api node dist/scripts/mailTest.js admin@alphatechnoit.com || true
fi
docker compose logs api --since 2m 2>&1 | grep -iE "super admin|password policy|superAdmin" | cut -c1-200 || true
