# Customer lab

A real Supabase stack on this machine with the repository's own migrations and synthetic data, so a customer and a seller
can chat in two browsers over real private Realtime channels. For local tests only: no hosted project, no real secret or
person. Needs Docker, Node 22.18 or newer, `npm ci` in the root and in `apps/customer`, and about 2 GB of free memory.

```bash
scripts/customer-lab/up.sh [--customer <dist>] [--seller <dist>]   # fresh data each time, prints one JSON line
node scripts/customer-lab/check.cjs [--family team|chat]           # joins, refusals, latency (once a minute at most)
scripts/customer-lab/down.sh [--purge]                             # --purge also drops the cached databases
```

- Customer app and API `http://127.0.0.1:8790`, seller's app and API `:8791`, API again `:54321`, PostgreSQL `:54329`
  (`postgres` / `nclab`). Codes are always `123456`; staff sign in with the phone in the JSON and `lab-only-password`.
- `POST /__lab/session {"who":"layla"}` answers a real Auth session for anyone named in the JSON (`/__lab/state`).
- Web builds, each with `npx expo export --platform web --clear --output-dir <dist>` in its app folder:
  - customer: `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:8790 EXPO_PUBLIC_SUPABASE_ANON_KEY=<key> EXPO_PUBLIC_STORE_ENV=local`
  - seller: `EXPO_PUBLIC_ACCEPTANCE_LOCAL=1 EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_KEY=<key>`
- The migrations on `origin/main` are cached as a Docker image; newer files are applied on top at every change of them.
  The customer chat's switch is turned on here once its migration exists. `--rebuild` starts from nothing.

**Real:** PostgreSQL 17 with Supabase's roles, pg_cron, pg_net and vault; the whole migration chain, applied as `postgres`;
Realtime (database broadcasts, policies on `realtime.messages`); PostgREST; Auth (sessions, refresh, codes); Storage; the
handlers of `customer-auth` and `marketer-otp`.

**Emulated:** the hosted gateway (`gateway.cjs`), which also runs those two handlers in Node instead of Deno; other Edge
Functions answer 404. The products' pictures are drawings served from `/fixtures/`. Containers have no way out, so
push and scheduled HTTP calls fail quietly. The company is the one `scripts/customer-store-local.cjs` seeds.
