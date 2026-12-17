#!/usr/bin/env bash
# Run once on the server. Makes .env and api.env with new random passwords and secrets; never overwrites them.
set -euo pipefail
cd "$(dirname "$0")"
umask 077

secret() { openssl rand -hex "$1"; }

if [ -e .env ]; then
  echo ".env exists, left as it is"
else
  cat > .env <<EOF
DOMAIN=educentrex.in
MONGO_ROOT_PASSWORD=$(secret 24)
MONGO_APP_PASSWORD=$(secret 24)
GOOGLE_CLIENT_ID=524625285438-uuvje4p8bpblvfn625l9afq65if0tqgg.apps.googleusercontent.com
TURNSTILE_SITE_KEY=0x4AAAAAAGtyznNjxjumDJXv
EOF
  echo ".env made"
fi

if [ -e api.env ]; then
  echo "api.env exists, left as it is"
else
  cat > api.env <<EOF
APP_NAME=EduCentrex
JWT_SECRET=$(secret 48)
REFRESH_TOKEN_SECRET=$(secret 48)

# ---- Fill these in yourself: nano api.env ----
# The first platform login, made when the API starts. Password: 8+ characters with upper and lower case, a number and a special character.
SUPER_ADMIN_NAME=Super Admin
SUPER_ADMIN_EMAIL=admin@alphatechnoit.com
SUPER_ADMIN_PASSWORD=
# Captcha secret key of the Turnstile widget. Empty = no captcha check.
TURNSTILE_SECRET_KEY=
# The key the staff mobile app sends (x-app-key) so that it needs no captcha; the same value as APP_CLIENT_KEY in school_mob_app/.env. Leave it
# empty until app versions that send it are out: from then on a sign-in with no Origin and no key is asked for the captcha.
APP_CLIENT_KEY=
# Email goes through our Hostinger mailbox: add its password in SMTP_PASS. SMTP_USER is a real mailbox (support@ is an alias of it). BREVO_API_KEY stays empty.
SMTP_FROM="EduCentrex <support@alphatechnoit.com>"
BREVO_API_KEY=
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=founder@alphatechnoit.com
SMTP_PASS=
# WhatsApp codes for the parent app. Without both, parents cannot sign in.
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
# Phone push: base64 of the Firebase Admin service-account key (docs/notifications.md > Phone push). Empty = no phone push.
FIREBASE_SERVICE_ACCOUNT_BASE64=
EOF
  echo "api.env made: fill in the empty values before starting"
fi
