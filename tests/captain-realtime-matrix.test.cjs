/* The captain Realtime signals and topic policy across the paths the first tests left out (review 1 of
   claude/perf-captain-realtime, finding 4): inserts and deletes of orders, payments and stock, a new Express contract,
   a captain stopped (signalled "access", then refused his topic), and the catch-up delta read directly. PGlite has no
   realtime schema, so the same faithful stub of realtime.messages, realtime.topic() and realtime.send() as
   tests/captain-realtime.test.cjs is created before the first migration. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

const W=id(9601),A=id(9602),P=id(9603),O=id(9604),PAY=id(9605),N=id(9606);
const email='rt-matrix-a@example.test';
const STUB=`create schema realtime;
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

let shared;
async function database(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 await bootstrap(db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(STUB);}}});
 await seedAccount(db,email);
 await db.exec(`set session_replication_role=replica;
  insert into public.warehouses(id,name) values('${W}','m');
  insert into public.captains(id,name,email,auth_user_id,active,warehouse_id) values('${A}','A','${email}','${userId(email)}',true,'${W}');
  insert into public.products(id,name,price) values('${P}','p',1000);
  set session_replication_role=origin;`);
 return db;
}
after(async()=>{if(shared)await (await shared).close();});
const sent=async(db,sql)=>{
 await db.exec('delete from realtime.messages');await db.exec(sql);
 // The console's own family (20261224040000) hears the same writes; tests/chat/live-console.test.cjs covers it.
 return (await db.query("select topic,payload from realtime.messages where topic not like 'console:%' order by inserted_at")).rows.map(m=>[m.topic,m.payload.kind,m.payload.id]);
};
async function as(db,fn,topic=''){
 await db.exec('begin');
 try{
  await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email)]);
  await db.query("select set_config('realtime.topic',$1,true)",[topic]);
  await db.exec('set local role authenticated');
  return await fn();
 }finally{await db.exec('rollback');}
}

test('inserts, deletes, a new Express contract and a stopped captain are signalled; the stopped captain loses his topic',async()=>{
 const db=await (shared??=database());
 const t='captain:'+A;
 assert.deepEqual(await sent(db,`insert into public.orders(id,captain_id,customer_name,customer_phone,total,status) values('${O}','${A}','c','0933000000',1000,'assigned')`),[[t,'order',O]]);
 // The failing run showed a notice signal beside the payment one: the existing payment trigger notifies him too.
 assert.deepEqual((await sent(db,`insert into public.captain_payments(id,captain_id,amount) values('${PAY}','${A}',500)`)).filter(m=>m[1]!=='notice'),[[t,'payment',PAY]]);
 assert.deepEqual(await sent(db,`delete from public.captain_payments where id='${PAY}'`),[[t,'payment',PAY]]);
 assert.deepEqual(await sent(db,`insert into public.stock(warehouse_id,product_id,qty) values('${W}','${P}',3)`),[[t,'stock',P]]);
 assert.deepEqual(await sent(db,`delete from public.stock where warehouse_id='${W}' and product_id='${P}'`),[[t,'stock',P]]);
 assert.deepEqual(await sent(db,`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,products,required)
  values('${O}','${A}','{}','{}','regular',0,1000,0,0,'regular','[]',false)`),[[t,'express',O]]);
 // The catch-up delta, called the way the app calls it.
 const delta=await as(db,async()=>(await db.query(`select public.captain_orders_since(null) d`)).rows[0].d);
 assert.deepEqual([delta.rows.map(r=>r.id),delta.open.map(r=>r.id),delta.more],[[O],[O],false]);
 // A notice written for him while he is still active, so the stopped captain has something to be refused.
 await db.exec(`insert into public.notifications(id,audience,captain_id,kind,level,title,body) values('${N}','captain','${A}','status','info','t','b')`);
 assert.deepEqual(await sent(db,`update public.captains set active=false where id='${A}'`),[[t,'access',A]]);
 await db.exec(`insert into public.notifications(audience,captain_id,kind,level,title,body) values('captain','${A}','status','info','t','b')`);
 const seen=await as(db,async()=>(await db.query('select count(*)::int n from realtime.messages where topic=$1',[t])).rows[0].n,t);
 assert.equal(seen,0,'a stopped captain receives nothing on his topic');
 const stopped=await as(db,async()=>(await db.query('select public.captain_live_digest() d')).rows[0].d);
 assert.deepEqual(stopped,{allowed:false});
 assert.deepEqual(await sent(db,`delete from public.orders where id='${O}'`),[[t,'order',O]]);
});

// Characterization (finding 4): the chain without any realtime schema, as every other test builds it.
test('without a realtime schema writes still work, the digest answers, and no policy is created',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 try{
  await bootstrap(db);
  await seedAccount(db,email);
  await db.exec(`set session_replication_role=replica;
   insert into public.warehouses(id,name) values('${W}','m');
   insert into public.captains(id,name,email,auth_user_id,active,warehouse_id) values('${A}','A','${email}','${userId(email)}',true,'${W}');
   set session_replication_role=origin;
   insert into public.orders(id,captain_id,customer_name,customer_phone,total,status) values('${O}','${A}','c','0933000000',1000,'assigned');
   update public.orders set note='x' where id='${O}';`);
  const digest=await as(db,async()=>(await db.query('select public.captain_live_digest() d')).rows[0].d);
  assert.deepEqual([digest.allowed,digest.orders.open],[true,1]);
  assert.equal((await db.query("select count(*)::int n from pg_policies where policyname like 'captain_live_%'")).rows[0].n,0);
  assert.equal((await db.query("select to_regclass('realtime.messages') t")).rows[0].t,null);
 }finally{await db.close();}
});
