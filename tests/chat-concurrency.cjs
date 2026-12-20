/* Team chat on Realtime under real concurrent transactions (spec 1.3, C1.2a, review 2 N10 and N16), on PostgreSQL 17
   through scripts/ci/postgres-17.sh. PGlite has one connection, so these cases live here:
   1. S4: a transfer commits while a send waits on the eligibility statement's `for share` → the send is refused.
   2. R3: two senders in one room; the second waits on the room's sequence row until the first commits, so the sequence
      follows commit order and a delta read after the first message's sequence still returns the second.
   3. N16: a read mark and a send in one room queue on the same rows in the same order and both finish (no deadlock).
   Destructive only to an EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');
const {REALTIME_STUB}=require('./realtime-stub.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}};
  let stubbed=false;
  const c=await company('cc',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await main.query(REALTIME_STUB);}}});
  await Promise.all([a.connect(),b.connect()]);
  const m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  // Opens a transaction on client as who; the caller commits or rolls back.
  const open=async(client,who)=>{
   const w=c.who(who);
   await client.query('reset role');
   await client.query('begin');
   await client.query("select set_config('request.jwt.claims',$1,true)",[claims(w.email,w.uid)]);
   await client.query('set local role authenticated');
  };
  const call=(client,args)=>client.query(`select team_chat(p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_after=>$8) r`,
   [args.team??null,args.member??null,args.thread??null,args.visit??id(7100),args.seen??null,args.body??null,args.key??null,args.after??null]).then(r=>r.rows[0].r);
  const waiting=async client=>{
   const pid=(await client.query('select pg_backend_pid() p')).rows[0].p;
   await main.query('reset role');
   return async()=>{
    for(let i=0;i<100;i++){
     if((await main.query("select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock'",[pid])).rows.length)return true;
     await new Promise(done=>setTimeout(done,50));
    }
    return false;
   };
  };
  const plain=async(who,args)=>{await open(a,who);try{const r=await call(a,args);await a.query('commit');return r;}catch(e){await a.query('rollback');throw e;}};

  // 1. S4: the transfer holds the membership row; the send waits on `for share` and is refused once the transfer commits.
  const room=(await plain('m1',{})).thread;
  const blockedB=await waiting(b);
  await a.query('reset role');
  await a.query('begin');
  await a.query('update public.marketer_memberships set team_id=$1 where id=$2',[c.teams.B,m1]);
  await open(b,'m1');
  const send=call(b,{thread:room,body:'قبل النقل',key:id(8001)}).then(()=>'sent',e=>e.message);
  const isBlocked=await blockedB();
  if(!isBlocked)console.error('not blocked:',await Promise.race([send,new Promise(r=>setTimeout(()=>r('pending'),100))]));
  assert.equal(isBlocked,true,'the send waits for the transfer');
  await a.query('commit');
  assert.equal(await send,'المحادثة غير متاحة','the send re-checks after the transfer and is refused');
  await b.query('rollback');
  assert.equal(Number((await main.query('select count(*) n from naturecare_private.team_messages where client_key=$1',[id(8001)])).rows[0].n),0);
  // Back to team A for the next cases (a new period, so a new room).
  await main.query('reset role');
  await main.query('update public.marketer_memberships set team_id=$1 where id=$2',[c.teams.A,m1]);
  const room2=(await plain('m1',{})).thread;
  assert.notEqual(room2,room);

  // 2. R3: the first sender stamps first and holds the room's sequence row; the second waits and stamps after the commit.
  const start=(await plain('m1',{thread:room2})).seq;
  await open(a,'m1');
  const first=(await call(a,{thread:room2,body:'الأولى',key:id(8002)})).messages[0];
  const blocked2=await waiting(b);
  await open(b,'sup');
  const second=call(b,{team:c.teams.A,member:m1,thread:room2,body:'الثانية',key:id(8003),visit:id(7101)}).then(r=>r.messages[0]);
  assert.equal(await blocked2(),true,'the second sender waits on the room sequence');
  await a.query('commit');
  const s2=await second;
  await b.query('commit');
  assert.deepEqual([first.seq,s2.seq],[start+1,start+2],'sequence equals commit order');
  const delta=await plain('m1',{thread:room2,after:first.seq});
  assert.deepEqual(delta.messages.map(m=>m.id),[s2.id],'a client at the first message still gets the second');

  // 3. N16: a read mark (supervisor) and a send (marketer) at once: both finish, two sequence numbers, no deadlock.
  await open(a,'sup');
  const read=call(a,{team:c.teams.A,member:m1,thread:room2,seen:[first.id],visit:id(7101)});
  await open(b,'m1');
  const third=call(b,{thread:room2,body:'الثالثة',key:id(8004)});
  const [r1,r2]=await Promise.allSettled([read.then(async r=>{await a.query('commit');return r;}),third.then(async r=>{await b.query('commit');return r;})]);
  assert.deepEqual([r1.status,r2.status],['fulfilled','fulfilled'],JSON.stringify([r1.reason?.message,r2.reason?.message]));
  const finalSeq=Number((await main.query('select seq from naturecare_private.team_room_seq where thread=$1',[room2])).rows[0].seq);
  assert.equal(finalSeq,start+4);
  console.log('chat concurrency: transfer race refused, sequence follows commit order, read and send in parallel finish');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exitCode=1;});
