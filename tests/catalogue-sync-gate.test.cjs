// The gate of the change-only catalogue runs once per call (gap plan step 1). public.catalogue_sync computes
// member_id() once, raises the mirrored RPC's error when it is null, and passes the member to the core; the supervisor
// RPC does the same with supervisor_sale_team(). The core memoises the viewer before anything else, so the layers read
// the memo instead of running the gate again. A sync where nothing changed therefore runs member_id (or
// supervisor_sale_team) exactly once and only a handful of the session checks below it. The core with the viewer
// argument stays private: if authenticated could call it, a caller could name any member.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,empty}=require('./support/catalogue-sync-client.cjs');

// The calls of each function in one sync of `role` from `cursor`, inside a transaction that is rolled back.
async function callsOf(c,role,cursor){
 const rpc=['sup','supB'].includes(role)?'supervisor_catalogue_sync':'catalogue_sync';
 const stats="select coalesce(jsonb_object_agg(funcname,calls),'{}') x from pg_stat_xact_user_functions";
 await c.db.exec("set track_functions='all'");
 await c.db.exec('begin');
 try{
  const a=(await c.db.query(stats)).rows[0].x;
  await c.as(role,rpc);
  await c.db.query(`select ${rpc}($1,null)`,[cursor]);
  await c.db.exec('reset role');
  const b=(await c.db.query(stats)).rows[0].x;
  return Object.fromEntries(Object.entries(b).map(([f,n])=>[f,Number(n)-Number(a[f]??0)]).filter(([,n])=>n>0));
 }finally{await c.db.exec('rollback;reset role');}
}

test('catalogue sync | the gate runs once per call',async t=>{
 const {c}=await syncFixture(t,{viewers:['A1','sup']});

 await t.test('a marketer sync with nothing new runs member_id once and few session checks',async()=>{
  let s=await sync(c,'A1',empty());
  s=await sync(c,'A1',s.state);
  const calls=await callsOf(c,'A1',s.state.cursor);
  assert.equal(calls.member_id,1,JSON.stringify(calls));
  assert.ok((calls.is_telecom_session??0)<=6,`is_telecom_session ×${calls.is_telecom_session}`);
  assert.ok((calls.current_business_auth_id??0)<=6,`current_business_auth_id ×${calls.current_business_auth_id}`);
 });

 await t.test('a supervisor sync with nothing new runs supervisor_sale_team once',async()=>{
  let s=await sync(c,'sup',empty());
  s=await sync(c,'sup',s.state);
  const calls=await callsOf(c,'sup',s.state.cursor);
  assert.equal(calls.supervisor_sale_team,1,JSON.stringify(calls));
  assert.equal(calls.member_id??0,0,JSON.stringify(calls));
 });

 await t.test('the core that takes the viewer is private',async()=>{
  const open=await c.raw(`select p.oid::regprocedure::text f,
    has_function_privilege('authenticated',p.oid,'execute') a,has_function_privilege('anon',p.oid,'execute') b,
    has_function_privilege('public',p.oid,'execute') c
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='naturecare_private' and p.proname like 'catalogue\\_sync\\_core%' order by 1`);
  assert.ok(open.length>=2,JSON.stringify(open));
  for(const f of open){
   assert.match(f.f,/uuid\)$/,`${f.f}: the core takes the viewer`);
   assert.deepEqual([f.a,f.b,f.c],[false,false,false],f.f);
  }
 });
});
