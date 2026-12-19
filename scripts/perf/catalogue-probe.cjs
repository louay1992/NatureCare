// Times the catalogue RPCs as their real roles on a private local PostgreSQL seeded by catalogue-seed.sql
// (docs/offer-engine-performance.ar.md). Synthetic data only; it refuses any host that is not a local socket directory.
//   PERF_PGHOST=/var/tmp/naturecare-perf-pg PERF_PGPORT=55621 node scripts/perf/catalogue-probe.cjs <db> [runs=5] [out.json] [only=M,C,...]
// The cluster needs track_functions=all and pg_stat_statements in shared_preload_libraries for the call counts.
// Each case runs in its own transaction and is rolled back; it prints the median, the bytes and the busiest functions.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { Client } = require('pg');

const host = process.env.PERF_PGHOST || '/var/tmp/naturecare-perf-pg';
const port = Number(process.env.PERF_PGPORT || 55621);
if (!path.isAbsolute(host)) throw new Error('PERF_PGHOST must be the socket directory of a private local cluster');

// The same ids catalogue-seed.sql gives its synthetic accounts (md5 of a label).
const u = (t) => crypto.createHash('md5').update(t).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const who = {
  admin: { uid: u('admin'), email: 'admin@load.test' },
  marketer: { uid: u('mu1'), email: 'm1@load.test' },
  supervisor: { uid: u('supu2'), email: 'sup2@load.test' },
  captain: { uid: u('capu1'), email: 'cap1@load.test' },
};
async function asRole(c, role) {
  if (role === 'anon') {
    await c.query('set local role anon');
    await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role: 'anon' })]);
    return;
  }
  const w = who[role];
  const at = Math.floor(Date.now() / 1000) - 60;
  await c.query('set local role authenticated');
  await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ email: w.email, sub: w.uid, role: 'authenticated',
    aal: 'aal2', iat: at, session_id: w.uid, amr: [{ method: 'password', timestamp: at }] })]);
}

const CASES = [
  { key: 'M', name: 'commerce_catalog', role: 'marketer', sql: 'select commerce_catalog()::text' },
  { key: 'S', name: 'supervisor_storefront_catalog', role: 'supervisor', sql: 'select supervisor_storefront_catalog()::text' },
  { key: 'C', name: 'captain_catalog(null)', role: 'captain', sql: 'select captain_catalog(null)::text' },
  { key: 'A', name: 'admin_catalogue', role: 'admin', sql: 'select admin_catalogue()::text' },
  { key: 'P', name: 'personal_order_context(null)', role: 'marketer', sql: 'select personal_order_context(null)::text' },
  // The product is picked as postgres before the role switch: marketers cannot read the products table directly.
  { key: 'F', name: 'marketer_save_profit', role: 'marketer', sql: 'select marketer_save_profit($1, 1000)::text',
    pick: `select p.id from products p where p.active and p.app_published and p.family_id is null
      and not exists(select from product_offers f where p.id = any(f.product_ids)) order by p.name limit 1` },
];
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

(async () => {
  const [db, runsArg, outFile, only] = process.argv.slice(2);
  if (!db) throw new Error('usage: catalogue-probe.cjs <db> [runs] [out.json] [only]');
  const runs = Number(runsArg || 5);
  const c = new Client({ host, port, user: 'postgres', database: db });
  await c.connect();
  const out = [];
  for (const cs of CASES.filter((x) => !only || only.split(',').includes(x.key))) {
    const rec = { name: cs.name, role: cs.role };
    try {
      await c.query('select pg_stat_reset()');
      const times = [];
      let text = '';
      for (let i = 0; i < runs; i++) {
        await c.query('begin');
        const args = cs.pick ? [(await c.query(cs.pick)).rows[0].id] : [];
        await asRole(c, cs.role);
        const t0 = process.hrtime.bigint();
        const r = await c.query(cs.sql, args);
        times.push(Number(process.hrtime.bigint() - t0) / 1e6);
        await c.query('rollback');
        text = String(Object.values(r.rows[0] || {})[0] ?? '');
      }
      Object.assign(rec, { ms_median: +median(times).toFixed(1), ms: times.map((t) => +t.toFixed(1)),
        bytes: Buffer.byteLength(text), gzip: zlib.gzipSync(text).length,
        sha256: crypto.createHash('sha256').update(text).digest('hex') });
      await new Promise((r) => setTimeout(r, 1200));
      await c.query('select pg_stat_force_next_flush()');
      await c.query('select pg_stat_clear_snapshot()');
      const f = await c.query(`select schemaname||'.'||funcname f, calls, self_time from pg_stat_user_functions
        where funcname in ('offer_used','offer_covers','offer_covers_before_customer_app','offer_for','free_offer_for','multibuy_for',
          'delivery_offer_for','offer_map','product_issues','marketer_ceiling') or self_time > 50 order by self_time desc`);
      rec.functions = f.rows.map((r) => ({ f: r.f, calls: Number(r.calls) / runs, self_ms: +(r.self_time / runs).toFixed(1) }));
    } catch (error) {
      await c.query('rollback').catch(() => {});
      rec.error = error.message;
    }
    out.push(rec);
    console.log(rec.name.padEnd(32), rec.error ? 'ERROR ' + rec.error
      : `median ${rec.ms_median} ms ${JSON.stringify(rec.ms)} ${rec.bytes} B (gzip ${rec.gzip}) ` +
        (rec.functions || []).slice(0, 5).map((x) => `${x.f.replace('naturecare_private.', '')} ${x.calls}x ${x.self_ms}ms`).join(', '));
  }
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  await c.end();
})().catch((error) => { console.error(error.message); process.exit(1); });
