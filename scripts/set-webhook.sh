#!/usr/bin/env bash
# Points the Telegram bot at the deployed Edge Function.
# Usage: BOT_TOKEN=... WEBHOOK_SECRET=... PROJECT_REF=... ./scripts/set-webhook.sh
set -euo pipefail
: "${BOT_TOKEN:?}" "${WEBHOOK_SECRET:?}" "${PROJECT_REF:?}"

curl -sS "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
  --data-urlencode "url=https://${PROJECT_REF}.supabase.co/functions/v1/telegram-bot" \
  --data-urlencode "secret_token=${WEBHOOK_SECRET}" \
  --data-urlencode 'allowed_updates=["message","callback_query"]'
echo
curl -sS "https://api.telegram.org/bot${BOT_TOKEN}/getWebhookInfo"
echo
