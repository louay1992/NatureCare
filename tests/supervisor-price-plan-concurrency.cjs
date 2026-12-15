// Requires a freshly created, disposable PostgreSQL database. The shared
// fixtures execute every migration and assert that neither heap is rewritten.
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {Client}=require('pg');
const {company,id}=require('./goals-fixture.cjs');
const {claims}=require('./database-fixture.cjs');
const {priorPrices}=require('./supervisor-price-plan-fixture.cjs');

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL,statement_timeout:30000}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::integer n from pg_tables where schemaname='public'")).rows[0].n,0,
   'Refuse a nonempty database');
  const db={exec:sql=>main.query(sql),query:(sql,args)=>main.query(sql,args)};
  const archived=priorPrices(db,2000);
  const c=await company('prace',db,{availability:true,beforeMigration:archived.beforeMigration});
  await archived.assertPreserved();
  const team=c.teams.A,rose=id(1);
  await c.marketer('m',id(91),id(92),'Mira','0900000401',team,'sup');
  await c.raw('update products set price=600 where id=$1',[rose]);
  const book=()=>c.call('sup','select supervisor_pricing_book($1)',[team]);
  const row=async()=> (await book()).products.find(x=>x.id===rose);
  const prepare=async plan=>{
   const revision=(await book()).revision;
   const preview=await c.call('sup','select supervisor_price_plan($1,$2,$3)',[team,plan,revision]);
   return ['select supervisor_price_apply($1,$2,$3)',[team,plan,preview.revision]];
  };
  const amount={kind:'amount',product:rose,amount:50},bulk={kind:'percent',rate:11,category:null};
  await Promise.all([a.connect(),b.connect()]);
  const login=async(client,role)=>{
   await client.query('reset role');
   if(!role)return;
   const w=c.who(role);
   await client.query('set role authenticated');
   await client.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);
  };
  // Observe the wait from the third session before committing the competing
  // transaction. The blocked caller must repeat all checks with fresh values.
  const stale=async(left,right,message)=>{
   await Promise.all([login(a,left[0]),login(b,right[0])]);
   await a.query('begin');
   let pending;
   try{
    await a.query(...left[1]);
    pending=b.query(...right[1]).then(()=>null,err=>err);
    let waited=false;
    for(let i=0;i<200;i++){
     const [{waiting}]=await c.raw('select $1::integer=any(pg_blocking_pids($2::integer)) waiting',[a.processID,b.processID]);
     if(waiting){waited=true;break;}
     await delay(20);
    }
    assert.ok(waited,'observed the second operation waiting for the first transaction');
    await a.query('commit');
    const error=await pending;
    assert.ok(error,'stale review was not allowed to commit');
    assert.match(error.message,message);
   }catch(error){
    await a.query('rollback');
    await pending;
    throw error;
   }
  };

  // A concurrent full reset must not erase a freshly saved individual amount.
  await stale(['sup',await prepare(amount)],['sup',await prepare(bulk)],/المعاينة/);
  assert.equal((await row()).before,650);
  assert.equal((await book()).margin,10);

  // The pin and the strategy share the same write lock and revision.
  const pin=['select supervisor_pricing_preference($1,$2,$3)',
   [team,{kind:'product',id:rose,locked:true},(await book()).revision]];
  await stale(['sup',pin],['sup',await prepare({kind:'strategy',strategy:'fast',category:null})],/المعاينة/);
  assert.equal((await row()).locked,true);
  assert.equal((await row()).before,650);

  // An administration price change while a save waits for product rows
  // invalidates the entire previous review, even for an already pinned family.
  await stale([null,['update products set price=900 where id=$1',[rose]]],['sup',await prepare(bulk)],/المعاينة/);
  assert.equal((await row()).before,975);
  assert.equal((await row()).locked,true);
  const unlock={kind:'product',id:rose,locked:false};
  await c.call('sup','select supervisor_pricing_preference($1,$2,$3)',[team,unlock,(await book()).revision]);

  // A customer order must not go through at a price the marketer did not see.
  const cart=JSON.stringify([{product_id:rose,qty:1,profit:2}]);
  const quote=()=>c.call('m','select commerce_quote_order($1,$2,$3)',[c.province,c.area,cart]);
  const customer={name:'Sam',phone:'0933111111',address:'Mazza test'};
  const submit=['select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(95),(await quote()).revision,c.province,c.area,customer,cart]];
  await stale(['sup',await prepare(bulk)],['m',submit],/تغيّر/);
  assert.equal(await c.count('select count(*) n from orders where membership_id=$1',[c.members.m]),0);
  const latest=await quote();
  assert.equal(latest.items[0].price,999);
  submit[1][1]=latest.revision;
  const order=await c.call('m',...submit);
  assert.equal(await c.call('m',...submit),order);
  assert.equal(await c.count('select count(*) n from orders where membership_id=$1',[c.members.m]),1);

  // Re-read tightened limits after the lock, not the values read by the UI.
  await stale([null,['update commerce_settings set supervisor_max=11 where id']],['sup',await prepare({...bulk,rate:12})],/حدود الإدارة/);
  assert.equal((await row()).before,999);
  await archived.assertPreserved();
  console.log('2,000 previous invoices and both heaps unchanged. Five locked pricing and checkout races passed.');
 }finally{await Promise.allSettled(clients.map(client=>client.end()));}
})().catch(error=>{console.error(error);process.exitCode=1;});
