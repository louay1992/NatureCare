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

  // Pause a pickup at its captain lock until another connection is trying to
  // post a sale. The statement must agree with the receipt, even mid-ledger.
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({enabled:true,min:50,fee:10})]);
  await c.sell('Mira',id(910));
  const pendingSale=await c.place('Mira',id(911),[{product_id:id(1),qty:2,profit:10}]);
  await c.call('cap1',"select set_order_status($1,'in_delivery',null)",[pendingSale]);
  const revision=await c.one('select content_revision from orders where id=$1',[pendingSale]);
  await c.call('Mira','select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[id(912),100,c.area,10,'Test recipient','0933123456',null]);
  const captain=c.who('cap1');
  await b.query("select set_config('request.jwt.claims',$1,false)",[claims(captain.email,captain.uid)]);
  const book=await c.call('cap1','select captain_withdrawals()');
  const pickup=book.open.find(x=>x.id===id(912));
  await main.query('reset role;begin');
  let delivery,receipt;
  try{
   await main.query('select 1 from captains where id=$1 for update',[id(2)]);
   delivery=b.query('select captain_deliver_order($1,$2,null)',[pendingSale,revision]);
   delivery.catch(()=>{}); // Always wait for it after releasing the lock.
   for(let i=0;;i++){
    if((await a.query('select $1::int=any(pg_blocking_pids($2)) blocked',[main.processID,b.processID])).rows[0].blocked)break;
    assert.ok(i<200,'expected a collection waiting for the captain');
    await new Promise(resolve=>setTimeout(resolve,10));
   }
   receipt=await c.call('cap1','select captain_confirm_pickup($1,$2,$3)',[pickup.id,pickup.net,pickup.revision]);
   await main.query('commit');
  }catch(error){await main.query('rollback');throw error;}
  await delivery;
  const log=await c.call('cap1',"select captain_custody_log(null,null,null,null,'',true,0,10)");
  const entry=log.rows.find(x=>x.withdrawal_id===pickup.id);
  assert.deepEqual([receipt.custody_before,receipt.custody_after],[book.custody,book.custody-100]);
  assert.deepEqual([entry.before,entry.after],[receipt.custody_before,receipt.custody_after]);
  assert.equal((await c.one('select captain_withdrawals()')).custody,book.custody+140);
  console.log('A concurrent collection follows the payout in both the receipt and the custody statement.');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
