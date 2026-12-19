// Builds the real migration chain on a private local PostgreSQL for the offer-engine benchmark
// (docs/offer-engine-performance.ar.md). Synthetic data only; it refuses any host that is not a local socket directory.
//   PERF_PGHOST=/var/tmp/naturecare-perf-pg PERF_PGPORT=55621 node scripts/perf/catalogue-chain.cjs <db> [first migration to leave out]
// Then seed it: psql -h $PERF_PGHOST -p $PERF_PGPORT -d <db> -v n=2000 -f scripts/perf/catalogue-seed.sql
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { bootstrap } = require('../../tests/database-fixture.cjs');

const host = process.env.PERF_PGHOST || '/var/tmp/naturecare-perf-pg';
const port = Number(process.env.PERF_PGPORT || 55621);
if (!path.isAbsolute(host)) throw new Error('PERF_PGHOST must be the socket directory of a private local cluster');
const local = (database) => new Client({ host, port, user: 'postgres', database });

(async () => {
  const [name = 'chain', stop] = process.argv.slice(2);
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error('database name: lower-case letters, digits and _');
  const admin = local('postgres');
  await admin.connect();
  await admin.query(`drop database if exists ${name}`);
  await admin.query(`create database ${name}`);
  await admin.end();
  const db = local(name);
  await db.connect();
  let files = fs.readdirSync(path.join(__dirname, '../../supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  if (stop) files = files.filter((f) => f < stop);
  const started = Date.now();
  // Roles belong to the cluster, so the second database on it finds them already there.
  const tolerant = (sql) => sql.replace(/create role (\w+)( bypassrls)?;/g,
    (all) => `do $r$ begin ${all} exception when duplicate_object then null; end $r$;`);
  await bootstrap({ exec: (sql) => db.query(tolerant(sql)), query: (sql, args) => db.query(sql, args) }, { migrationFiles: files });
  console.log('migrations', files.length, 'last', files.at(-1), 'ms', Date.now() - started);
  await db.end();
})().catch((error) => { console.error(error.message); process.exit(1); });
