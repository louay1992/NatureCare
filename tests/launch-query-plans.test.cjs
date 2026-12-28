const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue,id}=require('./catalogue-offer-fixture.cjs');
const file='20261231062000_launch_query_plans.sql';

test('launch queries: migration and rollback preserve offers, channel, quantity, audience, and privileges',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 const files=fs.readdirSync('supabase/migrations').sort();
 assert.ok(files.includes(file));
 await bootstrap(db,{availability:true,migrationFiles:files.filter(f=>f<file)});
 const c=await catalogue(db);
 await c.raw("insert into captains(id,name,warehouse_id,active) values($1,'Other',$2,false)",[id(989),id(3)]);
 await c.raw(`insert into naturecare_private.withdrawals(id,user_id,amount,area_id,captain_id,delivered_by_captain,status)
  values($1,$2,100,$3,$4,null,'pending'),($5,$2,150,$3,$4,$6,'paid'),($7,$2,700,null,null,null,'pending')`,
  [id(990),c.who('sup').uid,c.area,id(2),id(991),id(989),id(992)]);
 const list=(a,b,status)=>c.call('admin','select earnings_admin_pickups($1,$2,$3)',[a,b,status]);
 const denied=async()=>{
  for(const role of ['scoped','sup','cap1','stock','anon']){
   await assert.rejects(c.call(role,'select earnings_admin_pickups()'),/يلزم حساب الإدارة|permission denied/);
  }
 };
 await denied();
 await db.exec('reset role;begin');
 const snapshot=async()=>{
  const data=[];
  for(const audience of ['','customer_app']){
   await db.query("select set_config('naturecare.offer_audience',$1,true)",[audience]);
   const {rows}=await db.query(`select p.id,channel,q,naturecare_private.offer_for(p.id,channel,q)::text receipt
    from public.products p cross join unnest(array['customer','personal']) channel
    cross join unnest(array[null,1,5]) q order by 1,2,3`);
   assert.ok(rows.some(r=>r.receipt));assert.ok(rows.some(r=>!r.receipt));
   data.push(rows);
  }
  data.push((await db.query(`select prosecdef,provolatile,proacl::text,proconfig from pg_proc
    where oid='naturecare_private.offer_for(uuid,text,integer)'::regprocedure`)).rows);
  const overview=await c.call('admin','select earnings_admin_overview()');
  for(const args of [[null,null,null],[null,null,'pending'],[null,null,'unassigned'],[id(2),null,null],
      [id(989),c.province,'paid'],[id(989),c.provinceB,null],[null,null,'cancelled'],[null,null,'rejected']]){
   const result=await list(...args);
   assert.deepEqual(result.settings,overview.settings);
   if(args[0]===id(2))assert.deepEqual(result.requests.map(w=>w.id),[id(990)]);
   if(args[2]==='paid')assert.deepEqual(result.requests.map(w=>w.id),[id(991)]);
   data.push(result);
  }
  return data;
 };
 const before=await snapshot();
 const apply=()=>db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
 const fn=async()=> (await db.query(`select pg_get_functiondef(oid) body,proacl::text acl from pg_proc
    where oid in ('public.earnings_admin_pickups(uuid,uuid,text)'::regprocedure,
    'naturecare_private.offer_for(uuid,text,integer)'::regprocedure) order by oid`)).rows;
 const old=await fn();
 await apply();
 assert.deepEqual(await snapshot(),before);
 await db.exec(fs.readFileSync('docs/verification/launch-query-plans-rollback.sql','utf8'));
 assert.deepEqual(await fn(),old);assert.deepEqual(await snapshot(),before);
 await apply();await db.exec('rollback');assert.deepEqual(await fn(),old);
 await apply();await denied();
});
