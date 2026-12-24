/* Rollback of the captain private Realtime channels (docs/captain-realtime-performance.ar.md): the script in
   docs/verification drops everything 20261220090000_captain_realtime_channels.sql added, leaves the publication and
   every other policy as they were, and an order write signals nothing afterwards. PGlite has no realtime schema, so a
   minimal stub of realtime.messages and realtime.send() is created before the first migration. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id}=require('./database-fixture.cjs');

const STUB=`create schema realtime;
 create table realtime.messages(id uuid not null default gen_random_uuid(),topic text not null,extension text not null,
  payload jsonb,event text,private boolean default false,inserted_at timestamp not null default now(),primary key(id,inserted_at));
 alter table realtime.messages enable row level security;
 -- Another feature's policy, which the rollback must leave in place.
 create policy other_feature on realtime.messages for select to authenticated using (topic like 'chat:%');
 create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')::text$$;
 create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language plpgsql as $$
 begin insert into realtime.messages(payload,event,topic,private,extension) values(payload,event,topic,private,'broadcast'); end $$;`;

const objects=async db=>({
 triggers:(await db.query("select tgname from pg_trigger where not tgisinternal and tgname like 'captain_rt_%' order by 1")).rows.map(r=>r.tgname),
 functions:(await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and (p.proname like 'captain_rt_%' or p.proname in
  ('captain_signal','captain_signal_batch','captain_signals_off','captain_signals_can_send','captain_live_digest','captain_orders_since')) order by 1`)).rows.map(r=>r.f),
 policies:(await db.query("select policyname from pg_policies where schemaname='realtime' order by 1")).rows.map(r=>r.policyname),
 index:(await db.query("select count(*)::int n from pg_indexes where indexname='orders_captain_tracking'")).rows[0].n,
 publication:(await db.query("select count(*)::int n from pg_publication_tables where pubname='supabase_realtime'")).rows[0].n,
});

test('captain realtime rollback | the script drops every trigger, function, policy and index the migration added',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 try{
  await bootstrap(db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(STUB);}}});
  const W=id(9751),C=id(9752),O=id(9753);
  await db.exec(`set session_replication_role=replica;
   insert into public.warehouses(id,name) values('${W}','rb');
   insert into public.captains(id,name,email,active,warehouse_id) values('${C}','rb','rb-captain@example.test',true,'${W}');
   insert into public.orders(id,captain_id,customer_name,customer_phone,total,status) values('${O}','${C}','c','0933000000',1000,'assigned');
   set session_replication_role=origin;`);
  const applied=await objects(db);
  // The shared signal core (20261220100000) replaced the captain's two restrictive policies with generic ones that keep
  // the captain's own-topic guard; those belong to the core and stay after this rollback, with every other policy.
  assert.ok(applied.triggers.length>=15&&applied.functions.length>=10&&applied.policies.includes('captain_live_receive')&&applied.index===1,'the migration ran');
  await db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification/captain-realtime-rollback.sql'),'utf8'));
  assert.deepEqual(await objects(db),{triggers:[],functions:[],policies:applied.policies.filter(p=>!p.startsWith('captain_live_')),index:0,publication:applied.publication});
  assert.ok((await objects(db)).policies.includes('other_feature'));
  await db.exec("delete from realtime.messages");
  await db.exec(`update public.orders set note='after rollback' where id='${O}'`);
  // Only the console's own signal (20261224040000), which has its own rollback, is left.
  assert.equal((await db.query("select count(*)::int n from realtime.messages where topic not like 'console:%'")).rows[0].n,0,'no signal after the rollback');
 }finally{await db.close();}
});
