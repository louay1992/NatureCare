/* Runs only against an explicitly supplied, EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict'),{Client}=require('pg');
const {prepare,as,one,id}=require('./cash-withdrawal-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const adapters=clients.map(c=>({query:(q,args)=>c.query(q,args),exec:q=>c.query(q)}));
 const [main,a,b]=adapters;
 const tx=async(db,q,args)=>{await db.exec('begin');try{const value=await one(db,q,args);await db.exec('commit');return value;}catch(e){await db.exec('rollback');throw e;}};
 try{
  await clients[0].connect();assert.equal(Number(await one(main,"select count(*) from pg_tables where schemaname='public'")),0,'Refuse to modify a nonempty database');
  await prepare(main);await Promise.all(clients.slice(1).map(c=>c.connect()));
  await Promise.all([a,b].map(db=>as(db,'marketer')));
  const reserve=await Promise.allSettled([a,b].map((db,i)=>tx(db,'select cash_request_withdrawal($1,$2,300)',[id(100+i),id(5)])));
  assert.equal(reserve.filter(r=>r.status==='fulfilled').length,1,'two requests cannot reserve 600 from a 400 balance');
  const reserved=reserve.find(r=>r.status==='fulfilled').value;
  await as(main,'marketer');assert.equal((await one(main,'select cash_my_wallet()')).reserved,300);
  await one(main,'select cash_cancel_withdrawal($1)',[reserved]);
  const duplicate=await Promise.all([a,b].map(db=>tx(db,'select cash_request_withdrawal($1,$2,200)',[id(102),id(5)])));
  assert.equal(duplicate[0],duplicate[1]);await one(main,'select cash_cancel_withdrawal($1)',[id(102)]);

  // A second marketer earns through a different captain, preserving the first captain's 500 custody.
  await main.exec('reset role');await main.exec(`insert into orders(id,customer_name,customer_phone,captain_id,marketer_id,status,items_total,list_total,total,owed_amount,delivery_fee,delivered_at)
   values('${id(120)}','Another synthetic customer','0000000003','${id(12)}','${id(18)}','delivered',500,500,500,500,0,now());
   insert into order_items(order_id,product_id,qty,unit_price,list_price) values('${id(120)}','${id(1)}',1,500,500);`);
  await as(main,'marketer');await one(main,'select cash_request_withdrawal($1,$2,300)',[id(103),id(5)]);
  await as(main,'other');await one(main,'select cash_request_withdrawal($1,$2,300)',[id(104),id(5)]);
  await Promise.all([a,b].map(db=>as(db,'captain')));
  const settlements=await Promise.allSettled([a,b].map((db,i)=>tx(db,'select cash_deliver_withdrawal($1,300)',[id(103+i)])));
  assert.equal(settlements.filter(r=>r.status==='fulfilled').length,1,'one captain cannot pay 600 from 500 custody');
  const winner=settlements.find(r=>r.status==='fulfilled').value;
  assert.equal(winner.captain_before,500);assert.equal(winner.captain_after,200);
  const retries=await Promise.all([a,b].map(db=>tx(db,'select cash_deliver_withdrawal($1,300)',[winner.request_id])));
  assert.deepEqual(retries[0],retries[1]);assert.deepEqual(retries[0],winner);
  await main.exec('reset role');assert.equal(Number(await one(main,'select count(*) from cash_withdrawal_receipts')),1);
  assert.equal(Number(await one(main,'select sum(amount) from cash_withdrawal_receipts')),300);
  await as(main,'admin');assert.equal((await one(main,'select cash_withdrawal_reconciliation($1)',[winner.request_id])).matched,true);
  console.log('Real PostgreSQL verified: competing wallet reservations, duplicate requests, competing custody payouts and duplicate settlement retries preserve exactly one equal debit pair.');
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e);process.exitCode=1;});
