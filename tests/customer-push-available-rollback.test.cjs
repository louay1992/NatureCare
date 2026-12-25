// The rollback of 20261224050500 (docs/verification) re-creates customer_push_status and customer_save_push_subscription
// exactly as 20261224050000 defined them, with their grants, and leaves every other function as it was.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const root=path.resolve(__dirname,'..');
const fns=['public.customer_push_status(text)','public.customer_save_push_subscription(text,text,text,text)','public.customer_remove_push_subscription(text)'];
const shape=async db=>({
 defs:Object.fromEntries(await Promise.all(fns.map(async f=>[f,(await db.query('select pg_get_functiondef($1::regprocedure) d',[f])).rows[0].d]))),
 grants:(await db.query(`select p.oid::regprocedure::text f,coalesce(p.proacl::text,'') acl from pg_proc p where p.oid=any($1::regprocedure[]) order by 1`,[fns])).rows,
 functions:(await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','naturecare_private') order by 1`)).rows.map(r=>r.f),
});

test('customer push | the rollback of the gate restores both functions from 20261224050000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const before=new PGlite(), after=new PGlite();
 t.after(()=>Promise.all([before.close(),after.close()]));
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 await bootstrap(before,{migrationFiles:all.filter(f=>f<'20261224050500')});
 await bootstrap(after,{migrationFiles:all.filter(f=>f<'20261224050501')});
 assert.notDeepEqual((await shape(after)).defs,(await shape(before)).defs,'the migration changed them');
 await after.exec(fs.readFileSync(path.join(root,'docs/verification/20261224050500-rollback.sql'),'utf8'));
 assert.deepEqual(await shape(after),await shape(before));
});
