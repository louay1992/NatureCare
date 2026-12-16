#!/usr/bin/env bash
# The web export for the isolated local server (scripts/customer-store-local.cjs): no hosted server, orders closed.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8787}"
EXPO_PUBLIC_STORE_ENV=local EXPO_PUBLIC_SUPABASE_URL="http://127.0.0.1:${PORT}" EXPO_PUBLIC_SUPABASE_ANON_KEY=local-anon \
  EXPO_PUBLIC_ORDERS_OPEN=0 npx expo export --platform web --output-dir dist --clear
node scripts/finish-web.cjs dist
