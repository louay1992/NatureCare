/* The customer chat under real concurrent transactions (docs/customer-chat-contract.md), on PostgreSQL 17 through
   scripts/ci/postgres-17.sh. PGlite has one connection, so these cases live here:
   1. Two tabs send her first message at once: the second waits for the room the first made, and there is one room with
      messages 1 and 2.
   2. Two tabs send the same key at once: one message; the second answers with it (again:true).
   3. A send that meets a link ending at the same moment waits for it, and is refused (linked_elsewhere).
   4. A seller's read mark and a customer's send in one room queue on the same rows in the same order: both finish.
   5. A seller's membership ending beside a customer's send, both ways round: both finish, no deadlock.
   Destructive only to an EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {chatShop,id}=require('./customer-chat-fixture.cjs');
const {claims,userId}=require('./database-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}};
  const s=await chatShop({after(){}},{existing:db});
  const {c}=s;
  await Promise.all([a.connect(),b.connect()]);
  await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
  s.codes.lina=await s.publish('Lina','معرض لينا');
  await main.query('reset role');
  // Opens a transaction on client as a customer (her email) or a company role; the caller commits or rolls back.
  const open=async(client,who)=>{
   await client.query('reset role');
   await client.query('begin');
   await client.query("select set_config('request.jwt.claims',$1,true)",[who.includes('@customer.')
    ?JSON.stringify({sub:userId(who),email:who,role:'authenticated',session_id:userId(who)}):claims(c.who(who).email,c.who(who).uid)]);
   await client.query('set local role authenticated');
  };
  const one=(client,sql,args)=>client.query(sql,args).then(r=>Object.values(r.rows[0])[0]);
  const waiting=async client=>{
   const pid=(await client.query('select pg_backend_pid() p')).rows[0].p;
   return async()=>{
    for(let i=0;i<200;i++){
     const [w]=(await main.query('select wait_event_type from pg_stat_activity where pid=$1',[pid])).rows;
     if(w?.wait_event_type==='Lock')return;
     await new Promise(r=>setTimeout(r,25));
    }
    throw Error('the second transaction never waited for a lock');
   };
  };
  const send=(client,key,body)=>one(client,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(key),body]);

  // 1. Two first messages at once.
  await open(a,s.layla);await open(b,s.layla);
  const bWaits=await waiting(b);
  const first=await send(a,9991,'من النافذة الأولى');
  const second=send(b,9992,'من النافذة الثانية');
  await bWaits();
  await a.query('commit');
  const late=await second;await b.query('commit');
  assert.equal(late.room.id,first.room.id);
  assert.deepEqual([first.message.seq,late.message.seq],[1,2]);
  assert.equal(Number((await main.query('select count(*) n from naturecare_private.customer_chat_rooms')).rows[0].n),1);

  // 2. The same key from two tabs at once.
  await open(a,s.layla);await open(b,s.layla);
  const bWaits2=await waiting(b);
  const once=await send(a,9993,'مرة واحدة');
  const twice=send(b,9993,'مرة واحدة');
  await bWaits2();
  await a.query('commit');
  const again=await twice;await b.query('commit');
  assert.deepEqual([again.ok,again.again,again.message.id],[true,true,once.message.id]);
  assert.equal(Number((await main.query('select count(*) n from naturecare_private.customer_chat_messages where key=$1',[id(9993)])).rows[0].n),1);

  // 3. A send that meets the link ending: it waits, then is refused.
  await open(a,s.layla);await open(b,s.layla);
  const bWaits3=await waiting(b);
  await one(a,'select customer_link($1,true)',[s.codes.lina]);
  const racing=send(b,9994,'هل وصلت؟');
  await bWaits3();
  await a.query('commit');
  const refused=await racing;await b.query('commit');
  assert.deepEqual([refused.ok,refused.code],[false,'linked_elsewhere']);
  await open(a,s.layla);await one(a,'select customer_link($1,true)',[s.codes.sara]);await a.query('commit');

  // 4. A read mark and a send in one room at once: both finish.
  await open(a,'Sara');await open(b,s.layla);
  const bWaits4=await waiting(b);
  await one(a,'select seller_chat_read($1,$2)',[first.room.id,99]);
  const sending=send(b,9995,'وأنا أكتب');
  await bWaits4();
  await a.query('commit');
  const done=await sending;await b.query('commit');
  assert.equal(done.ok,true);

  // 5. A cut-off beside a send: the seller's membership ends while the customer sends, both ways round. Both finish
  //    (the trigger takes the inboxes in the order a send takes them).
  for(const order of ['cut first','send first']){
   await open(a,'sup');await open(b,s.layla);
   const second=order==='cut first'?b:a, secondWaits=await waiting(second);
   const cut=()=>a.query('reset role').then(()=>a.query("update marketer_memberships set status='suspended' where id=$1",[c.members.Sara])).then(()=>'cut').catch(e=>e);
   const msg=()=>send(b,order==='cut first'?9996:9997,'في الوقت نفسه').catch(e=>e);
   let p1,p2;
   if(order==='cut first'){p1=await cut();p2=msg();}else{p2=await msg();p1=cut();}
   await secondWaits();
   await (order==='cut first'?a:b).query('commit');
   const [r1,r2]=[await p1,await p2];
   await (order==='cut first'?b:a).query('commit');
   assert.equal(r1,'cut',order);
   assert.equal(r2.ok,true,order);
   await main.query("update marketer_memberships set status='approved' where id=$1",[c.members.Sara]);
  }
  console.log('customer chat concurrency: 5 cases passed');
 }finally{
  await Promise.all(clients.map(x=>x.end().catch(()=>{})));
 }
})().catch(e=>{console.error(e);process.exit(1);});
