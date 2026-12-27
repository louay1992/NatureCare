// The console and the captain on one follow-up at the same moment (20261231033000_followup_result.sql), in real transactions.
// PGlite has one connection, so these cases live here: bash scripts/ci/postgres-17.sh followup_result node tests/followup-result-concurrency.cjs
// The captain's own functions and the minute job lock the follow-up first and then write a notice that names the order; the
// console's result locks the order first. Neither may ever stop the other (deadlock), whichever came first.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {consolePeople,uid,email}=require('./support/console-people.cjs');

(async()=>{
 const connectionString=process.env.PG_TEST_URL;
 if(!connectionString)throw Error('PG_TEST_URL must identify an empty disposable database');
 const [main,a,b]=Array.from({length:3},()=>new Client({connectionString,statement_timeout:20000}));
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0,'Refusing a nonempty database');
  const {raw,order,postpone}=await consolePeople({db:{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}}});
  await Promise.all([a.connect(),b.connect()]);
  const sign=async(client,who,fn)=>{
   await client.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email(who),uid(who)),'/rpc/'+fn]);
   await client.query('set role authenticated');
  };
  const settled=p=>p.then(r=>({ok:Object.values(r.rows[0])[0]}),e=>({code:e.code,message:e.message}));
  const result=(client,f,request=randomUUID())=>settled(client.query("select admin_followup_result(p_id=>$1,p_result=>'no_answer',p_expected_version=>$2,p_request=>$3)",[f.id,f.version,request]));
  const held=async client=>{
   for(let i=0;i<200;i++){
    if((await main.query("select from pg_stat_activity where pid=$1 and wait_event_type='Lock'",[client.processID])).rowCount)return;
    await new Promise(done=>setTimeout(done,25));
   }
   throw Error('the second did not wait for the first');
  };
  const lines=async o=>(await raw('select count(*)::int n from order_events where order_id=$1',[o]))[0].n;
  let next=0;
  const check=async(name,fn)=>{
   const o=await order(++next),f=await postpone(o,20);
   try{await fn(f,o);console.log('ok   '+name);}
   finally{for(const client of [a,b])await client.query('rollback;reset role');}
  };

  // The first holds the follow-up, as both functions do before anything else; the console holds the order and waits for it.
  const behind=async(f,who,fn,sql,args)=>{
   await a.query('begin');await a.query('select from naturecare_private.order_followups where id=$1 for update',[f.id]);
   await sign(b,'followupsWrite','admin_followup_result');
   const console_=result(b,f);await held(b);
   if(who)await sign(a,who,fn);
   const first=await settled(a.query(sql,args));
   await a.query(first.code?'rollback':'commit');
   return [first,await console_];
  };
  await check('the captain records a cancellation the customer asked for: his is kept, the console is told the follow-up changed',async(f,o)=>{
   const [captain,admin]=await behind(f,'captain','captain_followup_outcome','select captain_followup_outcome($1,$2)',[f.id,'cancel_requested']);
   assert.equal(captain.ok?.outcome,'cancel_requested',captain.message);
   assert.deepEqual(admin,{code:'PT409',message:'تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة'});assert.equal(await lines(o),0);
  });
  await check('the minute job reminds the captain: both are done',async(f,o)=>{
   await raw("update naturecare_private.order_followups set due_at=now()-interval '1 minute' where id=$1",[f.id]);
   const [job,admin]=await behind(f,null,null,'select naturecare_private.followups_tick()');
   assert.equal(job.ok,1,job.message);assert.equal(admin.ok?.outcome,'no_answer',admin.message);assert.equal(await lines(o),1);
  });
  // The first result is still open when the second arrives.
  const twice=async(f,requests)=>{
   for(const client of [a,b])await sign(client,'followupsWrite','admin_followup_result');
   await a.query('begin');const first=await result(a,f,requests[0]),second=result(b,f,requests[1]);
   await held(b);await a.query('commit');
   return [first,await second];
  };
  await check('one press sent twice: one result, the same answer',async(f,o)=>{
   const request=randomUUID(),[first,second]=await twice(f,[request,request]);
   assert.equal(first.ok?.version,2,first.message);assert.deepEqual(second,first);assert.equal(await lines(o),1);
  });
  await check('two employees at once: the first is kept, the second is told',async(f,o)=>{
   const [first,second]=await twice(f,[randomUUID(),randomUUID()]);
   assert.equal(first.ok?.version,2,first.message);assert.equal(second.code,'PT409');assert.equal(await lines(o),1);
  });
 }finally{await Promise.allSettled([main,a,b].map(client=>client.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
