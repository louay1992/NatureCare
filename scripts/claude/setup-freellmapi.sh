#!/bin/bash
# Installs FreeLLMAPI (MIT), a local router over the free tiers of many language model providers. Run it when needed:
#   bash scripts/claude/setup-freellmapi.sh
#
# It builds the reviewed commit outside the repository, runs no package install script, listens on 127.0.0.1 only and
# adds an MCP server for this project alone. Running it again keeps the keys and settings. What it is sent goes to free
# providers that may keep it or train on it. Rules of use: CLAUDE.md, "FreeLLMAPI".
set -euo pipefail
umask 077

COMMIT=15047c404699609efc00ff5778c3d184c50606c2 # v0.16.93
PORT=3001

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
BASE=$HOME/.local/share/naturecare-tools/freellmapi
RUN=$BASE/nc-freellmapi
mkdir -p "$BASE/home"

if [ "$(cat "$BASE/app/COMMIT" 2>/dev/null)" != "$COMMIT" ]; then
  BUILD=$(mktemp -d "$BASE/build.XXXXXX")
  trap 'rm -rf "$BUILD"' EXIT
  git -C "$BUILD" init -q
  git -C "$BUILD" fetch -q --depth 1 https://github.com/tashfeenahmed/freellmapi "$COMMIT"
  git -C "$BUILD" checkout -q "$COMMIT"
  (cd "$BUILD" && npm ci --ignore-scripts --no-audit --no-fund && npm run build &&
    npm prune --omit=dev --ignore-scripts --no-audit --no-fund) > "$BASE/build.log" 2>&1 ||
    { tail -30 "$BASE/build.log" >&2; exit 1; }
  rm -rf "$BUILD/.git"
  echo "$COMMIT" > "$BUILD/COMMIT"
  if [ -x "$RUN" ]; then "$RUN" stop; fi
  rm -rf "$BASE/app"
  mv "$BUILD" "$BASE/app"
fi

# The encryption key of the saved provider keys is made once: without it they cannot be read again.
if [ ! -f "$BASE/env" ]; then
  cat > "$BASE/env" <<ENV
ENCRYPTION_KEY=$(node -p 'crypto.randomBytes(32).toString("hex")')
PORT=$PORT
HOST=127.0.0.1
ALLOWED_HOSTS=localhost
FREEAPI_DB_PATH=$BASE/data/freellmapi.db
FREELLMAPI_UPDATE_CHECK=off
REQUEST_ANALYTICS_LOG_CLIENT=false
ENV
fi

cat > "$RUN" <<'HELPER'
#!/bin/bash
# FreeLLMAPI helper, written by NatureCare's scripts/claude/setup-freellmapi.sh.
# usage: nc-freellmapi start | stop | status | ask "<text without private data>" [model] | mcp
set -euo pipefail
umask 077
BASE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
URL=http://127.0.0.1:$(sed -n 's/^PORT=//p' "$BASE/env")

# A clean environment and a home of its own: no session secret reaches it, and it cannot change Claude Code's settings.
clean() {
  env -i HOME="$BASE/home" PATH="$PATH" HTTPS_PROXY="${HTTPS_PROXY:-}" NO_PROXY="${NO_PROXY:-}" \
    ${NODE_EXTRA_CA_CERTS:+NODE_EXTRA_CA_CERTS="$NODE_EXTRA_CA_CERTS"} "$@"
}
up() { curl -s -o /dev/null -m 3 --noproxy '*' "$URL/"; }
key() {
  node --no-warnings -e 'const { DatabaseSync } = require("node:sqlite")
    const db = new DatabaseSync(process.argv[1], { readOnly: true })
    process.stdout.write(db.prepare("SELECT value FROM settings WHERE key = ?").get("unified_api_key").value)' \
    "$BASE/data/freellmapi.db"
}
start() {
  if up; then return; fi
  clean NODE_ENV=production FREEAPI_ENV_PATH="$BASE/env" \
    setsid bash -c 'echo $$ > "$1"; exec node "$2"' _ "$BASE/server.pid" "$BASE/app/server/dist/index.js" \
    > "$BASE/server.log" 2>&1 < /dev/null &
  for _ in $(seq 1 30); do if up; then return; fi; sleep 1; done
  echo "FreeLLMAPI did not start: $BASE/server.log" >&2
  return 1
}
stop() {
  local pid
  pid=$(cat "$BASE/server.pid" 2>/dev/null) || return 0
  if grep -qz "$BASE/app/server/dist/index.js" "/proc/$pid/cmdline" 2>/dev/null; then
    kill "$pid"
    for _ in $(seq 1 10); do if ! up; then break; fi; sleep 1; done
  fi
  rm -f "$BASE/server.pid"
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  status) if up; then echo "running on $URL"; else echo "stopped"; exit 1; fi ;;
  ask)
    start
    KEY=$(key) node -e 'const [url, content, model = "auto"] = process.argv.slice(1)
      fetch(`${url}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.KEY}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content }] }),
      }).then(async response => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.error?.message ?? `HTTP ${response.status}`)
        console.log(body.choices[0].message.content)
        console.error(`[${response.headers.get("x-routed-via")}]`)
      }).catch(error => { console.error(error.message); process.exitCode = 1 })' "$URL" "${@:2}"
    ;;
  mcp)
    start >&2
    clean FREELLMAPI_URL="$URL" FREELLMAPI_API_KEY="$(key)" FREELLMAPI_NO_BROWSER=1 node "$BASE/app/cli/dist/index.js" mcp
    ;;
  *) sed -n 3p "$0" >&2; exit 2 ;;
esac
HELPER
chmod 700 "$RUN"
"$RUN" start

# The first account closes the open sign-up, and its session turns on the router's own MCP, which is off by default.
if [ ! -f "$BASE/dashboard-login" ]; then
  BASE="$BASE" URL="http://127.0.0.1:$PORT" node -e 'const fs = require("node:fs")
    const { BASE, URL } = process.env
    const send = async (path, method, body, token) => {
      const response = await fetch(URL + path, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${await response.text()}`)
      return response.json()
    }
    const login = { email: "owner@naturecare.local", password: crypto.randomBytes(18).toString("base64url") }
    send("/api/auth/setup", "POST", login)
      .then(({ token }) => {
        fs.writeFileSync(`${BASE}/dashboard-login`, `${login.email}\n${login.password}\n`, { mode: 0o600 })
        return send("/api/settings/enable-mcp", "PUT", { enabled: true }, token)
      })
      .catch(error => { console.error(error.message); process.exitCode = 1 })'
fi

if command -v claude > /dev/null; then
  cd "$ROOT"
  claude mcp get freellmapi > /dev/null 2>&1 || claude mcp add freellmapi -s local -- "$RUN" mcp > /dev/null
fi

echo "FreeLLMAPI is ready on http://127.0.0.1:$PORT. Helper: $RUN. Its MCP tools load in the next session."
