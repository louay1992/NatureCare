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

  const transfer=id(30),destination=id(31),receiver=id(32);
  await main.query('reset role');
  await main.query('update warehouses set is_main=false where is_main');
  await main.query('update warehouses set is_main=true where id=$1',[id(3)]);
  await main.query("insert into warehouses(id,name) values($1,'Disposable destination')",[destination]);
  await main.query("insert into captains(id,name,warehouse_id) values($1,'Destination captain',$2)",[receiver,destination]);
  await main.query('update stock set qty=10 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
  await as(a,'boss@test');
  await as(b,'captain@test');
  const transferSql='select stock_transfer_action($1,$2,$3,$4,$5::jsonb)';
  const args=(request,revision,action,payload)=>[transfer,id(request),revision,action,JSON.stringify(payload)];
  const products=[{product_id:id(1),qty:7}];
  await tx(a,transferSql,args(40,0,'create',{source_id:id(3),captain_id:receiver,items:products}));
  await a.query('begin');
  await one(a,transferSql,args(41,1,'prepare',{items:products}));
  const unreserved=winner===duplicate[0]?second:duplicate[0];
  const pendingSale=assert.rejects(tx(b,"select set_order_status($1,'in_delivery',null)",[unreserved]),/المتاحة غير كافية/);
  await a.query('commit');
  await pendingSale;
  await as(b,'boss@test');
  const dispatch=args(42,2,'dispatch',{reference:'RACE-TRANSFER'});
  const shipped=await Promise.all([tx(a,transferSql,dispatch),tx(b,transferSql,dispatch)]);
  assert.deepEqual(shipped.map(x=>x.revision),[3,3]);
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),3);
  assert.equal(Number(await one(main,'select count(*) from stock where warehouse_id=$1',[destination])),0);
  const counted=qty=>({items:[{product_id:id(1),received:qty,damaged:0,missing:0,excess:0}]});
  const first=args(43,3,'receive',counted(2));
  const received=await Promise.all([tx(a,transferSql,first),tx(b,transferSql,first)]);
  assert.deepEqual(received.map(x=>x.revision),[4,4]);
  const race=await Promise.allSettled([tx(a,transferSql,args(44,4,'receive',counted(3))),tx(b,transferSql,args(45,4,'receive',counted(3)))]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.match(race.find(r=>r.status==='rejected').reason.message,/تغيّرت/);
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[destination,id(1)])),5);
  assert.equal(Number(await one(main,'select count(*) from stock_movements where stock_transfer_id=$1',[transfer])),3);
  assert.deepEqual(await tx(a,transferSql,first),received[0],'retry after another receipt returns the original revision');
  await assert.rejects(tx(a,transferSql,args(43,3,'receive',counted(1))),/مفتاح الإرسال/);
  assert.equal(Number(await one(main,'select remaining from stock_transfer_items where transfer_id=$1',[transfer])),2);
  console.log('Real PostgreSQL verified: transfers share the sales stock lock; concurrent shipment and receipt retries post once; stale receipts cannot overwrite the count.');

  // NatureCare Club under real concurrency: points, the last reward unit, the last gift stock unit, delivery and challenges.
  await main.query('reset role');
  await main.query("insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at,expires_at) values($1,$2,100,100,now(),now()+interval '30 days') on conflict(order_id) do update set earned=100,remaining=100,debt_payment=0,reversed_at=null,expires_at=now()+interval '30 days'",[winner,id(9)]);
  await main.query("delete from naturecare_private.marketer_point_lots where member_id=$1 and order_id<>$2",[id(9),winner]);
  await main.query(`insert into marketer_rewards(id,name,kind,points,product_id,quantity,active) values
   ('${id(60)}','Last unit','gift',10,null,1,true),('${id(61)}','Sixty A','gift',60,null,5,true),('${id(62)}','Sixty B','gift',60,null,5,true),
   ('${id(63)}','Product gift','product',1,'${id(1)}',5,true)`);
  await main.query("insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,reward_id) values($1,'Race goal','prize',1,now()-interval '30 days',now()+interval '1 day',true,'orders',$2)",[id(64),id(63)]);
  const recipient=JSON.stringify({name:'Disposable recipient',phone:'0933000000',address:'Disposable address 10',province_id:id(4),area_id:id(5),note:'Call before arrival'});
  await Promise.all([a,b].map(c=>as(c,'marketer@test')));
  const redeem=(c,claim,reward,points)=>tx(c,'select marketer_club_redeem($1,$2,$3,$4::jsonb)',[claim,reward,points,recipient]);
  let r=await Promise.allSettled([redeem(a,id(70),id(60),10),redeem(b,id(71),id(60),10)]);
  assert.equal(r.filter(x=>x.status==='fulfilled').length,1,'only one marketer request can take the last reward unit');
  assert.match(r.find(x=>x.status==='rejected').reason.message,/غير متاح/);
  r=await Promise.allSettled([redeem(a,id(72),id(61),60),redeem(b,id(73),id(62),60)]);
  assert.equal(r.filter(x=>x.status==='fulfilled').length,1,'90 points cannot pay two rewards of 60');
  assert.match(r.find(x=>x.status==='rejected').reason.message,/لا تكفي/);
  await Promise.all([redeem(a,id(74),id(63),1),redeem(b,id(74),id(63),1)]);
  assert.equal(Number(await one(main,'select count(*) from naturecare_private.marketer_reward_claims where id=$1',[id(74)])),1,'the same claim submitted twice is one claim');
  assert.equal(Number(await one(main,"select coalesce(sum(remaining),0) from naturecare_private.marketer_point_lots where member_id=$1",[id(9)])),100-10-60-1);
  await redeem(a,id(75),id(63),1);
  await main.query('reset role');await main.query('update stock set qty=(select coalesce(sum(qty),0) from stock_reservations where warehouse_id=$1 and product_id=$2)+1 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
  const action=(c,claim,revision,act,captain=null,note='')=>tx(c,'select club_reward_action($1,$2,$3,$4,$5)',[claim,revision,act,captain,note]);
  r=await Promise.allSettled([redeem(a,id(78),id(63),1),redeem(b,id(79),id(63),1)]);
  assert.equal(r.filter(x=>x.status==='fulfilled').length,1,'automatic delivery requests cannot share the last stock unit');
  assert.match(r.find(x=>x.status==='rejected').reason.message,/غير متوفر/);
  const prepared=id(74);
  const physical=Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]));
  await Promise.all([a,b].map(c=>as(c,'captain@test')));
  const delivered=await Promise.allSettled([action(a,prepared,1,'deliver'),action(b,prepared,1,'deliver')]);
  assert.ok(delivered.every(x=>x.status==='fulfilled'),'a delivery retry is answered, not refused');
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),physical-1,'the gift leaves stock once');
  assert.equal(Number(await one(main,'select count(*) from stock_movements where note like $1',['تسليم جائزة النادي #%'])),1);
  await main.query('reset role');await main.query('update stock set qty=(select coalesce(sum(qty),0) from stock_reservations where warehouse_id=$1 and product_id=$2)+1 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
  await Promise.all([a,b].map(c=>as(c,'marketer@test')));
  await Promise.allSettled([tx(a,'select marketer_claim_goal($1,$2,$3::jsonb)',[id(76),id(64),recipient]),tx(b,'select marketer_claim_goal($1,$2,$3::jsonb)',[id(77),id(64),recipient])]);
  assert.equal(Number(await one(main,'select count(*) from naturecare_private.marketer_club_goal_awards where goal_id=$1',[id(64)])),1,'one challenge prize under concurrent claims');
  console.log('Real PostgreSQL verified: the Club cannot oversell the last reward unit or spend points twice, a repeated claim is one claim, gifts cannot share the last stock unit, delivery deducts once and a challenge pays one prize.');
  // The new wallet return path shares the real PostgreSQL order/balance/stock locks.
  await main.query('reset role');
  await main.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'marketer','Wallet race','0912345678')",[userId('marketer@test'),id(9400),userId('boss@test')]);
  await main.query('update commerce_settings set personal_orders_enabled=true where id');
  await main.query('update stock set qty=100 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
  await as(main,'boss@test');await one(main,"select earnings_admin_adjust($1,$2,'reward',1000,'Wallet return race')",[id(9401),userId('marketer@test')]);await main.query('reset role');
  await as(a,'marketer@test');
  const walletItems=JSON.stringify([{product_id:id(1),qty:3}]);
  const walletQuote=await one(a,'select personal_order_quote($1,$2,$3::jsonb)',[id(7),id(5),walletItems]);
  const walletOrder=await tx(a,'select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(9402),walletQuote.revision,id(7),id(5),customer,walletItems]);
  await as(a,'captain@test');await tx(a,"select set_order_status($1,'in_delivery',null)",[walletOrder]);await tx(a,'select deliver_order($1,null)',[walletOrder]);
  await Promise.all([a,b].map(c=>as(c,'boss@test')));
  let returnContext=await one(a,'select personal_return_context($1)',[walletOrder]);
  const returnSQL='select personal_return_submit($1,$2,$3,$4::jsonb,$5,true)';
  const returnArgs=key=>[id(key),walletOrder,returnContext.revision,JSON.stringify([{item_id:returnContext.items[0].item_id,qty:1}]),'Concurrent returned piece'];
  const walletRace=await Promise.allSettled([tx(a,returnSQL,returnArgs(9403)),tx(b,returnSQL,returnArgs(9404))]);
  assert.equal(walletRace.filter(x=>x.status==='fulfilled').length,1,'the same revision cannot refund the same piece twice under distinct requests');
  assert.match(walletRace.find(x=>x.status==='rejected').reason.message,/تغيّرت كميات/);
  returnContext=await one(a,'select personal_return_context($1)',[walletOrder]);
  const exactRetry=returnArgs(9405),duplicates=await Promise.all([tx(a,returnSQL,exactRetry),tx(b,returnSQL,exactRetry)]);
  assert.equal(duplicates[0].id,duplicates[1].id,'concurrent exact retries return the same receipt');
  returnContext=await one(a,'select personal_return_context($1)',[walletOrder]);
  const last=await Promise.allSettled([tx(a,returnSQL,returnArgs(9406)),tx(b,"select return_order($1,true,'Return the rest')",[walletOrder])]);
  assert.equal(last.filter(x=>x.status==='fulfilled').length,1,'partial and full return share one order lock');
  assert.equal(Number(await one(main,'select sum(amount) from naturecare_private.personal_returns where order_id=$1',[walletOrder])),330);
  assert.equal(Number(await one(main,"select sum(amount) from naturecare_private.ledger_entries where order_id=$1 and kind='personal_order_refund'",[walletOrder])),330);
  assert.equal(Number(await one(main,"select sum(amount) from naturecare_private.ledger_entries where order_id=$1 and kind in ('order_profit','order_return')",[walletOrder])),0);
  assert.equal(Number(await one(main,'select sum(amount) from captain_payments where wallet_order_id=$1',[walletOrder])),7);
  assert.equal(Number(await one(main,'select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),100);
  await main.query('reset role');await one(main,'select naturecare_private.personal_restore_validate()');
  // A lost-reply retry racing its original submission (looked up before the account check) still makes one order and one hold.
  await Promise.all([a,b].map(c=>as(c,'marketer@test')));
  const raceQuote=await one(a,'select personal_order_quote($1,$2,$3::jsonb)',[id(7),id(5),walletItems]);
  const raceArgs=[id(9407),raceQuote.revision,id(7),id(5),customer,walletItems];
  const submitted=await Promise.all([a,b].map(c=>tx(c,'select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',raceArgs)));
  assert.equal(submitted[0],submitted[1],'one personal order for one request id');
  assert.equal(Number(await one(main,"select count(*) from naturecare_private.ledger_entries where order_id=$1 and kind='personal_order_hold'",[submitted[0]])),1);
  assert.equal(Number(await one(main,'select balance from captain_balances where captain_id=$1',[id(2)])),Number(await one(main,'select naturecare_private.custody_balance($1)',[id(2)])),'captain balance stays the custody ledger');
  console.log('Real PostgreSQL verified: wallet return revisions serialize, exact retries post once, partial/full return races refund all goods once, reverse only their saved shares and preserve the captain fee; a racing submission retry makes one order and one hold.');

  // Both checkout generations and wallet purchases lock membership at INSERT, after their unlocked quote.
  const memberStateSQL='select admin_set_marketer_membership_active($1,$2,$3,$4)';
  const memberToken=()=>one(main,'select decided_at::text from marketer_memberships where id=$1',[id(9)]);
  const pidA=await one(a,'select pg_backend_pid()'),pidB=await one(b,'select pg_backend_pid()');
  await Promise.all([a,b].map(c=>c.query("set lock_timeout='8s';set statement_timeout='10s'")));
  const waitBlocked=async(blocked,blocker)=>{
   const deadline=Date.now()+5000;
   while(Date.now()<deadline){
    if(await one(main,'select $2=any(pg_blocking_pids($1))',[blocked,blocker]))return;
    await new Promise(resolve=>setTimeout(resolve,25));
   }
   throw Error('Expected the membership operation to wait for the other transaction');
  };
  const outcome=promise=>promise.then(value=>({value}),error=>({error}));
  const membershipItems=JSON.stringify([{product_id:id(1),qty:1,profit:10}]);
  for(const version of [1,2,3]){
   const wallet=version===3,label=wallet?'wallet':`v${version}`;
   const suffix=version===1?'':'_v2';
   const quoteSQL=wallet?'select personal_order_quote($1,$2,$3::jsonb)':`select commerce_quote_order${suffix}($1,$2,$3::jsonb)`;
   const submitSQL=wallet?'select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)':`select commerce_submit_order${suffix}($1,$2,$3,$4,$5::jsonb,$6::jsonb)`;
   const region=wallet?id(7):id(4),basket=wallet?JSON.stringify([{product_id:id(1),qty:1}]):membershipItems;
   await as(a,'boss@test');await tx(a,memberStateSQL,[id(9),true,id(7),await memberToken()]);
   await as(b,'marketer@test');
   const q=await one(b,quoteSQL,[region,id(5),basket]);
   const blockedRequest=id(9500+version),blockedArgs=[blockedRequest,q.revision,region,id(5),customer,basket];
   const ordersBefore=Number(await one(main,'select count(*) from orders'));
   const balanceBefore=Number(await one(main,'select naturecare_private.ledger_balance($1)',[userId('marketer@test')]));
   await a.query('begin');await one(a,memberStateSQL,[id(9),false,id(7),await memberToken()]);
   const waitingSubmit=outcome(tx(b,submitSQL,blockedArgs));
   try{await waitBlocked(pidB,pidA);await a.query('commit');}finally{await a.query('rollback');}
   const refused=await waitingSubmit;
   assert.ok(refused.error,`${label}: an uncommitted suspension must block checkout and then refuse it`);
   assert.match(refused.error.message,/عضوية فعالة/);
   assert.equal(Number(await one(main,'select count(*) from order_submissions where request_id=$1',[blockedRequest])),0,'a refused insertion rolls back its submission key');
   assert.equal(Number(await one(main,'select count(*) from orders')),ordersBefore,'the refused transaction creates no order');
   assert.equal(Number(await one(main,'select naturecare_private.ledger_balance($1)',[userId('marketer@test')])),balanceBefore,'a refused wallet order cannot hold money');

   await tx(a,memberStateSQL,[id(9),true,id(7),await memberToken()]);
   await as(a,'marketer@test');await as(b,'boss@test');
   const currentQuote=await one(a,quoteSQL,[region,id(5),basket]);
   if(wallet)assert.ok(Number(await one(main,'select naturecare_private.ledger_balance($1)',[userId('marketer@test')]))>=currentQuote.total,'the wallet race starts with enough available funds');
   await a.query('begin');
   const accepted=await one(a,submitSQL,[id(9510+version),currentQuote.revision,region,id(5),customer,basket]);
   const waitingSuspend=outcome(tx(b,memberStateSQL,[id(9),false,id(7),await memberToken()]));
   try{await waitBlocked(pidB,pidA);await a.query('commit');}finally{await a.query('rollback');}
   const stopped=await waitingSuspend;assert.ifError(stopped.error);
   assert.equal(await one(main,'select status from marketer_memberships where id=$1',[id(9)]),'suspended');
   if(wallet)assert.equal(await one(main,'select buyer_id from naturecare_private.personal_orders where order_id=$1',[accepted]),userId('marketer@test'),'the earlier wallet purchase survives suspension');
   else assert.equal(await one(main,'select membership_id from orders where id=$1',[accepted]),id(9),`${label}: the earlier accepted order survives suspension`);
  }
  // A concurrent phone/profile or team edit cannot deadlock reactivation via an inverted row lock.
  await as(a,'boss@test');await b.query('reset role');
  for(const [table,key] of [['marketers',id(8)],['sales_teams',id(7)]]){
   const token=await memberToken();
   await b.query('begin');await b.query(`update public.${table} set name=name where id=$1`,[key]);
   try{await assert.rejects(tx(a,memberStateSQL,[id(9),true,id(7),token]),/تحديث جارٍ/);}
   finally{await b.query('rollback');}
   assert.equal(await memberToken(),token,'a busy eligibility record cannot change the membership decision');
  }
  await tx(a,memberStateSQL,[id(9),true,id(7),await memberToken()]);
  assert.equal(await one(main,'select status from marketer_memberships where id=$1',[id(9)]),'approved');
  console.log('Real PostgreSQL verified: v1, v2 and wallet checkout cannot cross membership suspension, earlier orders survive, and busy profile/team edits give a retry without changing the decision.');
  await require('./support/dispatch-replays.cjs')({main,a,b,as,one,tx,customer});
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e);process.exitCode=1;});
