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
 for(const v of ['20261223235900','20261223235800','20261223233000'])
  await after.exec(fs.readFileSync(path.join(root,'docs/verification',v+'-rollback.sql'),'utf8'));
 assert.deepEqual(await defs(after),await defs(before));
 const check=(await after.query("select pg_get_constraintdef(oid) d from pg_constraint where conname='express_contract_approval_check'")).rows[0].d;
 assert.match(check,/resolved/,'the wider CHECK stays');
});

test('express | reverting optional confirmation refuses to strand a corrected and settled order',async t=>{
 const {express}=require('./express-fixture.cjs');
 const x=await express(t);
 const oid=await x.create(714);
 const token=(await x.contract(oid)).token, view=await x.track(token);
 await x.track(token,'dispute',1,{shown:view.amount,issues:[{line:view.products[0].line,reason:'quantity'}]});
 await x.raw("update orders set customer_address='Mazza street 99' where id=$1",[oid]);
 const rev=(await x.contract(oid)).revision;
 await x.as('cap1');
 await x.one("select express_staff($1,$2,'settle',$3)",[oid,rev,{total:view.amount,contacted:true,reason:'clarified'}]);
 const after=await x.contract(oid);
 assert.equal(after.approval,'resolved');
 assert.equal(after.required,true);
 const undo=v=>x.db.exec(fs.readFileSync(path.join(root,'docs/verification',v+'-rollback.sql'),'utf8'));
 await undo('20261223235900');
 await undo('20261223235800');
 await assert.rejects(undo('20261223233000'),/active resolved orders/i);
 await x.db.exec('rollback');
 assert.equal((await x.contract(oid)).approval,'resolved');
 await x.deliver(oid);
 assert.equal((await x.order(oid)).status,'delivered');
 await x.raw('select 1');
 await undo('20261223233000');
 assert.equal((await x.contract(oid)).approval,'resolved');
});
