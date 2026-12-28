// Actual PostgreSQL only, isolated and empty: demonstrate inter-connection locks and shared resource guards.
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {seedPeerFixture,peerFixture:f,id,claims}=require('./captain-peer-fixture.cjs');
const {seedAccount,userId}=require('./database-fixture.cjs');
const args=(transfer,request,revision,action,payload={})=>[transfer,id(request),revision,action,JSON.stringify(payload)];
const sql='select peer_transfer_action($1,$2,$3,$4,$5::jsonb) result';
const cash=amount=>({kind:'cash',receiver_id:f.receiver,amount,currency:'ل.س',note:'تسليم مباشر'});
async function as(c,role){await c.query('reset role;set role authenticated');await c.query("select set_config('request.jwt.claims',$1,false)",[claims(f.emails[role]||role)]);}
async function tx(c,q,a){await c.query('begin');try{const r=await c.query(q,a);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}}
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must name a disposable empty PostgreSQL database');
 const main=new Client({connectionString:process.env.PG_TEST_URL}),a=new Client({connectionString:process.env.PG_TEST_URL}),b=new Client({connectionString:process.env.PG_TEST_URL});
 try{
  await Promise.all([main.connect(),a.connect(),b.connect()]);
  assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0,'refuse to modify a nonempty database');
  await seedPeerFixture({exec:q=>main.query(q),query:(q,p)=>main.query(q,p)});
  await Promise.all([as(a,'sender'),as(b,'sender')]);
  const request=args(id(8001),8101,0,'send',cash(500000));
  const duplicate=await Promise.all([a,b].map(c=>tx(c,sql,request)));
  assert.deepEqual(duplicate[0].rows,duplicate[1].rows);
  assert.equal((await main.query('select count(*)::int n from naturecare_private.peer_transfers')).rows[0].n,1);
  await Promise.all([as(a,'receiver'),as(b,'receiver')]);
  const accepted=await Promise.all([a,b].map(c=>tx(c,sql,args(id(8001),8102,1,'accept'))));
  assert.deepEqual(accepted[0].rows,accepted[1].rows);
  assert.equal((await main.query('select count(*)::int n from naturecare_private.custody_entries where peer_transfer_id=$1',[id(8001)])).rows[0].n,2);
  console.log('Peer cash: parallel retries reserve once and confirm once.');

  // Opposing transfers lock the same two captains in the same order.
  await as(a,'sender');await as(b,'receiver');
  await tx(a,sql,args(id(8002),8201,0,'send',cash(100000)));
  await tx(b,sql,args(id(8003),8301,0,'send',{...cash(100000),receiver_id:f.sender}));
  await as(a,'receiver');await as(b,'sender');
  const opposing=await Promise.allSettled([tx(a,sql,args(id(8002),8202,1,'accept')),tx(b,sql,args(id(8003),8302,1,'accept'))]);
  assert.ok(opposing.every(x=>x.status==='fulfilled'),opposing.map(x=>x.reason?.message).filter(Boolean).join('; '));
  assert.equal(Number((await main.query('select sum(amount) n from naturecare_private.custody_entries')).rows[0].n),1200000);
  console.log('Peer cash: opposing confirmations finish without a deadlock and conserve total custody.');

  // One available 500k balance cannot simultaneously cover a 300k peer hold and a 300k administration receipt.
  await as(a,'sender');await as(b,'admin');
  const cashRace=await Promise.allSettled([
   tx(a,sql,args(id(8004),8401,0,'send',cash(300000))),
   tx(b,'select receive_captain_payment($1,$2,$3,$4)',[id(8499),f.sender,300000,'تسديد متزامن']),
  ]);
  assert.equal(cashRace.filter(x=>x.status==='fulfilled').length,1);
  assert.ok(cashRace.filter(x=>x.status==='rejected').every(x=>x.reason.code!=='40P01'));
  console.log('Peer cash: a payment competing with a transfer cannot spend the reserved custody.');

  await Promise.all([as(a,'sender'),as(b,'sender')]);
  const stockPayload={kind:'stock',receiver_id:f.receiver,items:[{product_id:f.product,qty:30}],note:'ثلاثون قطعة'};
  const stockRace=await Promise.allSettled([
   tx(a,sql,args(id(8005),8501,0,'send',stockPayload)),tx(b,sql,args(id(8006),8601,0,'send',stockPayload)),
  ]);
  assert.equal(stockRace.filter(x=>x.status==='fulfilled').length,1);
  assert.ok(stockRace.filter(x=>x.status==='rejected').every(x=>x.reason.code!=='40P01'));
  assert.equal((await main.query('select sum(qty)::int n from stock_reservations where product_id=$1',[f.product])).rows[0].n,30);
  const winning=stockRace[0].status==='fulfilled'?id(8005):id(8006);
  await Promise.all([as(a,'receiver'),as(b,'receiver')]);
  const stockAccepted=await Promise.all([a,b].map(c=>tx(c,sql,args(winning,8701,1,'accept'))));
  assert.deepEqual(stockAccepted[0].rows,stockAccepted[1].rows);
  assert.deepEqual((await main.query('select qty from stock where product_id=$1 order by warehouse_id',[f.product])).rows.map(x=>x.qty),[20,35]);
  assert.equal((await main.query('select count(*)::int n from stock_movements where peer_transfer_id=$1',[winning])).rows[0].n,2);
  console.log('Peer stock: competing requests share one reservation pool and duplicate receipts post one pair of movements.');

  const requestSql='select peer_stock_request_action($1,$2,$3,$4,$5::jsonb) result';
  await as(a,'sender');
  await tx(a,requestSql,args(id(8801),8810,0,'request',{provider_id:f.receiver,items:[{product_id:f.product,qty:2}],note:'طلب بضاعة'}));
  await Promise.all([as(a,'receiver'),as(b,'receiver')]);
  const fulfils=await Promise.all([a,b].map(c=>tx(c,requestSql,args(id(8801),8811,1,'fulfill'))));
  assert.deepEqual(fulfils[0].rows,fulfils[1].rows);
  const requestedTransfer=fulfils[0].rows[0].result.transfer_id;
  assert.equal((await main.query('select count(*)::int n from naturecare_private.peer_transfers where id=$1',[requestedTransfer])).rows[0].n,1);
  assert.equal((await main.query('select sum(qty)::int n from stock_reservations where peer_transfer_id=$1',[requestedTransfer])).rows[0].n,2);
  await as(a,'sender');await tx(a,sql,args(requestedTransfer,8812,1,'accept'));
  assert.deepEqual((await main.query('select qty from stock where product_id=$1 order by warehouse_id',[f.product])).rows.map(x=>x.qty),[22,33]);
  console.log('Stock requests: parallel provider fulfilments create one held transfer; requester receipt posts one reverse-direction pair.');
  await tx(a,requestSql,args(id(8802),8820,0,'request',{provider_id:f.receiver,items:[{product_id:f.product,qty:1}]}));
  await as(a,'receiver');await as(b,'sender');
  const requestRace=await Promise.allSettled([
   tx(a,requestSql,args(id(8802),8821,1,'fulfill')),
   tx(b,requestSql,args(id(8802),8822,1,'cancel',{note:'لم يعد مطلوباً'})),
  ]);
  assert.equal(requestRace.filter(x=>x.status==='fulfilled').length,1);
  assert.ok(requestRace.filter(x=>x.status==='rejected').every(x=>x.reason.code!=='40P01'));
  const requestFinal=(await main.query('select status,transfer_id from naturecare_private.peer_stock_requests where id=$1',[id(8802)])).rows[0];
  assert.ok(['fulfilled','cancelled'].includes(requestFinal.status));
  assert.equal(!!requestFinal.transfer_id,requestFinal.status==='fulfilled');
  console.log('Stock requests: provider fulfilment racing requester cancellation has exactly one outcome and no deadlock.');

  // A lost acknowledgement may arrive after an administrator already reversed
  // the handover. Replay both sides against a fresh connection, then reconcile
  // each party, not just the combined balance (duplicate pairs also net to zero).
  const reopened=new Client({connectionString:process.env.PG_TEST_URL,statement_timeout:10000});
  try{
   await reopened.connect();
   for(const [transfer,payload] of [[id(8950),cash(10)],[id(8951),{...stockPayload,items:[{product_id:f.product,qty:1}]}]]){
    const make=args(transfer,8952,0,'send',payload),accept=args(transfer,8953,1,'accept');
    const undo=args(transfer,8954,2,'reverse',{note:'استعادة موثقة',returned:true});
    await as(a,'sender');
    const sent=await tx(a,sql,make);
    await as(a,'receiver');
    const arrived=await tx(a,sql,accept);
    await Promise.all([as(a,'admin'),as(b,'admin')]);
    const [first,second]=await Promise.all([a,b].map(c=>tx(c,sql,undo)));
    assert.deepEqual(first.rows,second.rows);
    await as(reopened,'sender');
    assert.deepEqual((await tx(reopened,sql,make)).rows,sent.rows);
    await assert.rejects(tx(reopened,sql,args(transfer,8952,0,'send',{...payload,note:'تعديل'})),/مفتاح الإرسال/);
    await assert.rejects(tx(reopened,sql,accept),/مفتاح الإرسال/);
    await as(reopened,'receiver');
    assert.deepEqual((await tx(reopened,sql,accept)).rows,arrived.rows);
    const net=payload.kind==='cash'
     ?'select count(*)::int n,sum(amount)::int net from naturecare_private.custody_entries where peer_transfer_id=$1 group by captain_id'
     :'select count(*)::int n,sum(qty)::int net from stock_movements where peer_transfer_id=$1 group by warehouse_id';
    assert.deepEqual((await main.query(net,[transfer])).rows,[{n:2,net:0},{n:2,net:0}]);
    assert.equal((await main.query('select 1 from stock_reservations where peer_transfer_id=$1',[transfer])).rowCount,0);
   }
   await as(a,'sender');await as(b,'receiver');
   await tx(a,sql,args(id(8960),8961,0,'send',cash(10)));
   const stop=args(id(8960),8962,1,'cancel',{note:'لم يتم التسليم'}),take=args(id(8960),8963,1,'accept');
   const race=await Promise.allSettled([tx(a,sql,stop),tx(b,sql,take)]);
   const acceptedCash=race[1].status==='fulfilled';
   assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
   assert.match(race.find(r=>r.status==='rejected').reason.message,/تغيّرت العملية/);
   await as(reopened,acceptedCash?'receiver':'sender');
   assert.deepEqual((await tx(reopened,sql,acceptedCash?take:stop)).rows,race.find(r=>r.status==='fulfilled').value.rows);
   assert.equal((await main.query('select 1 from naturecare_private.custody_entries where peer_transfer_id=$1',[id(8960)])).rowCount,acceptedCash?2:0);
  }finally{await reopened.end();}
  console.log('Peer transfers: reversal pairs reconcile per party; stale retries keep their original receipt and accept vs. cancel has one winner.');

  // New accounts have no earlier daily activity. Their 100 custody can cover two 40 holds, but the 60/day ceiling cannot.
  const dailySender='peer-daily-sender@example.test',dailyReceiver='peer-daily-receiver@example.test';
  for(const email of[dailySender,dailyReceiver])await seedAccount(main,email);
  await main.query(`insert into warehouses(id,name,province_id) values('${id(8911)}','Daily source','${f.province}'),('${id(8912)}','Daily destination','${f.province}');
   insert into captains(id,name,email,warehouse_id,auth_user_id) values
    ('${id(8901)}','Daily sender','${dailySender}','${id(8911)}','${userId(dailySender)}'),
    ('${id(8902)}','Daily receiver','${dailyReceiver}','${id(8912)}','${userId(dailyReceiver)}');
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
    values('${id(8921)}','Daily opening','0999890001','${id(8901)}','delivered',100,100,100,100,now(),'captain_sale');`);
  await as(main,'admin');await main.query('select peer_transfer_settings($1::jsonb)',[JSON.stringify({daily_limit:60})]);await main.query('reset role');
  await Promise.all([as(a,dailySender),as(b,dailySender)]);
  const dailyPayload={kind:'cash',receiver_id:id(8902),amount:40,currency:'ل.س'};
  const dailyRace=await Promise.allSettled([
   tx(a,sql,args(id(8903),8931,0,'send',dailyPayload)),tx(b,sql,args(id(8904),8941,0,'send',dailyPayload)),
  ]);
  assert.equal(dailyRace.filter(x=>x.status==='fulfilled').length,1);
  assert.ok(dailyRace.filter(x=>x.status==='rejected').every(x=>x.reason.code!=='40P01'&&/الحد اليومي/.test(x.reason.message)));
  const dailyContext=(await a.query('select peer_transfer_context() ctx')).rows[0].ctx;
  assert.equal(dailyContext.daily_used,40);assert.equal(dailyContext.daily_remaining,20);assert.equal(dailyContext.cash.held,40);
  assert.equal((await main.query('select count(*)::int n from naturecare_private.peer_transfers where sender_id=$1',[id(8901)])).rows[0].n,1);
  console.log('Peer daily limits: simultaneous 40 + 40 submissions against 60/day serialize on the captain; only one reserves.');
 }finally{await Promise.allSettled([a.end(),b.end(),main.end()]);}
})().catch(e=>{console.error(e);process.exitCode=1;});
