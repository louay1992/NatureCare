const {test}=require('node:test');
const assert=require('node:assert/strict');
const {seedPeerFixture,peerFixture:f,peerAs,peerOne,peerAction,id}=require('./captain-peer-fixture.cjs');
const request=(db,key,op,rev,action,payload={})=>peerOne(db,'select peer_stock_request_action($1,$2,$3,$4,$5::jsonb)',[id(key),id(op),rev,action,JSON.stringify(payload)]);
const requestDetails=(db,key)=>peerOne(db,'select peer_stock_request_details($1)',[id(key)]);
const cash=amount=>({kind:'cash',receiver_id:f.receiver,amount,currency:'ل.س',note:'عهدة'});
const stock=qty=>({kind:'stock',receiver_id:f.receiver,items:[{product_id:f.product,qty}],note:'مناقلة'});
const raw=async(db,sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
const one=peerOne;
async function setup(){const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();try{await seedPeerFixture(db);return db;}catch(e){await db.close();throw e;}}

test('stock request reserves nothing; provider fulfils once into a pending reverse-direction transfer, requester confirms physical receipt',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'sender');
  const payload={provider_id:f.receiver,items:[{product_id:f.product,qty:3}],note:'احتاج ثلاث قطع'};
  const created=await request(db,9000,9010,0,'request',payload);assert.equal(created.status,'requested');assert.equal(created.transfer_id,null);
  assert.deepEqual(await request(db,9000,9010,0,'request',payload),created);
  const mine=await requestDetails(db,9000);assert.equal(mine.allocated_transfer_id,undefined);assert.equal(mine.items[0].available,undefined);
  await raw(db,'select 1');assert.equal(Number(await one(db,'select count(*) from stock_reservations')),0);assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_transfers')),0);
  await peerAs(db,'other');await assert.rejects(requestDetails(db,9000),/غير متاح/);
  assert.equal((await one(db,'select peer_stock_request_page()')).total,0);
  await peerAs(db,'sender');await assert.rejects(request(db,9000,9011,1,'fulfill'),/المزوّد/);
  await peerAs(db,'receiver');
  const incoming=await one(db,'select peer_stock_request_page($1::jsonb)',[JSON.stringify({direction:'incoming',status:'requested'})]);assert.equal(incoming.total,1);assert.equal(incoming.incoming_count,1);
  const review=await requestDetails(db,9000);assert.equal(review.items[0].available,5);assert.deepEqual(review.actions.sort(),['fulfill','reject']);
  const fulfilled=await request(db,9000,9011,1,'fulfill',{note:'حضّرتها للتسليم'});assert.equal(fulfilled.status,'fulfilled');assert.ok(fulfilled.transfer_id);
  assert.deepEqual(await request(db,9000,9011,1,'fulfill',{note:'حضّرتها للتسليم'}),fulfilled);
  const pending=await one(db,'select peer_transfer_details($1)',[fulfilled.transfer_id]);assert.equal(pending.status,'pending');assert.equal(pending.sender_id,f.receiver);assert.equal(pending.receiver_id,f.sender);
  assert.equal((await one(db,"select peer_transfer_context('stock')")).products.find(p=>p.id===f.product).reserved,3);
  await peerAs(db,'sender');await peerAction(db,fulfilled.transfer_id,9012,1,'accept');
  await raw(db,'select 1');assert.deepEqual((await db.query('select qty from stock where product_id=$1 order by warehouse_id',[f.product])).rows.map(r=>r.qty),[53,2]);
  assert.equal(Number(await one(db,'select count(*) from stock_movements where peer_transfer_id=$1',[fulfilled.transfer_id])),2);
  assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_transfers')),1);
  await peerAs(db,'admin');assert.equal((await one(db,'select peer_stock_request_page()')).total,1);
  await assert.rejects(request(db,9000,9013,2,'cancel',{note:'بعد التجهيز'}),/غير مسموح/);
 }finally{await db.close();}
});

test('stock request shortage, changed mappings, cancellation and provider rejection leave no orphan holds or movements',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'sender');
  await assert.rejects(request(db,9100,9110,0,'request',{provider_id:f.other,items:[{product_id:f.product,qty:1}]}),/المحافظة/);
  await request(db,9100,9110,0,'request',{provider_id:f.receiver,items:[{product_id:f.product,qty:6}]});
  await peerAs(db,'receiver');await assert.rejects(request(db,9100,9111,1,'fulfill'),/غير كافية/);
  assert.equal((await requestDetails(db,9100)).status,'requested');
  await raw(db,'select 1');assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_transfers')),0);assert.equal(Number(await one(db,'select count(*) from stock_reservations')),0);
  await peerAs(db,'receiver');await request(db,9100,9111,1,'reject',{note:'الكميات غير متوفرة'});
  await peerAs(db,'sender');await request(db,9101,9120,0,'request',{provider_id:f.receiver,items:[{product_id:f.product,qty:1}]});
  await request(db,9101,9121,1,'cancel',{note:'لم أعد بحاجة للقطع'});
  await request(db,9102,9130,0,'request',{provider_id:f.receiver,items:[{product_id:f.product,qty:1}]});
  await raw(db,'update warehouses set province_id=$1 where id=$2',[f.otherProvince,f.destination]);
  await peerAs(db,'receiver');await assert.rejects(request(db,9102,9131,1,'fulfill'),/المحافظة/);
  await raw(db,'select 1');assert.equal(Number(await one(db,'select count(*) from stock_movements')),0);
  await assert.rejects(one(db,'select naturecare_private.peer_restore_guard()'),/الاستعادة تحتاج/);
  await peerAs(db,'sender');await assert.rejects(db.query('select * from naturecare_private.peer_stock_requests'),/permission denied/);
 }finally{await db.close();}
});

test('favorites remain account-scoped, and repeating reads current availability for original products without sending or reserving',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'sender');
  const fav=await one(db,'select peer_transfer_preferences($1,true)',[f.receiver]);assert.deepEqual(fav.favorites,[f.receiver]);
  assert.equal((await one(db,"select peer_transfer_context('stock')")).captains[0].favorite,true);
  assert.equal((await one(db,'select peer_stock_request_context()')).providers[0].favorite,true);
  await assert.rejects(one(db,'select peer_transfer_preferences($1,true)',[f.other]),/محافظتك/);
  await peerAs(db,'receiver');assert.deepEqual((await one(db,'select peer_transfer_preferences()')).favorites,[]);
  await peerAs(db,'sender');await peerAction(db,id(9200),9210,0,'send',stock(10));
  const repeated=await one(db,'select peer_transfer_repeat_context($1)',[id(9200)]);assert.equal(repeated.repeat_receiver_id,f.receiver);
  assert.equal(repeated.products[0].available,40);assert.equal(repeated.products[0].requested_qty,10);
  await raw(db,'select 1');assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_transfers')),1);assert.equal(Number(await one(db,'select sum(qty) from stock_reservations')),10);
  await peerAs(db,'receiver');await assert.rejects(one(db,'select peer_transfer_repeat_context($1)',[id(9200)]),/مرسلها/);
  await peerAs(db,'sender');await one(db,'select peer_transfer_preferences($1,false)',[f.receiver]);assert.deepEqual((await one(db,'select peer_transfer_preferences()')).favorites,[]);
 }finally{await db.close();}
});

test('per-captain ceilings and Damascus daily usage include holds and retain reversed transfers without disabling existing receipt',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'admin');
  await one(db,'select peer_transfer_settings($1::jsonb)',[JSON.stringify({daily_limit:700000})]);
  let policies=await one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[f.sender,JSON.stringify({revision:0,max_amount:600000,daily_limit:650000})]);
  assert.equal(policies.rows[0].revision,1);assert.equal(policies.settings.daily_limit,700000);
  await assert.rejects(one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[f.sender,JSON.stringify({revision:0,daily_limit:1})]),/تغيّرت/);
  await peerAs(db,'sender');
  await assert.rejects(peerAction(db,id(9300),9310,0,'send',cash(600001)),/سقف العملية/);
  await peerAction(db,id(9300),9310,0,'send',cash(580000));
  let ctx=await one(db,'select peer_transfer_context()');assert.equal(ctx.max_amount,600000);assert.equal(ctx.daily_limit,650000);assert.equal(ctx.daily_used,580000);assert.equal(ctx.daily_remaining,70000);
  await assert.rejects(peerAction(db,id(9301),9311,0,'send',cash(70001)),/الحد اليومي/);
  await peerAs(db,'receiver');await peerAction(db,id(9300),9312,1,'accept');
  await peerAs(db,'admin');await peerAction(db,id(9300),9313,2,'reverse',{note:'عادت العهدة فعلياً',returned:true});
  await peerAs(db,'sender');assert.equal((await one(db,'select peer_transfer_context()')).daily_used,580000);
  await assert.rejects(peerAction(db,id(9301),9311,0,'send',cash(70001)),/الحد اليومي/);
  await peerAction(db,id(9301),9311,0,'send',cash(70000));
  await peerAs(db,'receiver');await peerAction(db,id(9301),9314,1,'reject',{note:'لم أستلم العهدة',not_received:true});
  await peerAs(db,'sender');assert.equal((await one(db,'select peer_transfer_context()')).daily_used,580000);
  await peerAction(db,id(9302),9320,0,'send',cash(70000));
  await peerAs(db,'admin');await one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[f.receiver,JSON.stringify({revision:0,cash_enabled:false})]);
  await peerAs(db,'receiver');assert.equal((await one(db,'select peer_transfer_context()')).enabled,false);
  await peerAction(db,id(9302),9321,1,'accept'); // A later disable never strands an already pending transfer.
  await peerAs(db,'sender');await assert.rejects(peerAction(db,id(9303),9330,0,'send',cash(1)),/غير مفعلة/);
  await peerAs(db,'admin');await one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[f.sender,JSON.stringify({revision:1,stock_enabled:false})]);
  await peerAs(db,'sender');assert.ok(await one(db,'select my_captain_id()'));assert.equal((await one(db,"select peer_transfer_context('stock')")).enabled,false);
  await assert.rejects(peerAction(db,id(9304),9340,0,'send',stock(1)),/غير مفعلة/);
  await assert.rejects(one(db,'select peer_transfer_captain_policy()'),/الإدارة الكامل/);
  await assert.rejects(db.query('select naturecare_private.peer_transfer_settings_core(null)'),/permission denied/);
 }finally{await db.close();}
});

test('analytics and live/export filters derive accepted flows, separate currencies and exclude reversed inventory',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'sender');await peerAction(db,id(9400),9410,0,'send',cash(4000));await peerAction(db,id(9401),9411,0,'send',cash(1000));await peerAction(db,id(9402),9412,0,'send',stock(2));
  await peerAs(db,'receiver');await peerAction(db,id(9400),9420,1,'accept');await peerAction(db,id(9402),9421,1,'accept');
  await peerAs(db,'admin');await peerAction(db,id(9402),9422,2,'reverse',{note:'عادت قطعتان للمصدر',returned:true});
  await peerAs(db,'sender');await peerAction(db,id(9403),9413,0,'send',stock(3));
  await peerAs(db,'receiver');await peerAction(db,id(9403),9423,1,'accept');
  await assert.rejects(one(db,'select peer_transfer_analytics()'),/الإدارة الكامل/);
  await peerAs(db,'admin');
  const analytics=await one(db,'select peer_transfer_analytics()');assert.equal(analytics.summary.transfers,4);assert.equal(analytics.summary.accepted,2);assert.equal(analytics.summary.pending,1);assert.equal(analytics.summary.stock_units,3);
  assert.deepEqual(analytics.summary.by_currency,[{currency:'ل.س',amount:4000,pending:1000}]);assert.equal(analytics.products[0].units,3);assert.equal(analytics.products[0].transfers,1);
  assert.equal(analytics.captains.find(c=>c.captain_id===f.sender).sent,2);assert.equal(analytics.routes[0].units,3);assert.equal(analytics.routes[0].cash[0].amount,4000);
  const filters={province_id:f.province,currency:'ل.س'};
  const page=await one(db,'select peer_transfer_page($1::jsonb)',[JSON.stringify(filters)]);assert.equal(page.total,2);
  const exported=await one(db,'select peer_transfer_export($1::jsonb)',[JSON.stringify(filters)]);assert.equal(exported.total,2);
  assert.equal((await one(db,'select peer_transfer_analytics($1::jsonb)',[JSON.stringify(filters)])).summary.stock_units,0);
  assert.equal((await one(db,'select peer_transfer_analytics($1::jsonb)',[JSON.stringify({province_id:f.otherProvince})])).summary.transfers,0);
 }finally{await db.close();}
});

test('daily windows use midnight Damascus while yesterday holds remain held from spendable custody',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'admin');await one(db,'select peer_transfer_settings($1::jsonb)',[JSON.stringify({daily_limit:100})]);
  await peerAs(db,'sender');await peerAction(db,id(9500),9510,0,'send',cash(60));
  await raw(db,"update naturecare_private.peer_transfers set created_at=naturecare_private.day_start(naturecare_private.today())-interval '1 second' where id=$1",[id(9500)]);
  await peerAs(db,'sender');let ctx=await one(db,'select peer_transfer_context()');assert.equal(ctx.daily_used,0);assert.equal(ctx.cash.held,60);
  await peerAction(db,id(9501),9511,0,'send',cash(100));
  await raw(db,'update naturecare_private.peer_transfers set created_at=naturecare_private.day_start(naturecare_private.today()) where id=$1',[id(9501)]);
  await peerAs(db,'sender');ctx=await one(db,'select peer_transfer_context()');assert.equal(ctx.daily_used,100);assert.equal(ctx.daily_remaining,0);assert.equal(ctx.cash.held,160);
  await assert.rejects(peerAction(db,id(9502),9512,0,'send',cash(1)),/الحد اليومي/);
  await raw(db,'select 1');assert.equal(Number(await one(db,'select naturecare_private.peer_daily_used($1,$2,naturecare_private.today()-1)',[f.sender,'ل.س'])),60);
 }finally{await db.close();}
});

test('legacy restore repair removes only orphan metadata after cascades were skipped and keeps live restrictions unchanged',async()=>{
 const db=await setup();
 try{
  const {seedAccount,userId}=require('./database-fixture.cjs'),email='peer-restore-new@example.test',removed=id(9601);
  await seedAccount(db,email);
  await db.exec(`insert into warehouses(id,name,province_id) values('${id(9602)}','مستودع أحدث من النسخة','${f.province}');
   insert into captains(id,name,email,warehouse_id,auth_user_id) values('${removed}','كابتن أحدث من النسخة','${email}','${id(9602)}','${userId(email)}');`);
  await peerAs(db,'admin');
  await one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[removed,JSON.stringify({revision:0,cash_enabled:false,daily_limit:10})]);
  await one(db,'select peer_transfer_captain_policy($1,$2::jsonb)',[f.receiver,JSON.stringify({revision:0,cash_enabled:false,max_amount:50})]);
  const before=(await raw(db,'select * from naturecare_private.peer_captain_policies where captain_id=$1',[f.receiver])).rows[0];
  await peerAs(db,'sender');await one(db,'select peer_transfer_preferences($1,true)',[removed]);await one(db,'select peer_transfer_preferences($1,true)',[f.receiver]);
  await raw(db,'select naturecare_private.peer_restore_guard()'); // Metadata alone does not block a legacy restore.
  await db.exec('set session_replication_role=replica');
  await db.query('delete from captains where id=$1',[removed]);
  assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_favourites where captain_id=$1',[removed])),1,'FK cascade was actually skipped');
  await one(db,'select naturecare_private.peer_restore_repair()');
  await db.exec('set session_replication_role=origin');
  assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_favourites where captain_id=$1',[removed])),0);
  assert.equal(Number(await one(db,'select count(*) from naturecare_private.peer_captain_policies where captain_id=$1',[removed])),0);
  assert.deepEqual((await db.query('select * from naturecare_private.peer_captain_policies where captain_id=$1',[f.receiver])).rows[0],before);
  await peerAs(db,'sender');assert.deepEqual((await one(db,'select peer_transfer_preferences()')).favorites,[f.receiver]);
  await assert.rejects(one(db,'select naturecare_private.peer_restore_repair()'),/permission denied/);
 }finally{await db.close();}
});
