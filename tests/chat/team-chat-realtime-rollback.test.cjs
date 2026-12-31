/* Rollback of the team chat Realtime migrations (docs/verification/team-chat-realtime-rollback.sql, spec C1.6): after
   the whole chain and the script, nothing of C1 is left (no live_* sender, marker table, wrappers or C1 policies), and
   the captain's Realtime is exactly as its own migration left it: the same three captain policies with the same text, and
   an order write still signals the captain. Compared with a chain built only up to the captain migration. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {id}=require('../database-fixture.cjs');
const {bootstrapRealtime}=require('../realtime-stub.cjs');

const root=path.join(__dirname,'../..');
const captain='20261220090000_captain_realtime_channels.sql';
const upToCaptain=fs.readdirSync(path.join(root,'supabase/migrations')).sort().filter(f=>f<=captain);

const state=async db=>({
 policies:(await db.query(`select policyname n,permissive p,cmd c,roles::text[] r,qual q,with_check w from pg_policies
  where schemaname='realtime' order by 1`)).rows.map(r=>({...r,r:[...r.r].sort()})),
 functions:(await db.query(`select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and (p.proname like 'live\\_%' or p.proname like 'team\\_room\\_%'
   or p.proname like 'team\\_rt\\_%' or p.proname like 'seller\\_rt\\_%') order by 1`)).rows.map(r=>r.f),
 tables:(await db.query(`select c.oid::regclass::text t from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='naturecare_private' and c.relkind='r' and (c.relname like 'live\\_%' or c.relname like 'team\\_room\\_%') order by 1`)).rows.map(r=>r.t),
 triggers:(await db.query(`select tgname from pg_trigger where not tgisinternal and (tgname like 'live\\_%' or tgname like 'team\\_rt\\_%'
  or tgname like 'seller\\_rt\\_%') order by 1`)).rows.map(r=>r.tgname),
 // The team chat RPCs and their message table exactly as the supervisor workspace and the chat context left them, and the
 // seller's Express reads exactly as the Express delivery migration left them.
 rpcs:(await db.query(`select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='public' and p.proname in ('team_conversation','team_chat','team_chat_leave','team_chat_orders',
    'express_my_order','express_areas'))
   or (n.nspname='naturecare_private' and p.proname in ('team_conversation_page','team_member_left','live_on'))
  order by p.oid::regprocedure::text`)).rows.map(r=>r.d),
 grants:(await db.query(`select p.oid::regprocedure::text f,has_function_privilege('authenticated',p.oid,'execute') a,
  has_function_privilege('anon',p.oid,'execute') n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
  where s.nspname='public' and p.proname like 'team\\_%' order by 1`)).rows,
 columns:(await db.query(`select table_name t,column_name c,data_type d from information_schema.columns
  where table_schema='naturecare_private' and table_name in ('team_messages','team_chat_presence') order by 1,2`)).rows,
 indexes:(await db.query(`select indexname i from pg_indexes where schemaname='naturecare_private' and tablename='team_messages' order by 1`)).rows.map(r=>r.i),
});

test('team chat realtime rollback | nothing of C1 is left and the captain policies are back exactly as the captain migration made them',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const full=new PGlite(),before=new PGlite();
 try{
  await bootstrapRealtime(full);
  await bootstrapRealtime(before,{migrationFiles:upToCaptain});
  const applied=await state(full);
  assert.ok(applied.functions.includes('public.live_topic_allowed()')&&applied.tables.includes('naturecare_private.live_flush'),'the migrations ran');
  assert.ok(applied.tables.includes('naturecare_private.team_room_seq')&&applied.triggers.includes('team_rt_team_messages_ins'),'the team chat migration ran');
  assert.ok(applied.triggers.includes('seller_rt_express_contract_upd')&&applied.triggers.includes('seller_rt_orders_upd'),'the seller Express migration ran');
  assert.ok(applied.rpcs.some(d=>d.includes('next_change_at')&&d.includes('express_areas')),'the express_areas migration ran');
  // Express grants as the Express delivery migration left them.
  const expressGrants=async db=>(await db.query(`select p.oid::regprocedure::text f,has_function_privilege('authenticated',p.oid,'execute') a,
   has_function_privilege('anon',p.oid,'execute') n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
   where s.nspname='public' and p.proname in ('express_my_order','express_areas') order by 1`)).rows;
  // The console's signals (20261225220000, then 20261224040000) are built on C1, so their rollbacks come first.
  await full.exec(fs.readFileSync(path.join(root,'docs/verification/console-stock-rollback.sql'),'utf8'));
  await full.exec(fs.readFileSync(path.join(root,'docs/verification/console-realtime-rollback.sql'),'utf8'));
  await full.exec(fs.readFileSync(path.join(root,'docs/verification/team-chat-realtime-rollback.sql'),'utf8'));
  const rolled=await state(full);
  // These challenge RPCs were added after the captain baseline. The chat rollback must leave
  // all three available only to signed-in clients and preserve every earlier team grant.
  const expected=await state(before);
  const challengeGrants=['team_challenge_eligibility(uuid)','team_challenge_publish_reviewed(uuid,text)','team_challenge_switch(uuid,uuid)']
   .map(f=>({f,a:true,n:false}));
  assert.deepEqual(applied.grants.filter(g=>challengeGrants.some(c=>c.f===g.f)),challengeGrants);
  const grants=[...expected.grants,...challengeGrants].sort((a,b)=>a.f<b.f?-1:a.f>b.f?1:0);
  assert.deepEqual(rolled,{...expected,grants,functions:[],tables:[],triggers:[]});
  assert.deepEqual(await expressGrants(full),await expressGrants(before));
  assert.deepEqual(rolled.policies.map(p=>p.n),['captain_live_no_client_send','captain_live_receive','captain_live_receive_only_own']);
  // The captain still gets his signal after the rollback.
  const W=id(9771),C=id(9772),O=id(9773);
  await full.exec(`set session_replication_role=replica;
   insert into public.warehouses(id,name) values('${W}','rb');
   insert into public.captains(id,name,email,active,warehouse_id) values('${C}','rb','rb-c1@example.test',true,'${W}');
   insert into public.orders(id,captain_id,customer_name,customer_phone,total,status) values('${O}','${C}','c','0933000000',1000,'assigned');
   set session_replication_role=origin;delete from realtime.messages;
   update public.orders set note='after rollback' where id='${O}'`);
  assert.deepEqual((await full.query('select topic from realtime.messages')).rows.map(r=>r.topic),['captain:'+C]);
 }finally{await full.close();await before.close();}
});
