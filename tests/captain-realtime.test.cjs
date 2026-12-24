/* Captain private Realtime channels (20261220090000): the database sends a content-free Broadcast signal
   {kind,id,revision} to the private topic captain:<captain id> inside the writing transaction, and only that captain
   may receive it. PGlite has no realtime schema, so database({realtime:true}) below adds a faithful stub of
   realtime.messages, realtime.topic() and realtime.send(); the migration must also work without it. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

const W=id(9701),A=id(9702),B=id(9703);
const people={a:'rt-captain-a@example.test',b:'rt-captain-b@example.test',marketer:'rt-marketer@example.test'};

// Supabase's realtime schema as far as Broadcast from the database needs it: realtime.messages with row-level security
// on and no policy, realtime.topic(), and realtime.send() as Supabase defines it (SET LOCAL the topic, insert, and turn
// any failure into a WARNING so the writing transaction never aborts). Created before the first migration.
const REALTIME_STUB=`create schema realtime;
 create table realtime.messages(id uuid not null default gen_random_uuid(),topic text not null,extension text not null,
  payload jsonb,event text,private boolean default false,updated_at timestamp not null default now(),
  inserted_at timestamp not null default now(),primary key(id,inserted_at));
 alter table realtime.messages enable row level security;
 grant usage on schema realtime to anon,authenticated;
 grant select,insert on realtime.messages to anon,authenticated;
 create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')::text$$;
 create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language plpgsql as $$
 begin
  begin
   execute format('set local realtime.topic to %L',topic);
   insert into realtime.messages(payload,event,topic,private,extension) values(payload,event,topic,private,'broadcast');
  exception when others then raise warning 'ErrorSendingBroadcastMessage: %',sqlerrm;
  end;
 end $$;`;

async function database({realtime}={}){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=!realtime;
 await bootstrap(db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 for(const email of Object.values(people))await seedAccount(db,email);
 // Seeded below the triggers, as the database owner: nothing is signalled while the fixture is written.
 await db.exec(`set session_replication_role=replica;
  insert into public.warehouses(id,name) values('${W}','rt');
  insert into public.captains(id,name,email,auth_user_id,active,warehouse_id) values
   ('${A}','A','${people.a}','${userId(people.a)}',true,'${W}'),('${B}','B','${people.b}','${userId(people.b)}',true,null);
  insert into public.orders(id,captain_id,customer_name,customer_phone,total,status)
   select ('00000000-0000-4000-8000-'||lpad((9800+g)::text,12,'0'))::uuid,case when g<25 then '${A}'::uuid else '${B}'::uuid end,
    'c','0933000000',1000,'assigned' from generate_series(0,29) g;
  set session_replication_role=origin;`);
 return db;
}
const order=n=>id(9800+n);
// The console's own family (20261224040000) hears the same writes; tests/chat/live-console.test.cjs covers it.
const messages=async db=>(await db.query("select topic,event,private,extension,payload from realtime.messages where topic not like 'console:%' order by inserted_at,topic")).rows;
// One chain with the stub for the whole file; each test starts with an empty message table.
let shared;
const live=async()=>{shared??=database({realtime:true});const db=await shared;await db.exec('delete from realtime.messages');return db;};
after(async()=>{if(shared)await (await shared).close();});
// Runs fn as a signed-in user (or anon without email) joined to topic, the way Realtime checks a private join, and
// rolls everything back.
async function as(db,email,topic,fn){
 await db.exec('begin');
 try{
  if(email)await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email)]);
  await db.query("select set_config('realtime.topic',$1,true)",[topic]);
  await db.exec(`set local role ${email?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
const canReceive=(db,email,topic)=>as(db,email,topic,async()=>(await db.query("select count(*)::int n from realtime.messages where topic=$1",[topic])).rows[0].n>0);
const canSend=(db,email,topic)=>as(db,email,topic,async()=>{
 try{await db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,'broadcast','{}','x',true)",[topic]);return true;}
 catch(e){return /row-level security/.test(e.message)?false:e.message;}
});
// Writes one statement on a clean message table and returns what it signalled.
const signalled=async(db,sql)=>{await db.exec('delete from realtime.messages');await db.exec(sql);return (await messages(db)).map(m=>[m.topic,m.payload]);};
// One row of every other captain lane, written below the triggers: a product, a main warehouse, stock in his and the
// main warehouse, a payment, a pending price request and an Express contract.
const P=id(9901),M=id(9902),PR=id(9903),PAY=id(9904);
async function seedLanes(db){
 if((await db.query(`select 1 from public.products where id='${P}'`)).rows.length)return;
 await db.exec(`set session_replication_role=replica;
  insert into public.products(id,name,price) values('${P}','p',1000);
  insert into public.warehouses(id,name) values('${M}','main');
  insert into public.stock(warehouse_id,product_id,qty) values('${W}','${P}',5),('${M}','${P}',9);
  insert into public.captain_payments(id,captain_id,amount) values('${PAY}','${A}',1000);
  insert into public.price_requests(id,order_id,captain_id,status,reason,old_total,new_total) values('${PR}','${order(4)}','${A}','pending','r',1000,900);
  insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,products,required)
   values('${order(5)}','${A}','{}','{}','regular',0,1000,0,0,'regular','[]',false);
  set session_replication_role=origin;`);
}

test('an order change sends one content-free signal to its captain\'s private topic',async()=>{
 const db=await live();
 await db.exec(`update public.orders set note='x' where id='${order(0)}'`);
 const sent=await messages(db);
 assert.equal(sent.length,1);
 assert.deepEqual({topic:sent[0].topic,event:sent[0].event,private:sent[0].private,extension:sent[0].extension},
  {topic:'captain:'+A,event:'changed',private:true,extension:'broadcast'});
 assert.deepEqual(Object.keys(sent[0].payload).sort(),['id','kind','revision']);
 assert.equal(sent[0].payload.kind,'order');
 assert.equal(sent[0].payload.id,order(0));
 assert.equal(sent[0].payload.revision,1);
});

test('signals belong to the writing transaction: a rolled-back write sends nothing',async()=>{
 const db=await live();
 await db.exec(`begin;update public.orders set note='y' where id='${order(1)}';`);
 assert.equal((await messages(db)).length,1,'visible inside the writing transaction');
 await db.exec('rollback');
 assert.equal((await messages(db)).length,0,'a rolled-back write is never delivered');
});

test('a bulk write sends one lane signal per captain above ten rows, and a quiet job sends nothing',async()=>{
 const db=await live();
 await db.exec(`begin;set local naturecare.realtime='off';update public.orders set note='quiet' where captain_id='${A}';commit;`);
 assert.equal((await messages(db)).length,0,'naturecare.realtime=off silences one transaction');
 await db.exec(`update public.orders set note='bulk' where captain_id is not null`);
 const sent=await messages(db);
 // A's 25 rows exceed the 10-per-lane bound: one lane signal (id null). B's 5 rows go one by one.
 assert.deepEqual(sent.filter(m=>m.topic==='captain:'+A).map(m=>m.payload),[{kind:'order',id:null,revision:null}]);
 assert.equal(sent.filter(m=>m.topic==='captain:'+B).length,5);
 assert.ok(sent.every(m=>m.payload.kind==='order'));
});

// Red first (review of claude/perf-captain-realtime, security finding 7): today every statement signals again, so an
// Express offer sends the same captain the same express row twice in one transaction.
test('one transaction sends each captain one signal per row, however many statements touch it',async()=>{
 const db=await live();
 const sent=await signalled(db,`begin;update public.orders set note='1' where id='${order(3)}';update public.orders set note='2' where id='${order(3)}';commit;`);
 assert.deepEqual(sent.map(([topic,p])=>[topic,p.kind,p.id]),[['captain:'+A,'order',order(3)]]);
});

test('a reassigned order tells both the old and the new captain',async()=>{
 const db=await live();
 await db.exec(`update public.orders set captain_id='${B}' where id='${order(2)}'`);
 const sent=await messages(db);
 assert.deepEqual(sent.map(m=>m.topic).sort(),['captain:'+A,'captain:'+B].sort());
 assert.ok(sent.every(m=>m.payload.kind==='order'&&m.payload.id===order(2)));
});

test('every captain notice is signalled, from notify() and from a direct insert; other audiences are not',async()=>{
 const db=await live();
 await db.exec(`select public.notify('captain','${A}','status','info','t','b',null)`);
 await db.exec(`insert into public.notifications(audience,captain_id,kind,level,title,body) values('captain','${B}','peer','info','t','b')`);
 await db.exec(`insert into public.notifications(audience,captain_id,kind,level,title,body) values('admin',null,'status','info','t','b')`);
 const sent=await messages(db);
 const ids=(await db.query(`select id,captain_id from public.notifications where audience='captain' order by created_at desc limit 2`)).rows;
 assert.deepEqual(sent.map(m=>m.topic).sort(),['captain:'+A,'captain:'+B].sort());
 assert.ok(sent.every(m=>m.payload.kind==='notice'&&m.payload.revision===null));
 assert.deepEqual(sent.map(m=>m.payload.id).sort(),ids.map(r=>r.id).sort());
});

// Review finding 8: a line write that leaves the orders row alone (its revision does not move) must still reach the
// captain, with no revision so his app reads the order whatever revision it holds.
test('an order line written alone signals the captain of its order',async()=>{
 const db=await live();await seedLanes(db);
 const item=id(9905);
 await db.exec(`set session_replication_role=replica;
  insert into public.order_items(id,order_id,product_id,qty,unit_price,list_price) values('${item}','${order(8)}','${P}',2,500,500) on conflict do nothing;
  set session_replication_role=origin;`);
 assert.deepEqual(await signalled(db,`update public.order_items set unit_price=400 where id='${item}'`),[['captain:'+A,{kind:'order',id:order(8),revision:null}]]);
});

test('a payment change signals the captain it belongs to',async()=>{
 const db=await live();await seedLanes(db);
 assert.deepEqual(await signalled(db,`update public.captain_payments set note='n' where id='${PAY}'`),[['captain:'+A,{kind:'payment',id:PAY,revision:null}]]);
});

test('a price request decision signals the captain who asked',async()=>{
 const db=await live();await seedLanes(db);
 assert.deepEqual(await signalled(db,`update public.price_requests set status='approved',decided_at=now() where id='${PR}'`),[['captain:'+A,{kind:'price',id:PR,revision:null}]]);
});

test('stock of a captain warehouse signals that captain; a main warehouse signals nobody',async()=>{
 const db=await live();await seedLanes(db);
 assert.deepEqual(await signalled(db,`update public.stock set qty=qty+1 where product_id='${P}'`),[['captain:'+A,{kind:'stock',id:P,revision:null}]]);
 assert.deepEqual(await signalled(db,`update public.stock set qty=qty+1 where warehouse_id='${M}'`),[]);
});

test('an Express contract change signals the captain of its order',async()=>{
 const db=await live();await seedLanes(db);
 // The seller's own Express signal (seller:<auth id>, team chat C1) goes out in the same transaction; only the captain's is checked here.
 assert.deepEqual((await signalled(db,`update naturecare_private.express_contract set rating='{}' where id='${order(5)}'`)).filter(([t])=>t.startsWith('captain:')),
  [['captain:'+A,{kind:'express',id:order(5),revision:1}]]);
});

test('an access change of a captain account signals that captain; a rename does not',async()=>{
 const db=await live();await seedLanes(db);
 assert.deepEqual(await signalled(db,`update public.captains set name='renamed' where id='${B}'`),[]);
 assert.deepEqual(await signalled(db,`update public.captains set warehouse_id='${M}' where id='${B}'`),[['captain:'+B,{kind:'access',id:B,revision:null}]]);
 assert.deepEqual(await signalled(db,`update public.captains set warehouse_id=null where id='${B}'`),[['captain:'+B,{kind:'access',id:B,revision:null}]]);
});

// Review finding 1: realtime.send() turns a refused insert into a WARNING; the migration first checks that the role
// owning the senders can write realtime.messages past row-level security, and fails loudly otherwise.
test('the sender check refuses a role that row-level security would stop',async()=>{
 const db=await live();
 assert.equal((await db.query('select naturecare_private.captain_signals_can_send() ok')).rows[0].ok,true,'the migration owner');
 await db.exec('begin');
 try{
  await db.exec(`create role rt_no_bypass nologin; grant usage on schema naturecare_private, realtime to rt_no_bypass;
   grant insert on realtime.messages to rt_no_bypass;
   -- The check is revoked from public (no new grants on private schemas): the test role gets it explicitly.
   grant execute on function naturecare_private.captain_signals_can_send() to rt_no_bypass;
   set local role rt_no_bypass`);
  assert.equal((await db.query('select naturecare_private.captain_signals_can_send() ok')).rows[0].ok,false);
 }finally{await db.exec('rollback');}
});

test('only the captain himself may receive his topic',async()=>{
 const db=await live();
 await db.exec(`update public.orders set note='a' where id='${order(0)}';update public.orders set note='b' where id='${order(29)}'`);
 const a='captain:'+A,b='captain:'+B;
 assert.deepEqual({
  own:await canReceive(db,people.a,a),otherTopic:await canReceive(db,people.a,b),otherCaptain:await canReceive(db,people.b,a),
  bOwn:await canReceive(db,people.b,b),marketer:await canReceive(db,people.marketer,a),anon:await canReceive(db,null,a),
 },{own:true,otherTopic:false,otherCaptain:false,bOwn:true,marketer:false,anon:false});
});

test('a later permissive policy for another feature never opens a captain topic to anyone else',async()=>{
 const db=await live();
 await db.exec(`update public.orders set note='p' where id='${order(0)}'`);
 // A future chat or presence feature that lets every signed-in user read its own topics (with a careless using(true)).
 await db.exec(`create policy test_other_feature on realtime.messages for select to authenticated using (true)`);
 try{
  const a='captain:'+A;
  assert.deepEqual({own:await canReceive(db,people.a,a),otherCaptain:await canReceive(db,people.b,a),marketer:await canReceive(db,people.marketer,a)},
   {own:true,otherCaptain:false,marketer:false});
 }finally{await db.exec('drop policy test_other_feature on realtime.messages');}
});

test('the catch-up digest is small, his own, moves with his writes and is refused to anyone else',async()=>{
 const db=await live();
 const digest=email=>as(db,email,'',async()=>(await db.query('select public.captain_live_digest() d')).rows[0].d);
 const before=await digest(people.a);
 assert.equal(before.allowed,true);
 assert.ok(before.orders.open>0);
 assert.ok(JSON.stringify(before).length<700,'about 300 bytes');
 await db.exec(`update public.orders set note='digest' where id='${order(7)}'`);
 assert.notEqual((await digest(people.a)).orders.rev,before.orders.rev);
 const other=await digest(people.marketer);
 assert.deepEqual([other.allowed,other.orders],[false,undefined]);
});

test('no client may send on a captain topic, not even the captain himself',async()=>{
 const db=await live();
 assert.deepEqual({own:await canSend(db,people.a,'captain:'+A),other:await canSend(db,people.b,'captain:'+A),anon:await canSend(db,null,'captain:'+B)},
  {own:false,other:false,anon:false});
});

test('a later permissive chat send policy never lets a client send on a captain topic',async()=>{
 const db=await live();
 await db.exec(`create policy test_chat_send on realtime.messages for insert to authenticated with check (true)`);
 try{
  // A topic outside the Realtime families (captain, seller, team, chat, group), which the generic restrictive policy of
  // 20261220100000 leaves to the permissive policies.
  assert.deepEqual({own:await canSend(db,people.a,'captain:'+A),other:await canSend(db,people.b,'captain:'+A),chat:await canSend(db,people.a,'other:1')},
   {own:false,other:false,chat:true});
 }finally{await db.exec('drop policy test_chat_send on realtime.messages');}
});
