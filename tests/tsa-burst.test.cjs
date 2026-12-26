// Synthetic receipts only. Replay a bounded provider history against the full schema.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const wallet='TEST-ONLY-RECEIVING-WALLET';
test('TSA: 100 simultaneous open deposits, history continuity and a truncated burst',async t=>{
 let existing;
 if(process.env.PG_TEST_URL){
  const {Client}=require('pg');
  const pg=new Client({connectionString:process.env.PG_TEST_URL});
  assert.equal(new URL(process.env.PG_TEST_URL).hostname,'127.0.0.1');
  await pg.connect();t.after(()=>pg.end());
  assert.equal((await pg.query("select count(*) as n from pg_tables where schemaname='public'")).rows[0].n,'0');
  existing={query:(sql,args)=>pg.query(sql,args),exec:sql=>pg.query(sql)};
 }
 const c=await company('tsaburst',existing);
 const {db,raw,call,count}=c;
 if(!existing)t.after(()=>db.close());
 await raw("update naturecare_private.tsa_settings set wallet=$1,enabled=true,auto_limit=9000,last_ok=now(),previous_ids='{100}'",[wallet]);
 const batch=[];
 for(let n=0;n<100;n++){
  const role='cash'+n;
  await c.marketer(role,id(500+n),id(700+n),'Mira '+n,String(900080100+n).padStart(10,'0'),c.teams.A,'sup');
  const i=await call(role,'select tsa_payment($1,$2::jsonb)',['create',JSON.stringify({id:id(900+n),amount:500,kind:'deposit'})]);
  batch.push({tx:String(101+n),amount:'200',currency:'SYP',note:i.code,sender:'TEST-ONLY-SENDING-WALLET',at:new Date(i.created_at).toISOString()});
 }
 const seed={...batch[0],tx:'100',note:'earlier'};
 if(existing){
  // Race 100 independently authorized confirmations over a bounded pool.
  // The fake pg_net only stores job headers in this disposable database.
  const {Pool}=require('pg');
  const {claims}=require('./database-fixture.cjs');
  await db.exec(`reset role;
   create schema vault;
   create view vault.decrypted_secrets as select 'tsa_project_url' as name,'https://abcdefghijklmnopqrst.supabase.co'::text as decrypted_secret;
   create table net.tsa_messages(n bigserial,headers jsonb);
   create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
    returns bigint language sql as $$ insert into net.tsa_messages(headers) values($3) returning n $$;`);
  const pool=new Pool({connectionString:process.env.PG_TEST_URL,max:16});
  try{
   await Promise.all(batch.map(async(_,index)=>{
    const con=await pool.connect();
    try{
     const u=c.who('cash'+index);
     await con.query('set role authenticated');
     await con.query("select set_config('request.jwt.claims',$1,false)",[claims(u.email,u.uid)]);
     const {rows:[{i}]}=await con.query("select tsa_payment('sent',$1::jsonb) i",[JSON.stringify({id:id(900+index)})]);
     assert.ok(i.reported_at);
     assert.equal(i.status,'pending');
    }finally{con.release();}
   }));
  }finally{await pool.end();}
  assert.equal(await count('select count(*) n from net.tsa_messages'),1);
  assert.equal(await count("select count(*) n from naturecare_private.tsa_intents where reported_at is not null"),100);
  await raw('update naturecare_private.tsa_settings set nonce=null,nonce_until=null');
 }
 const finish=async rows=>{
  const lease=crypto.randomUUID();
  await raw("update naturecare_private.tsa_settings set lease=$1,lease_until=clock_timestamp()+interval '1 minute'",[lease]);
  const input=[lease,JSON.stringify({wallet,rows,lookups:[]})];
  await db.exec("reset role;set role service_role;set request.jwt.claims='{}'");
  assert.equal(await c.one("select tsa_finish($1,$2::jsonb)",input),true);
  assert.equal(await c.one("select tsa_finish($1,$2::jsonb)",input),false);
 };
 const credited=async()=>count("select count(*) as n from naturecare_private.ledger_entries where kind='shamcash_deposit'");
 const status=async state=>count("select count(*) as n from naturecare_private.tsa_intents where status=$1",[state]);
 const hasGap=async()=>!!(await raw('select gap_since from naturecare_private.tsa_settings'))[0].gap_since;
 // Exercise the existing capped, private outbox. The 100 financial writes
 // must all finish even when fewer than 100 notifications can be sent.
 await db.exec(`reset role;begin;
  create schema if not exists realtime;
  create table realtime.deliveries(payload jsonb,topic text,private boolean);
  create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$
    insert into realtime.deliveries values($1,$3,$4) $$;
  set local naturecare.realtime='on';`);
 const start=performance.now();
 await finish([seed,...batch]);
 await db.exec('reset role;set constraints all immediate');
 t.diagnostic('100 connected deposits including private signal flush and replay check in '+Math.round(performance.now()-start)+' ms (local, no provider latency)');
 const signals=await raw("select payload,topic,private from realtime.deliveries where payload->>'kind'='tsa'");
 assert.ok(signals.length>0&&signals.length<100);
 for(const msg of signals){
  assert.equal(msg.private,true);
  assert.match(msg.topic,/^seller:/);
  assert.deepEqual(msg.payload,{kind:'tsa',id:null,revision:null});
 }
 await db.exec('set constraints all deferred');
 await finish([seed,...batch]);
 assert.equal(await credited(),100);
 assert.equal(await status('paid'),100);
 assert.equal(await hasGap(),false);
 await db.exec('rollback;reset role;begin');
 await finish([seed,...batch.slice(0,49)]);
 assert.equal(await credited(),49);
 await finish(batch.slice(48,98));
 assert.equal(await credited(),98);
 await finish(batch.slice(50));
 await finish(batch.slice(50));
 assert.equal(await credited(),100);
 assert.equal(await status('paid'),100);
 assert.equal(await hasGap(),false);
 assert.equal(await count("select count(distinct user_id) n from naturecare_private.ledger_entries where kind='shamcash_deposit' and amount=200"),100);
 await db.exec('rollback;reset role;begin');
 await finish(batch.slice(0,50));
 await finish(batch.slice(50));
 assert.equal(await hasGap(),true);
 assert.equal(await credited(),0);
 assert.equal(await status('review'),100);
 await db.exec('rollback;reset role');
 await finish(batch.slice(50));
 await finish(batch.slice(50));
 assert.equal(await hasGap(),true);
 assert.equal(await credited(),0);
 assert.equal(await status('review'),50);
 assert.equal(await status('pending'),50);
});
