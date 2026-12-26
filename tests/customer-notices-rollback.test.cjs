// The rollback of 20261227105000 (docs/verification) removes the notification centre and nothing else: functions with the
// same bodies, tables, indexes and triggers as before it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const root=path.resolve(__dirname,'..');
const shape=async db=>({
 functions:(await db.query(`select p.oid::regprocedure::text f, md5(pg_get_functiondef(p.oid)) d from pg_proc p
   join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private') and p.prokind='f' order by 1`)).rows,
 tables:(await db.query(`select schemaname||'.'||tablename t from pg_tables where schemaname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.t),
 triggers:(await db.query(`select tgrelid::regclass::text||'.'||tgname t from pg_trigger where not tgisinternal order by 1`)).rows.map(r=>r.t),
 indexes:(await db.query(`select indexrelid::regclass::text i from pg_index i join pg_class c on c.oid=i.indrelid
   join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.i),
});

test('customer notices | the rollback leaves the chain as it was before 20261227105000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 const file=all.find(f=>f.startsWith('20261227105000'));
 await bootstrap(db,{migrationFiles:all.filter(f=>f<file)});
 const before=await shape(db);
 await db.exec('begin');await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8'));await db.exec('commit');
 assert.notDeepEqual(await shape(db),before,'the migration added its objects');
 await db.exec(fs.readFileSync(path.join(root,'docs/verification/20261227105000-rollback.sql'),'utf8'));
 assert.deepEqual(await shape(db),before);
});
