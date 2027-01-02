// Run the checked-in recovery script against the ten actual migrations. Never
// connect to an external database or use the production migration journal.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { bootstrap } = require('./database-fixture.cjs');

test('N+1 rollback restores function definitions, permissions, table security and console access', async t => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  const dir = 'supabase/migrations/';
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const series = files.filter(f => /^20270102100[0-9]00_/.test(f));
  assert.equal(series.length, 10);
  await bootstrap(db, { availability: true, migrationFiles: files.filter(f => f < series[0]) });
  const rows = async sql => (await db.query(sql)).rows;
  const snapshot = async () => {
    await db.exec('reset role; set search_path=public,pg_catalog');
    const routines = await rows(`select p.oid::regprocedure::text signature, pg_get_functiondef(p.oid) ddl,
      p.proacl::text acl, p.proowner, p.prosecdef, p.proconfig
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where p.prokind='f' and n.nspname in ('public','naturecare_private') order by 1`);
    const tables = await rows(`select nspname,relname,relrowsecurity,relforcerowsecurity,relacl::text acl
      from pg_class join pg_namespace on relnamespace=pg_namespace.oid
      where nspname in ('public','naturecare_private') order by 1,2`);
    const sections = await rows('select * from naturecare_private.console_rpc_access order by rpc,section');
    return { routines, tables, sections };
  };
  const before = await snapshot();
  for (const file of series) await db.exec(fs.readFileSync(dir + file, 'utf8'));
  const after = await snapshot();
  assert.deepEqual(after.tables, before.tables);
  const known = new Map(before.routines.map(r => [r.signature,r]));
  const replaced = after.routines.filter(r => known.has(r.signature) && known.get(r.signature).ddl !== r.ddl);
  assert.equal(replaced.length, 18);
  assert.equal(after.routines.length, before.routines.length + 20);
  for (const r of replaced) {
    for (const key of ['acl','proowner','prosecdef']) assert.deepEqual(r[key], known.get(r.signature)[key], r.signature);
  }
  assert.equal(after.sections.length, before.sections.length + 3);
  assert.deepEqual(after.sections.filter(r => ['admin_captain_request_statuses','admin_marketers_by_phone'].includes(r.rpc))
    .map(r => [r.rpc,r.section,r.write_required]), [
      ['admin_captain_request_statuses','captain-requests',false],
      ['admin_captain_request_statuses','finance',false],
      ['admin_marketers_by_phone','staff',false],
    ]);
  await db.exec(fs.readFileSync('docs/verification/nplus1-batch-rollback.sql','utf8'));
  const restored = await snapshot();
  assert.deepEqual(restored.tables, before.tables);
  assert.deepEqual(restored.sections, before.sections);
  assert.equal(restored.routines.length, before.routines.length);
  for (const r of restored.routines) assert.deepEqual(r, known.get(r.signature), r.signature);
});
