/* Stock and wallet commitments under real concurrent transactions.
   Destructive only to an explicitly supplied EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const c=await company('avrace',{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}},{availability:true});
  await Promise.all([a.connect(),b.connect()]);
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const w=c.who('Mira');
  for(const db of [a,b]){
   await db.query("set statement_timeout='10s';set role authenticated");
   await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);
  }
  const customer=JSON.stringify({name:'Mira',phone:'0933111111',address:'Mazza street 1'});
  const sku=id(4), list=JSON.stringify([{product_id:sku,qty:1,profit:0}]);
  await c.call('admin','select earnings_save_settings($1)',[JSON.stringify({personal_orders_enabled:true})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),w.uid]);
  await c.raw('update stock set qty=1 where product_id=$1',[sku]);
  const sq=await c.call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,list]);
  const walletItems=JSON.stringify([{product_id:sku,qty:1}]);
  const pq=await c.call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,walletItems]);
  const sale=(db,n,items=list)=>db.query('select commerce_submit_order($1,$2,$3,$4,$5,$6) oid',[id(n),sq.revision,c.province,c.area,customer,items]);
  const wallet=(db,n)=>db.query('select personal_order_submit($1,$2,$3,$4,$5,$6) oid',[id(n),pq.revision,c.teams.A,c.area,customer,walletItems]);
  // Require real overlap. A timer alone can let the second session start after commit.
  const overlap=async(first,second)=>{
   await a.query('begin');
   const oid=(await first()).rows[0].oid;
   const pending=Promise.allSettled([second()]);
   try{
    for(let i=0;;i++){
     if((await main.query('select $1::int=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).rows[0].blocked)break;
     assert.ok(i<200,'expected a blocked second transaction');
     await new Promise(resolve=>setTimeout(resolve,10));
    }
   }finally{await a.query('commit');}
   return [oid,(await pending)[0]];
  };
  const [order,replay]=await overlap(()=>sale(a,901),()=>sale(b,901));
  assert.equal(replay.value?.rows[0].oid,order,replay.reason?.message);
  await assert.rejects(sale(b,901,list.replace('"qty":1','"qty":2')),/بيانات مختلفة/);
  assert.equal(await c.count('select count(*) n from orders'),1);
  await c.deliver(order);
  for(const [key,rival] of [[902,wallet],[904,sale]]){
   await c.raw('update stock set qty=1 where product_id=$1',[sku]);
   const [winner,other]=await overlap(()=>wallet(a,key),()=>rival(b,key+1));
   assert.equal(other.reason?.hint,'availability',other.reason?.message);
   assert.equal(await c.balance('Mira'),938);
   await c.call('Mira','select personal_order_cancel($1)',[winner]);
   assert.equal(await c.balance('Mira'),1000);
  }
  await c.raw('update warehouses set is_main=false where is_main');
  await c.raw("insert into warehouses(id,name,is_main) values($1,'Main',true)",[id(811)]);
  await c.raw('update stock set qty=0 where product_id=$1',[sku]);
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,1)',[id(811),sku]);
  const wait=JSON.stringify([{...JSON.parse(list)[0],wait:{province_id:c.province,area_id:c.area,qty:1,short:1,hours:72}}]);
  const [,rival]=await overlap(()=>sale(a,906,wait),()=>sale(b,907,wait));
  assert.equal(rival.reason?.hint,'availability',rival.reason?.message);
  assert.equal(await c.count("select sum(qty) n from order_supply_claims where status='open'"),1);
  console.log('Concurrent retry, wallet, sale, and source stock verified.');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
