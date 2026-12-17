#!/usr/bin/env bash
# One new PostgreSQL 17 cluster for each suite, including both suites in
# commerce-validation's concurrency job. No shared server, ports or roles.
set -euo pipefail
db=${1:?database name}
shift
[[ $db =~ ^[a-z][a-z0-9_]{0,62}$ && $# -gt 0 ]] || exit 2
bin=${NC_PG17_BIN:-/usr/lib/postgresql/17/bin}
if [[ ! -x "$bin/postgres" && ${GITHUB_ACTIONS:-} == true && -z ${NC_PG17_BIN:-} ]]; then
  bash "$(dirname "$0")/runner-tools.sh" postgres
fi
"$bin/postgres" --version | grep -E '^postgres \(PostgreSQL\) 17\.'
umask 077
dir=$(mktemp -d "${RUNNER_TEMP:-/tmp}/nc-pg17.XXXXXXXX")
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$dir/data" -w -t 25 stop -m fast >/dev/null || return 1
  fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
# The runner is disposable. Each suite connects only to its own loopback
# listener using an ephemeral password. Never use a caller's database URL.
openssl rand -hex 24 >"$dir/password"
"$bin/initdb" -D "$dir/data" -U postgres --locale=C.UTF-8 -E UTF8 \
  --auth-host=scram-sha-256 --auth-local=peer --pwfile="$dir/password" >/dev/null
port=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
"$bin/pg_ctl" -D "$dir/data" -l "$dir/service.log" -w -t 30 \
  -o "-h 127.0.0.1 -p $port -c unix_socket_directories=''" start >/dev/null
base="postgresql://postgres:$(cat "$dir/password")@127.0.0.1:$port"
PG_TEST_URL="$base/postgres" node - "$db" <<'NODE'
const { Client } = require('pg');
(async () => {
  const client = new Client({ connectionString: process.env.PG_TEST_URL });
  await client.connect();
  try {
    const { rows } = await client.query('show server_version_num');
    if (Math.floor(Number(rows[0].server_version_num) / 10000) !== 17) throw Error('PostgreSQL 17 required');
    await client.query('CREATE DATABASE "' + process.argv[2] + '"');
  } finally { await client.end(); }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
NODE
PG_TEST_URL="$base/$db" OWNER_TEST_URL="$base/$db" "$@"
