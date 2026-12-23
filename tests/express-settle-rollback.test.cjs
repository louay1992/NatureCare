// The rollbacks of 20261223235800 and 20261223233000 (docs/verification) bring every function they touch back exactly as
// the chain had it before 20261223233000, newest first, and keep the wider approval CHECK.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const root=path.resolve(__dirname,'..');
const fns=['naturecare_private.delivery_facts(date,date,uuid)','naturecare_private.express_reset_view()','naturecare_private.express_transition()',
 'naturecare_private.express_log(uuid,text,jsonb)','naturecare_private.express_reply(naturecare_private.express_contract,text)',
 'public.express_captain(text,jsonb)','public.express_track(uuid,text,integer,jsonb,jsonb)','public.express_staff(uuid,integer,text,jsonb)',
 'public.express_worker(text,jsonb)','public.supervisor_order_detail(uuid,uuid)','public.express_order_link(uuid,integer,text,boolean,text)'];
const defs=async db=>Object.fromEntries(await Promise.all(fns.map(async f=>[f,(await db.query('select pg_get_functiondef($1::regprocedure) d',[f])).rows[0].d])));

test('express | the settle rollbacks restore every body from before 20261223233000',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const before=new PGlite(), after=new PGlite();
 t.after(()=>Promise.all([before.close(),after.close()]));
 const all=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
 await bootstrap(before,{migrationFiles:all.filter(f=>f<'20261223233000')});
 await bootstrap(after);
 for(const v of ['20261223235800','20261223233000'])
  await after.exec(fs.readFileSync(path.join(root,'docs/verification',v+'-rollback.sql'),'utf8'));
 assert.deepEqual(await defs(after),await defs(before));
 const check=(await after.query("select pg_get_constraintdef(oid) d from pg_constraint where conname='express_contract_approval_check'")).rows[0].d;
 assert.match(check,/resolved/,'the wider CHECK stays');
});
