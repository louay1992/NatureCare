// The rollback of the customer chat (docs/verification/customer-chat-rollback.sql) undoes 20261225151000,
// 20261225150500 and 20261225150000 and leaves the chain as it was before them: the same functions with the same bodies
// (live_topic_allowed and customer_push_claim among them), tables, columns, constraints, indexes and triggers. The
// chain here holds no rows; what the rollback deletes when it does is listed in its own header.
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
 columns:(await db.query(`select table_name||'.'||column_name||' '||data_type||' '||is_nullable c from information_schema.columns
   where table_schema='naturecare_private' and table_name in ('customer_push_outbox','marketer_notices','leader_notices') order by 1`)).rows.map(r=>r.c),
 constraints:(await db.query(`select conrelid::regclass::text||' '||conname||' '||pg_get_constraintdef(oid) c from pg_constraint
   where conrelid in ('naturecare_private.customer_push_outbox'::regclass,'naturecare_private.marketer_notices'::regclass) order by 1`)).rows.map(r=>r.c),
 triggers:(await db.query(`select tgrelid::regclass::text||'.'||tgname t from pg_trigger where not tgisinternal order by 1`)).rows.map(r=>r.t),
 indexes:(await db.query(`select indexrelid::regclass::text i from pg_index i join pg_class c on c.oid=i.indrelid
   join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.i),
});

test('customer chat | the rollback leaves the chain as it was before 20261225150000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const before=new PGlite(), after=new PGlite();
 t.after(()=>Promise.all([before.close(),after.close()]));
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 await bootstrap(before,{migrationFiles:all.filter(f=>f<'20261225150000')});
 await bootstrap(after,{migrationFiles:all.filter(f=>f<'20261225151001')});
 assert.notDeepEqual(await shape(after),await shape(before),'the migrations added their objects');
 await after.exec(fs.readFileSync(path.join(root,'docs/verification/customer-chat-rollback.sql'),'utf8'));
 assert.deepEqual(await shape(after),await shape(before));
});
