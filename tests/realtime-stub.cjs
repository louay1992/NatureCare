/* Supabase's realtime schema as far as Broadcast and Presence need it, for chains built on PGlite (spec 1.6):
   realtime.messages with row-level security on and no policy (clients may select and insert, as on Supabase, so only
   the migrations' policies decide), realtime.topic() read from the realtime.topic setting, and realtime.send() as
   Supabase defines it (SET LOCAL the topic, insert, any failure turned into a WARNING so a write never aborts). The stub
   also records every send with its transaction in realtime.stub_sends, so a test can count sends per transaction.
   bootstrapRealtime(db, options) builds the real chain with the stub created before the first migration. */
const {bootstrap}=require('./database-fixture.cjs');

const REALTIME_STUB=`create schema realtime;
 create table realtime.messages(id uuid not null default gen_random_uuid(),topic text not null,extension text not null,
  payload jsonb,event text,private boolean default false,updated_at timestamp not null default now(),
  inserted_at timestamp not null default now(),primary key(id,inserted_at));
 alter table realtime.messages enable row level security;
 grant usage on schema realtime to anon,authenticated;
 grant select,insert on realtime.messages to anon,authenticated;
 create table realtime.stub_sends(n bigint generated always as identity primary key,txid xid8 not null default pg_current_xact_id(),
  topic text,message uuid);
 create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')::text$$;
 create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language plpgsql as $$
 declare m uuid:=gen_random_uuid();
 begin
  insert into realtime.stub_sends(topic,message) values(topic,m);
  begin
   execute format('set local realtime.topic to %L',topic);
   insert into realtime.messages(id,payload,event,topic,private,extension) values(m,payload,event,topic,private,'broadcast');
  exception when others then raise warning 'ErrorSendingBroadcastMessage: %',sqlerrm;
  end;
 end $$;`;

async function bootstrapRealtime(db,options={}){
 let stubbed=false;
 await bootstrap(db,{...options,beforeMigration:async file=>{
  if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}
  await options.beforeMigration?.(file);
 }});
}

module.exports={REALTIME_STUB,bootstrapRealtime};
