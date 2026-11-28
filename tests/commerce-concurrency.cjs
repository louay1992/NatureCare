/* Destructive only to an explicitly supplied EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 const one=async(c,q,args)=>Object.values((await c.query(q,args)).rows[0])[0];
 const as=async(c,email)=>{await c.query('reset role;set role authenticated');await c.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const tx=async(c,q,args)=>{await c.query('begin');try{const value=await one(c,q,args);await c.query('commit');return value;}catch(e){await c.query('rollback');throw e;}};
 try{
  await main.connect();assert.equal(Number(await one(main,"select count(*) from pg_tables where schemaname='public'")),0,'Refuse a nonempty database');
  await bootstrap({exec:q=>main.query(q),query:(q,args)=>main.query(q,args)});
  for(const email of ['boss@test','supervisor@test','marketer@test','captain@test'])await seedAccount(main,email);
  await main.query(`insert into admins(email,auth_user_id) values('boss@test','${userId('boss@test')}');
   insert into warehouses(id,name) values('${id(3)}','Disposable source');
   insert into captains(id,name,email,warehouse_id,auth_user_id) values('${id(2)}','Captain','captain@test','${id(3)}','${userId('captain@test')}');
   insert into delivery_provinces(id,name) values('${id(4)}','Province');
   insert into delivery_areas(id,province_id,name,captain_id,delivery_fee) values('${id(5)}','${id(4)}','Area','${id(2)}',7);
   insert into product_categories(id,name) values('${id(6)}','Category');
   insert into products(id,name,price,cost,active,category_id,app_published,marketer_profit_cap) values('${id(1)}','Product',100,40,true,'${id(6)}',true,20);
   insert into commerce_settings(id,supervisor_min,supervisor_max) values(true,5,15);
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values('${id(7)}','Team','TEAM123','${userId('supervisor@test')}',10);
   insert into marketers(id,name,phone) values('${id(8)}','Marketer','0900000000');
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id) values('${id(9)}','${userId('marketer@test')}','${id(7)}','Marketer','0900000000','${id(4)}','approved','${id(8)}');
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10);`);
  await Promise.all([a.connect(),b.connect()]);await Promise.all([a,b].map(c=>as(c,'marketer@test')));
  const items=JSON.stringify([{product_id:id(1),qty:7,profit:10}]),customer=JSON.stringify({name:'Disposable customer',phone:'0900000000',address:'Test address'});
  const quote=await one(a,'select commerce_quote_order($1,$2,$3::jsonb)',[id(4),id(5),items]);
  const submit=(c,key)=>tx(c,'select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,quote.revision,id(4),id(5),customer,items]);
  const duplicate=await Promise.all([submit(a,id(20)),submit(b,id(20))]);assert.equal(duplicate[0],duplicate[1],'one submission must create one order');
  const second=await submit(a,id(21));await Promise.all([a,b].map(c=>as(c,'captain@test')));
  const reserve=await Promise.allSettled([tx(a,"select set_order_status($1,'in_delivery',null)",[duplicate[0]]),tx(b,"select set_order_status($1,'in_delivery',null)",[second])]);
  assert.equal(reserve.filter(r=>r.status==='fulfilled').length,1,'only one order can reserve 7 of 10 units');
  assert.match(reserve.find(r=>r.status==='rejected').reason.message,/المتاحة غير كافية/);
  assert.equal(Number(await one(main,'select sum(qty) from stock_reservations')),7);
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),10,'reservation must not deduct physical stock');
  await as(main,'boss@test');const legacy=await one(main,"select create_order('Legacy','0900000001',null,$1,$2::jsonb)",[id(2),JSON.stringify([{product_id:id(1),qty:4,unit_price:120}])]);
  await assert.rejects(tx(a,'select deliver_order($1,null)',[legacy]),/محجوزة/,'legacy sales must not spend reserved stock');
  const winner=reserve[0].status==='fulfilled'?duplicate[0]:second;
  const delivery=await Promise.allSettled([a,b].map(c=>tx(c,'select deliver_order($1,null)',[winner])));
  assert.equal(delivery.filter(r=>r.status==='fulfilled').length,1,'delivery must deduct exactly once');
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),3);
  assert.equal(Number(await one(main,'select count(*) from stock_reservations')),0);
  assert.equal(Number(await one(main,'select count(*) from stock_movements where order_id=$1',[winner])),1);
  console.log('Real PostgreSQL verified: concurrent submit is idempotent; competing reservations cannot oversell; legacy sales cannot spend reserved stock; simultaneous delivery deducts once.');
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e);process.exitCode=1;});
