const {test}=require('node:test');
const assert=require('node:assert/strict');
const {seedPeerFixture,peerFixture:f,peerAs,peerOne,peerAction,id,claims,userId}=require('./captain-peer-fixture.cjs');
const cash=amount=>({kind:'cash',receiver_id:f.receiver,amount,currency:'ل.س',note:'عهدة سلمت للزميل'});
const stock=qty=>({kind:'stock',receiver_id:f.receiver,items:[{product_id:f.product,qty}],note:'مناقلة مخزون'});
const context=(db,kind='cash')=>peerOne(db,'select peer_transfer_context($1)',[kind]);
const details=(db,transfer)=>peerOne(db,'select peer_transfer_details($1)',[transfer]);
const raw=async(db,sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
async function setup(){const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();try{await seedPeerFixture(db);return db;}catch(e){await db.close();throw e;}}

test('peer cash holds the shared custody, recipient receipt posts exactly once, views and ledgers conserve company total',async()=>{
 const db=await setup(),transfer=id(7100);
 try{
  await peerAs(db,'sender');
  let ctx=await context(db);assert.equal(ctx.cash.balance,1000000);assert.equal(ctx.cash.available,1000000);
  assert.deepEqual(ctx.captains.map(c=>c.id),[f.receiver]);assert.equal(ctx.captains[0].balance,undefined);
  await peerAction(db,transfer,7110,0,'send',cash(500000));
  ctx=await context(db);assert.deepEqual(ctx.cash,{balance:1000000,held:500000,available:500000});
  assert.equal((await details(db,transfer)).own_balance_before,null);
  await assert.rejects(peerAction(db,id(7101),7111,0,'send',cash(500000.01)),/المتاحة لا تكفي/);
  await peerAs(db,'admin');
  await assert.rejects(peerOne(db,'select receive_captain_payment($1,$2,$3,$4)',[id(7112),f.sender,600000,'دفعة متعارضة']),/حجز التحويلات/);
  await assert.rejects(db.query('insert into captain_payments(captain_id,amount,kind) values($1,$2,$3)',[f.sender,600000,'withdrawal']),/حجز التحويلات/);
  await raw(db,'insert into naturecare_private.withdrawals(id,user_id,amount,fee,captain_id) values($1,$2,$3,0,$4)',[id(7198),userId(f.emails.receiver),600000,f.sender]);
  await peerAs(db,'sender');
  await assert.rejects(peerOne(db,'select captain_confirm_pickup($1,$2,$3)',[id(7198),600000,0]),/حجز التحويلات/);
  assert.equal((await context(db)).cash.balance,1000000);
  await peerAs(db,'receiver');
  assert.equal((await context(db)).cash.balance,200000);
  const accepted=await peerAction(db,transfer,7113,1,'accept');assert.equal(accepted.status,'accepted');
  assert.deepEqual(await peerAction(db,transfer,7113,1,'accept'),accepted);
  const receipt=await details(db,transfer);assert.equal(receipt.own_balance_before,200000);assert.equal(receipt.own_balance_after,700000);assert.equal(receipt.receipt,null);
  assert.equal((await context(db)).cash.available,700000);
  await assert.rejects(peerAction(db,transfer,7113,1,'accept',{note:'غير مطابق'}),/مفتاح الإرسال/);
  await peerAs(db,'sender');
  assert.equal((await context(db)).cash.balance,500000);assert.equal((await context(db)).cash.held,0);
  assert.equal(Number(await peerOne(db,'select balance from captain_balances where captain_id=$1',[f.sender])),500000);
  const log=await peerOne(db,'select captain_custody_log()');assert.equal(log.rows.find(x=>x.kind==='peer_out').amount,-500000);assert.equal(log.rows.find(x=>x.kind==='peer_out').peer_transfer_id,transfer);assert.equal(log.rows.find(x=>x.kind==='peer_out').party,'نور الخطيب');
  const overview=await peerOne(db,'select captain_account_overview()');assert.equal(overview.peer_out,500000);assert.equal(overview.peer_available,500000);
  const round=await peerOne(db,'select captain_round_preview()');assert.equal(round.money.peer_out,500000);assert.equal(round.money.payments,0);
  await peerAs(db,'other');
  assert.equal((await peerOne(db,'select peer_transfer_page()')).total,0);
  await assert.rejects(details(db,transfer),/غير متاحة/);
  assert.equal(Number(await peerOne(db,'select captain_peer_cash_net($1)',[f.sender])),0);
  await assert.rejects(db.query('select * from naturecare_private.peer_transfers'),/permission denied/);
  await peerAs(db,'admin');
  const balances=(await db.query('select captain_id,balance,paid_total,delivered_total from captain_balances order by captain_id')).rows;
  assert.equal(balances.reduce((s,x)=>s+Number(x.balance),0),1200000);assert.ok(balances.every(x=>Number(x.paid_total)===0));
  const ledger=(await raw(db,'select sum(amount)::float total,count(*)::integer entries from naturecare_private.custody_entries where peer_transfer_id=$1',[transfer])).rows[0];
  assert.deepEqual(ledger,{total:0,entries:2});
  await peerOne(db,'select naturecare_private.rebuild_custody()');
  assert.equal(Number(await peerOne(db,'select sum(amount) from naturecare_private.custody_entries where captain_id=$1',[f.sender])),500000);
  await assert.rejects(peerOne(db,'select naturecare_private.peer_restore_guard()'),/الاستعادة تحتاج/);
  const notifications=(await raw(db,'select body from notifications where peer_transfer_id=$1',[transfer])).rows;
  assert.ok(notifications.length>=4);assert.ok(notifications.every(n=>!n.body.includes('500000')));
 }finally{await db.close();}
});

test('peer stock uses the same reservation pool and two movements, and custody discrepancies cannot release handed over assets',async()=>{
 const db=await setup(),transfer=id(7200);
 try{
  await peerAs(db,'sender');await peerAction(db,transfer,7210,0,'send',stock(10));
  let product=(await context(db,'stock')).products.find(p=>p.id===f.product);assert.deepEqual([product.on_hand,product.reserved,product.available],[50,10,40]);
  await assert.rejects(peerAction(db,id(7201),7211,0,'send',stock(41)),/غير كافية/);
  await peerAction(db,transfer,7212,1,'handover');
  await assert.rejects(peerAction(db,transfer,7213,2,'cancel'),/لا يلغى/);
  await peerAs(db,'receiver');
  await assert.rejects(peerAction(db,transfer,7213,2,'reject',{note:'لم يصل',not_received:true}),/الرفض بعد/);
  await peerAction(db,transfer,7213,2,'dispute',{note:'استلمت تسع قطع فقط',items:[{product_id:f.product,qty:9}]});
  await peerAs(db,'sender');product=(await context(db,'stock')).products.find(p=>p.id===f.product);assert.equal(product.reserved,10);
  await assert.rejects(peerAction(db,transfer,7214,3,'correct',{...stock(9),note:'نقص قطعة'}),/لا يمكن تعديل/);
  await peerAs(db,'admin');
  await assert.rejects(peerAction(db,transfer,7214,3,'admin_return',{note:'رجوع'}),/توثيق/);
  await peerAction(db,transfer,7214,3,'admin_return',{note:'عدت القطع العشر سليمة للمصدر',returned:true});
  await peerAs(db,'sender');assert.equal((await context(db,'stock')).products.find(p=>p.id===f.product).reserved,0);
  const accepted=id(7202);await peerAction(db,accepted,7220,0,'send',stock(10));
  await peerAs(db,'receiver');await peerAction(db,accepted,7221,1,'accept');
  let receipt=await details(db,accepted);assert.equal(receipt.items[0].qty,10);assert.equal(receipt.items[0].unit_cost,undefined);assert.equal(receipt.items[0].source_before,undefined);assert.deepEqual([receipt.items[0].destination_before,receipt.items[0].destination_after,receipt.items[0].own_stock_before,receipt.items[0].own_stock_after],[5,15,5,15]);
  await raw(db,'select 1');
  const quantities=(await db.query('select warehouse_id,qty from stock where product_id=$1 order by warehouse_id',[f.product])).rows.map(x=>Number(x.qty));
  assert.deepEqual(quantities,[40,15]);
  assert.equal((await db.query('select count(*)::integer n from stock_movements where peer_transfer_id=$1',[accepted])).rows[0].n,2);
  await peerAs(db,'admin');
  await peerAction(db,accepted,7222,2,'reverse',{note:'أعيدت العشر قطع سليمة',returned:true});
  await peerAction(db,accepted,7222,2,'reverse',{note:'أعيدت العشر قطع سليمة',returned:true});
  await raw(db,'select 1');
  assert.deepEqual((await db.query('select qty from stock where product_id=$1 order by warehouse_id',[f.product])).rows.map(x=>Number(x.qty)),[50,5]);
  assert.equal((await db.query('select count(*)::integer n from stock_movements where peer_transfer_id=$1',[accepted])).rows[0].n,4);
 }finally{await db.close();}
});

test('peer authorization, feature gates, amount and quantity validation, stale revisions and changed warehouse mappings fail closed',async()=>{
 const db=await setup(),transfer=id(7300);
 try{
  await peerAs(db,'sender');
  await assert.rejects(peerAction(db,transfer,7310,0,'send',{...cash(1),receiver_id:f.sender}),/كابتناً آخر/);
  await assert.rejects(peerAction(db,transfer,7310,0,'send',{...cash(1),receiver_id:f.other}),/المحافظة/);
  for(const amount of[0,-1,0.001,'NaN'])await assert.rejects(peerAction(db,transfer,7310,0,'send',cash(amount)),/مبلغ التحويل/);
  await assert.rejects(peerAction(db,transfer,7310,0,'send',{...cash(1),currency:'USD'}),/مبلغ التحويل/);
  await assert.rejects(peerAction(db,transfer,7310,0,'send',stock(0)),/كمية صحيحة/);
  await assert.rejects(peerAction(db,transfer,7310,0,'send',{...stock(1),items:[{product_id:f.product,qty:1},{product_id:f.product,qty:1}]}),/لا تكرر/);
  await peerAs(db,'admin');
  await peerOne(db,'select peer_transfer_settings($1::jsonb)',[JSON.stringify({cash_enabled:false,max_amount:100})]);
  await peerAs(db,'sender');await assert.rejects(peerAction(db,transfer,7310,0,'send',cash(1)),/غير مفعلة/);
  await peerAs(db,'admin');await peerOne(db,'select peer_transfer_settings($1::jsonb)',[JSON.stringify({cash_enabled:true})]);
  await peerAs(db,'sender');await assert.rejects(peerAction(db,transfer,7310,0,'send',cash(101)),/حد الإدارة/);
  await peerAction(db,transfer,7310,0,'send',cash(100));
  await assert.rejects(peerAction(db,transfer,7311,0,'handover'),/تغيّرت العملية/);
  await peerAs(db,'receiver');await assert.rejects(peerAction(db,transfer,7311,1,'reverse',{note:'لا',returned:true}),/العكس للإدارة/);
  await raw(db,'update warehouses set province_id=$1 where id=$2',[f.otherProvince,f.destination]);
  await peerAs(db,'receiver');await assert.rejects(peerAction(db,transfer,7311,1,'accept'),/تغيّر ربط/);
  await peerAs(db,'sender');assert.equal((await context(db)).cash.held,100);
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query('select peer_transfer_page()'),/permission denied/);
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(f.emails.sender,undefined,{session:id(999999)})]);
  await assert.rejects(context(db),/غير مسموح/);
 }finally{await db.close();}
});


test('peer currency mismatch, validated discrepancy counts, reminders and reverse entries preserve custody',async()=>{
 const db=await setup(),transfer=id(7400);
 try{
  await peerAs(db,'sender');await peerAction(db,transfer,7410,0,'send',cash(500000));
  await peerAs(db,'receiver');
  await assert.rejects(peerAction(db,transfer,7411,1,'dispute',{note:'فرق',actual_amount:-1}),/المبلغ الفعلي/);
  await peerAction(db,transfer,7411,1,'accept');
  await raw(db,"update settings set value='USD' where key='currency'");
  await peerAs(db,'sender');
  let ctx=await context(db);assert.equal(ctx.currency_mismatch,true);assert.equal(ctx.cash.available,0);assert.equal(ctx.cash.balance,0);
  await assert.rejects(peerAction(db,id(7401),7412,0,'send',{...cash(100),currency:'USD'}),/عملة العهدة/);
  await raw(db,"update settings set value='ل.س' where key='currency'");
  await peerAs(db,'admin');
  await peerAction(db,transfer,7412,2,'reverse',{note:'استعدت المبلغ نقداً للمصدر',returned:true});
  await peerAction(db,transfer,7412,2,'reverse',{note:'استعدت المبلغ نقداً للمصدر',returned:true});
  await raw(db,'select 1');
  const totals=(await db.query('select captain_id,sum(amount)::float balance from naturecare_private.custody_entries group by captain_id order by captain_id')).rows;
  assert.deepEqual(totals.map(x=>x.balance),[1000000,200000]);
  await peerAs(db,'sender');const pending=id(7402);await peerAction(db,pending,7420,0,'send',stock(2));
  await peerAs(db,'receiver');
  await assert.rejects(peerAction(db,pending,7421,1,'dispute',{note:'فرق',items:[{product_id:f.product,qty:1.5}]}),/كميات المطابقة/);
  await assert.rejects(peerAction(db,pending,7421,1,'dispute',{note:'فرق',items:[{product_id:f.secondProduct,qty:1}]}),/كميات المطابقة/);
  await peerAs(db,'admin');await peerOne(db,'select peer_transfer_settings($1::jsonb)',[JSON.stringify({reminder_hours:2,escalation_hours:24})]);
  await raw(db,"update naturecare_private.peer_transfers set updated_at=now()-interval '30 hours' where id=$1",[pending]);
  await peerAs(db,'receiver');assert.equal((await peerOne(db,'select peer_transfer_page($1::jsonb)',[JSON.stringify({status:'overdue'})])).total,1);
  await assert.rejects(db.query('select process_peer_transfer_reminders()'),/permission denied/);
  await db.exec('reset role;set role service_role');assert.equal(await peerOne(db,'select process_peer_transfer_reminders()'),2);assert.equal(await peerOne(db,'select process_peer_transfer_reminders()'),0);
  await raw(db,'select 1');assert.equal((await db.query('select count(*)::integer n from stock_reservations where peer_transfer_id=$1',[pending])).rows[0].n,1);
  await db.exec("insert into project_subscription(id,starts_on,valid_until,renewal_amount,currency) values(true,current_date-10,current_date-1,0,'USD')");
  await peerAs(db,'sender');await assert.rejects(context(db),/غير مسموح/);
 }finally{await db.close();}
});


test('peer stock reservations compete with actual private sales and retain the order hold after receipt',async()=>{
 const db=await setup(),transfer=id(7500);
 try{
  await peerAs(db,'sender');
  await peerOne(db,'select captain_sale_submit($1,$2::jsonb,$3)',[id(7510),JSON.stringify([{product_id:f.product,qty:20,profit:0}]),'حجز بيع خاص']);
  await peerAction(db,transfer,7511,0,'send',stock(10));
  let product=(await context(db,'stock')).products.find(p=>p.id===f.product);
  assert.deepEqual([product.on_hand,product.reserved,product.available],[50,30,20]);
  await assert.rejects(peerOne(db,'select captain_sale_submit($1,$2::jsonb,$3)',[id(7512),JSON.stringify([{product_id:f.product,qty:21,profit:0}]),'لا يكفي']),/المتاح/);
  await peerAs(db,'admin');
  await assert.rejects(peerOne(db,'select transfer_stock($1,$2,$3,$4,$5)',[f.source,f.destination,f.product,21,'نقل إداري متعارض']),/محجوز/);
  await peerAs(db,'receiver');await peerAction(db,transfer,7513,1,'accept');
  await peerAs(db,'sender');product=(await context(db,'stock')).products.find(p=>p.id===f.product);
  assert.deepEqual([product.on_hand,product.reserved,product.available],[40,20,20]);
  await peerAction(db,id(7501),7520,0,'send',stock(20));
  await assert.rejects(peerAction(db,id(7501),7521,1,'correct',{...stock(15),receiver_id:f.other,note:'لا تغيّر المستلم'}),/لا يغيّر المستلم/);
  await assert.rejects(peerAction(db,id(7501),7521,1,'correct',{...cash(15),note:'لا تغيّر النوع'}),/لا يغيّر المستلم/);
  await peerAction(db,id(7501),7521,1,'correct',{...stock(15),note:'تصحيح قبل المناولة'});
  assert.equal((await context(db,'stock')).products.find(p=>p.id===f.product).reserved,35);
  await peerAction(db,id(7501),7522,2,'cancel');
  assert.equal((await context(db,'stock')).products.find(p=>p.id===f.product).reserved,20);
 }finally{await db.close();}
});

test('peer export reuses the same server filters, requires full administration and refuses an incomplete oversized statement',async()=>{
 const db=await setup();
 try{
  await peerAs(db,'sender');
  await peerAction(db,id(7600),7610,0,'send',stock(1));
  await peerAction(db,id(7601),7611,0,'send',cash(1000));
  await assert.rejects(peerOne(db,'select peer_transfer_export()'),/الإدارة الكامل/);
  await peerAs(db,'admin');
  const filter={kind:'cash',status:'pending',search:'سامر'};
  const output=await peerOne(db,'select peer_transfer_export($1::jsonb)',[JSON.stringify(filter)]);
  const page=await peerOne(db,'select peer_transfer_page($1::jsonb)',[JSON.stringify(filter)]);
  assert.equal(output.total,1);assert.equal(output.rows.length,1);assert.equal(output.rows[0].id,id(7601));assert.deepEqual(output.rows,page.rows);assert.ok(output.issued_at);
  await raw(db,`insert into naturecare_private.peer_transfers(id,kind,sender_id,receiver_id,source_id,destination_id,province_id,sender_name,receiver_name,source_name,destination_name,status,revision)
   select md5('export-small-'||g)::uuid,'stock',$1,$2,$3,$4,$5,'سامر','نور','المصدر','الوجهة','cancelled',1 from generate_series(1,60)g`,[f.sender,f.receiver,f.source,f.destination,f.province]);
  await peerAs(db,'admin');const multipage=await peerOne(db,'select peer_transfer_export($1::jsonb)',[JSON.stringify({kind:'stock'})]);
  assert.equal(multipage.total,61);assert.equal(multipage.rows.length,61);assert.equal(new Set(multipage.rows.map(r=>r.id)).size,61);
  await raw(db,`insert into naturecare_private.peer_transfers(id,kind,sender_id,receiver_id,source_id,destination_id,province_id,sender_name,receiver_name,source_name,destination_name,status,revision)
   select md5('export-fixture-'||g)::uuid,'stock',$1,$2,$3,$4,$5,'سامر','نور','المصدر','الوجهة','cancelled',1 from generate_series(1,5001)g`,[f.sender,f.receiver,f.source,f.destination,f.province]);
  await peerAs(db,'admin');
  await assert.rejects(peerOne(db,'select peer_transfer_export()'),/5000 عملية/);
  assert.equal((await peerOne(db,'select peer_transfer_export($1::jsonb)',[JSON.stringify({kind:'cash'})])).total,1);
 }finally{await db.close();}
});


test('peer product search bounds the visible catalogue to fifty and finds a product beyond the initial five hundred rows',async()=>{
 const db=await setup();
 try{
  await raw(db,`insert into products(id,name,price,cost) select md5('peer-product-'||g)::uuid,'منتج تجريبي '||lpad(g::text,4,'0'),100,40 from generate_series(1,501)g`);
  await raw(db,`insert into stock(warehouse_id,product_id,qty) select '${f.source}',md5('peer-product-'||g)::uuid,20 from generate_series(1,501)g`);
  await peerAs(db,'sender');
  const initial=await context(db,'stock');assert.equal(initial.products_total,503);assert.equal(initial.products.length,50);assert.equal(new Set(initial.products.map(p=>p.id)).size,50);
  const searched=await peerOne(db,'select peer_transfer_context($1,$2)',['stock','0501']);assert.equal(searched.products_total,1);assert.equal(searched.products.length,1);assert.equal(searched.products[0].name,'منتج تجريبي 0501');
 }finally{await db.close();}
});
