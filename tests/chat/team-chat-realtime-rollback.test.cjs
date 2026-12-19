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
const captain='20261219180000_captain_realtime_channels.sql';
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
});

test('team chat realtime rollback | nothing of C1 is left and the captain policies are back exactly as the captain migration made them',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const full=new PGlite(),before=new PGlite();
 try{
  await bootstrapRealtime(full);
  await bootstrapRealtime(before,{migrationFiles:upToCaptain});
  const applied=await state(full);
  assert.ok(applied.functions.includes('public.live_topic_allowed()')&&applied.tables.includes('naturecare_private.live_flush'),'the migrations ran');
  await full.exec(fs.readFileSync(path.join(root,'docs/verification/team-chat-realtime-rollback.sql'),'utf8'));
  const rolled=await state(full);
  assert.deepEqual(rolled,{...await state(before),functions:[],tables:[],triggers:[]});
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
