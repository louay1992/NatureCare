// The rollback of 20261224050000 (docs/verification) removes everything the customer push added (its tables, functions,
// triggers and the minute job if the owner turned it on) and leaves the chain as it was before it: the same functions,
// tables and triggers, and the staff push untouched.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const root=path.resolve(__dirname,'..');
const shape=async db=>({
 functions:(await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.f),
 tables:(await db.query(`select schemaname||'.'||tablename t from pg_tables where schemaname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.t),
 triggers:(await db.query(`select tgrelid::regclass::text||'.'||tgname t from pg_trigger where not tgisinternal order by 1`)).rows.map(r=>r.t),
});

test('customer push | the rollback leaves the chain as it was before 20261224050000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const before=new PGlite(), after=new PGlite();
 t.after(()=>Promise.all([before.close(),after.close()]));
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 await bootstrap(before,{migrationFiles:all.filter(f=>f<'20261224050000')});
 await bootstrap(after,{migrationFiles:all.filter(f=>f<'20261224050001')});
 assert.notDeepEqual(await shape(after),await shape(before),'the migration added its objects');
 await after.exec(fs.readFileSync(path.join(root,'docs/verification/20261224050000-rollback.sql'),'utf8'));
 assert.deepEqual(await shape(after),await shape(before));
});
