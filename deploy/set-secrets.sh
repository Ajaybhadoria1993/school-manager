#!/usr/bin/env bash
# Asks for the passwords and keys (nothing shows while typing), saves them in api.env, restarts the API and tests email.
#   ssh -t root@SERVER bash /opt/educentrex/deploy/set-secrets.sh
set -euo pipefail
cd "$(dirname "$0")"
umask 077

# Says what is wrong with a value, or nothing when it is fine.
check() {
  case "$1" in
    SUPER_ADMIN_PASSWORD)
      # The same rule as the app's: PASSWORD_POLICY_REGEX in backend/src/utils/authUtils.ts. The 72 limit is in BYTES (bcrypt cuts a longer
      # password), so a letter outside English counts 2 to 4: `wc -c` counts bytes, ${#2} counts characters.
      [[ ${#2} -ge 8 && $(printf %s "$2" | wc -c) -le 72 && "$2" =~ [a-z] && "$2" =~ [A-Z] && "$2" =~ [0-9] && "$2" =~ [^A-Za-z0-9_[:space:]] ]] ||
        echo "needs 8 or more characters (at most 72 bytes) with a capital, a small letter, a number and a special character like @ # ! \$"
      ;;
    TURNSTILE_SECRET_KEY)
      if printf 'secret=%s&response=check' "$2" | curl -s -m 20 --data @- https://challenges.cloudflare.com/turnstile/v0/siteverify | grep -q invalid-input-secret; then
        echo "Cloudflare does not know this secret key (${#2} characters; it is usually 35: was it pasted twice?)"
      fi
      ;;
  esac
}

ask() {
  local key="$1" label="$2" value
  read -rsp "$label (Enter = leave as it is): " value
  echo
  [ -n "$value" ] || return 0
  if [[ "$value" == *\'* ]]; then
    echo "  NOT saved: a single quote (') cannot be used"
    return 0
  fi
  local problem
  problem="$(check "$key" "$value")"
  if [ -n "$problem" ]; then
    echo "  NOT saved: $problem"
    ask "$key" "$label"
    return 0
  fi
  # The value goes to awk through the environment, so any other character is kept exactly.
  KEY="$key" VALUE="$value" awk -v q="'" '
    index($0, ENVIRON["KEY"] "=") == 1 { print ENVIRON["KEY"] "=" q ENVIRON["VALUE"] q; next }
    { print }' api.env > api.env.new
  mv api.env.new api.env
  echo "  saved (${#value} characters)"
}

ask SUPER_ADMIN_PASSWORD "New admin password (8+, with a capital, small letter, number and @ # ! etc.)"
ask SMTP_PASS "Mailbox password of founder@"
ask TURNSTILE_SECRET_KEY "Turnstile secret key"

echo "Restarting the API..."
docker compose up -d --wait api

if grep -q "^SMTP_PASS=." api.env; then
  echo "Testing email..."
  docker compose exec -T api node dist/scripts/mailTest.js admin@alphatechnoit.com || true
fi
docker compose logs api --since 2m 2>&1 | grep -iE "super admin|password policy|superAdmin" | cut -c1-200 || true
