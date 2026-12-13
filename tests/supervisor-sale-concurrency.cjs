/* «مشرفة NatureCare», review NC355-39: her own sale under real concurrent transactions. A submission that waits while
   her primary team is reassigned records nothing on the old team. Destructive only to an EMPTY disposable database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,hold]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}};
  const c=await company('ssc',db);
  await Promise.all([a.connect(),hold.connect()]);
  const on=async(client,who,q,args)=>{
   const w=c.who(who);
   await client.query('reset role');
   await client.query('set role authenticated');await client.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);
   await client.query('begin');
   try{const value=Object.values((await client.query(q,args)).rows[0]??{x:null})[0];await client.query('commit');return value;}
   catch(e){await client.query('rollback');throw e;}
  };
  const sup=c.who('sup').uid;
  await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[sup,c.teams.B]);
  await c.raw('insert into naturecare_private.supervisor_profiles(user_id,primary_team_id) values ($1,$2)',[sup,c.teams.A]);
  const items=JSON.stringify([{product_id:id(1),qty:1,profit:0}]);
  const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
  const quote=()=>on(a,'sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
  const submit=(key,rev)=>on(a,'sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,rev,c.province,c.area,customer,items]);
  const onA=await quote();
  assert.equal(onA.team_id,c.teams.A);

  // 1. Her submission waits (another sale holds the submit lock) while the administration gives team A to another supervisor.
  await hold.query('select pg_advisory_lock(61371,1)');
  const waiting=submit(id(5201),onA.revision).then(v=>({order:v}),e=>({error:e.message}));
  for(let i=0;i<100;i++){
   if(Number((await main.query("select count(*) n from pg_locks where locktype='advisory' and not granted")).rows[0].n))break;
   await new Promise(r=>setTimeout(r,50));
  }
  await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]);
  await hold.query('select pg_advisory_unlock(61371,1)');
  const stale=await waiting;
  assert.match(stale.error??'',/تغيّر/,'the submission priced on team A is refused once A is no longer hers: '+JSON.stringify(stale));
  assert.equal(Number((await c.raw('select count(*) n from orders where seller_auth_id=$1',[sup]))[0].n),0,'nothing is recorded on the old team');

  // 2. A fresh review on her new primary team (B) sells on B, and a lost reply returns the same order.
  const onB=await quote();
  assert.equal(onB.team_id,c.teams.B);
  const order=await submit(id(5202),onB.revision);
  assert.equal((await c.raw('select origin_team_id from orders where id=$1',[order]))[0].origin_team_id,c.teams.B);
  assert.equal(await submit(id(5202),onB.revision),order);
  console.log('supervisor sale concurrency: all checks passed');
 }finally{await Promise.all(clients.map(x=>x.end().catch(()=>{})))}
})().catch(e=>{console.error(e);process.exit(1)});
