// The shipping officer's real journey on the real migration chain: contact and confirm the customer first, the photo of
// the shipping notice (private storage) before the hand-over, the arrived stage, the officer's inventory at the companies,
// and reassigning a parcel nobody collected to a new confirmed order instead of paying for a return.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

test('shipping journey: confirmation, notice photo, inventory at the company, reassigning a parcel',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sj-admin@test',sup:'sj-sup@test',cap1:'sj-cap1@test',cap2:'sj-cap2@test',cap3:'sj-cap3@test',cap4:'sj-cap4@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 let province,other,area,team,member,shipArea,company;
 const place=async(key,items,a=area)=>{
  await as('Mira');const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,a,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,a,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const order=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const lines=async o=>(await raw('select p.name,i.qty::int qty,i.unit_price::numeric price from order_items i join products p on p.id=i.product_id where i.order_id=$1 order by p.name',[o])).map(r=>[r.name,r.qty,Number(r.price)]);
 const held=async o=>(await raw('select p.name,r.qty::int qty,r.warehouse_id from stock_reservations r join products p on p.id=r.product_id where r.order_id=$1 order by p.name',[o])).map(r=>[r.name,r.qty,r.warehouse_id]);
 const status=(role,o,s)=>as(role).then(()=>one('select set_order_status($1,$2,null)',[o,s]));
 try{
  let storageReady=false;await bootstrap(db,{beforeMigration:async()=>{if(!storageReady){storageReady=true;await installPeerStorageFixture(db);}}});for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(4)}','Oil',50,20),('${id(7)}','Musk',70,30);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2'),('${id(8)}','W3');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0),
    ('${id(9)}','Fadi','0944000003','${emails.cap3}','${id(3)}','${userId(emails.cap3)}',0),
    ('${id(10)}','Hala','0944000004','${emails.cap4}','${id(8)}','${userId(emails.cap4)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10),('${id(3)}','${id(4)}',10),('${id(3)}','${id(7)}',3),
    ('${id(5)}','${id(1)}',10),('${id(5)}','${id(4)}',10),('${id(8)}','${id(1)}',10);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});other=await save('province',null,{name:'Homs'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
  for(const p of [id(1),id(4),id(7)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}' where id in ('${id(3)}','${id(5)}');update warehouses set province_id='${other}' where id='${id(8)}'`);
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.Mira={email:prepared.email,uid:id(120)};
  member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  await as('Mira');await one('select marketer_save_profit($1,$2)',[id(4),4]);

 
  await as('admin');
  company=await one('select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,return_loss_bearer:'captain'})]);
  shipArea=await save('area',null,{name:'Qudsaya',province_id:province,delivery_fee:15});
  const ledger=async o=>(await raw("select role,kind,amount::numeric a from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' order by role",[o])).map(r=>[r.role,Number(r.a)]);
  const balance=async()=>Number((await raw(`select balance from captain_balances where captain_id='${id(2)}'`))[0].balance);
  const stock=async()=>Number((await raw(`select qty from stock where warehouse_id='${id(3)}' and product_id='${id(1)}'`))[0].qty);
  let o1,o2,o3,o4;
  // The officer's real journey: confirm with the customer, photograph the notice (confirmed upload), then hand over.
  const confirmOrder=async o=>{await as('cap1');await one('select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);};
  const receipt=async(o,kind='handoff')=>{const rid=crypto.randomUUID();await raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
   values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,$6,now())`,[rid,o,userId(emails.cap1),crypto.randomUUID(),o+'/'+rid,kind]);return rid;};
  const handoff=async(o,w,note=null)=>{await confirmOrder(o);const r=await receipt(o);await as('cap1');await one('select shipping_handoff($1,$2,$3,$4)',[o,w,r,note]);};

  const stored=async(path,size=1000)=>raw(`insert into storage.objects(bucket_id,name,metadata) values('shipping-receipts',$1,$2::jsonb)`,[path,JSON.stringify({size,mimetype:'image/jpeg'})]);
  const upload=async(o,kind='handoff')=>{ // the app's three steps: intent, upload to storage, confirm
   await as('cap1');const intent=await one('select shipping_receipt_intent($1,$2,$3,$4,$5,$6)',[o,crypto.randomUUID(),'notice.jpg','image/jpeg',1000,kind]);
   await stored(intent.path);return one('select shipping_receipt_confirm($1)',[intent.id]).then(r=>({...r,id:intent.id}));};
  const prepare=async(key,qty=2)=>{const o=await place(id(key),[{product_id:id(1),qty,profit:10}],shipArea);return o;};
  let a1,b1,b2,b3;
  await as('admin');
  assert.equal(await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[shipArea],'shipping',company,id(2),15,3]),1);

  await t.test('contact first: no answer, closed, a note, then the customer confirms the details and the amount; nothing ships before',async()=>{
   a1=await prepare(60);await as('cap1');
   await one('select shipping_contact($1,$2,null)',[a1,'no_answer']);
   let o=await order(a1);assert.deepEqual([o.status,o.shipping_contact,o.shipping_stage],['no_answer','no_answer','awaiting_confirmation']);
   await one('select shipping_contact($1,$2,null)',[a1,'closed']);assert.equal((await order(a1)).status,'closed');
   await assert.rejects(one('select shipping_contact($1,$2,null)',[a1,'other']),/اكتب الملاحظة/);
   await one('select shipping_contact($1,$2,$3)',[a1,'other','طلب الزبون الاتصال مساءً']);assert.equal((await order(a1)).captain_note,'طلب الزبون الاتصال مساءً');
   await assert.rejects(one('select shipping_contact($1,$2,null,true,false)',[a1,'confirmed']),/المعلومات والمبلغ معاً/);
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[a1,'ZJ-6001',id(90)]),/أكّد الطلب مع الزبون/);
   await one('select shipping_contact($1,$2,null,true,true)',[a1,'confirmed']);
   o=await order(a1);assert.deepEqual([o.status,o.shipping_stage,o.shipping_contact,Number(o.shipping_confirmed_total)],['assigned','awaiting_handoff',null,Number(o.items_total)+15+3],'the area\'s fee and the officer\'s wage');
   await assert.rejects(one('select shipping_contact($1,$2,null)',[a1,'no_answer']),/مؤكّد مسبقاً/);
   await assert.rejects(one('select shipping_contact($1,$2,null)',[a1,'reopen']),/اكتب سبب/);
   await one('select shipping_contact($1,$2,$3)',[a1,'reopen','غيّر الزبون العنوان']);assert.equal((await order(a1)).shipping_stage,'awaiting_confirmation');
   await one('select shipping_contact($1,$2,null,true,true)',[a1,'confirmed']);
   await as('cap2');await assert.rejects(one('select shipping_contact($1,$2,null)',[a1,'closed']),/غير مسموح/);
  });

  await t.test('the amount changes after the confirmation: the officer must confirm again before handing over',async()=>{
   await db.exec(`reset role;set session_replication_role=replica;update orders set delivery_fee=delivery_fee+5,total=total+5 where id='${a1}';set session_replication_role=origin`);
   const r=await upload(a1);
   await as('cap1');await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[a1,'ZJ-6001',r.id]),/تغيّر المبلغ بعد التأكيد/);
   await db.exec(`reset role;set session_replication_role=replica;update orders set delivery_fee=delivery_fee-5,total=total-5 where id='${a1}';set session_replication_role=origin`);
  });

  await t.test('the notice photo: intent, upload, confirm; private to the officer, the administration and the order\'s marketer',async()=>{
   await as('cap1');
   await assert.rejects(one('select shipping_receipt_intent($1,$2,$3,$4,$5,$6)',[a1,crypto.randomUUID(),'x.pdf','application/pdf',100,'handoff']),/JPEG أو PNG/);
   const intent=await one('select shipping_receipt_intent($1,$2,$3,$4,$5,$6)',[a1,id(80),'notice.jpg','image/jpeg',1000,'handoff']);
   assert.equal((await one('select shipping_receipt_intent($1,$2,$3,$4,$5,$6)',[a1,id(80),'notice.jpg','image/jpeg',1000,'handoff'])).id,intent.id,'a repeat returns the same intent');
   await assert.rejects(one('select shipping_receipt_confirm($1)',[intent.id]),/لم يكتمل رفع الصورة/,'not confirmed before the file is in storage');
   assert.equal(await one('select shipping_receipt_storage_access($1,true)',[intent.path]),true,'the officer may upload');
   await stored(intent.path);await one('select shipping_receipt_confirm($1)',[intent.id]);
   assert.equal((await one('select shipping_receipt_list($1)',[a1])).length,2,'this photo and the one of the earlier attempt');
   assert.equal(await one('select shipping_receipt_storage_access($1,false)',[intent.path]),true);
   await as('cap2');assert.equal(await one('select shipping_receipt_storage_access($1,false)',[intent.path]),false,'another captain cannot read');
   await assert.rejects(one('select shipping_receipt_list($1)',[a1]),/غير متاح/);
   await as('Mira');assert.equal(await one('select shipping_receipt_storage_access($1,false)',[intent.path]),true,'the marketer of the order reads');
   assert.equal(await one('select shipping_receipt_storage_access($1,true)',[intent.path]),false,'but never writes');
   const notice=await one('select marketer_shipping_notice($1)',[a1]);
   assert.deepEqual([notice.company,notice.stage,notice.receipts.length,notice.update_pending],['Zajil','awaiting_handoff',2,false]);
   await as('admin');assert.equal((await one('select shipping_receipt_list($1)',[a1])).length,2);
   await as('cap1');await one('select shipping_handoff($1,$2,$3,null)',[a1,'ZJ-6001',intent.id]);
   const o=await order(a1);assert.deepEqual([o.status,o.shipping_stage,o.waybill_no],['in_delivery','handed_to_carrier','ZJ-6001']);
   await as('cap2');await assert.rejects(one('select marketer_shipping_notice($1)',[a1]),/غير مسموح/);
  });

  await t.test('arrived is a stage of its own, then delivery or a failed attempt',async()=>{
   await as('cap1');await one('select shipping_progress($1,$2,null)',[a1,'in_transit']);
   await one('select shipping_progress($1,$2,$3)',[a1,'arrived','وصلت إلى فرع حلب']);
   assert.equal((await order(a1)).shipping_stage,'arrived');
   await one('select shipping_progress($1,$2,$3)',[a1,'delivery_failed','الزبون لم يحضر']);
   assert.equal((await order(a1)).shipping_stage,'delivery_failed');
  });

  await t.test('the officer inventory at the companies: by company, by product, and the orders behind it',async()=>{
   b1=await prepare(61,3);await handoff(b1,'ZJ-6101');
   await as('cap1');const inv=await one('select captain_shipping_stock()');
   assert.equal(inv.companies.length,1);
   assert.deepEqual([inv.companies[0].name,inv.companies[0].pieces,inv.companies[0].orders],['Zajil',5,2],'2 pieces of a1 and 3 of b1');
   assert.deepEqual(inv.by_product.map(p=>[p.name,p.qty,p.orders,p.companies[0].qty]),[['Rose',5,2,5]]);
   assert.equal(inv.orders.length,2);assert.ok(inv.orders.every(o=>o.items.length===1&&typeof o.days==='number'));
   assert.equal((await one('select captain_shipping_stock($1)',[id(99)])).companies.length,0,'a filter with no match');
   await as('cap2');assert.equal((await one('select captain_shipping_stock()')).companies.length,0,'another captain sees only his own');
   await as('admin');assert.equal((await one('select captain_shipping_stock()')).companies[0].pieces,5,'the administration sees all');
  });

  await t.test('reassigning: the new confirmed order takes the parcel nobody collected; no return, no loss, the stock moves',async()=>{
   b2=await prepare(62,2);const sourceKey=a1;
   await as('cap1');
   assert.equal((await one('select shipping_reassign_candidates($1)',[sourceKey])).rows.length,0,'the new order is not confirmed yet');
   await assert.rejects(one('select shipping_reassign($1,$2,null)',[sourceKey,b2]),/مؤكّداً مع الزبون/);
   await one('select shipping_contact($1,$2,null,true,true)',[b2,'confirmed']);
   const asSource=await one('select shipping_reassign_candidates($1)',[sourceKey]);
   assert.deepEqual([asSource.role,asSource.rows.map(r=>r.id),asSource.rows[0].same_area],['source',[b2],true]);
   const asTarget=await one('select shipping_reassign_candidates($1)',[b2]);
   assert.deepEqual([asTarget.role,asTarget.rows.map(r=>r.id),asTarget.rows[0].stage],['target',[sourceKey],'delivery_failed']);
   b3=await prepare(63,5);await as('cap1');await one('select shipping_contact($1,$2,null,true,true)',[b3,'confirmed']);
   await assert.rejects(one('select shipping_reassign($1,$2,null)',[sourceKey,b3]),/تتطابق/,'different quantities cannot be swapped');
   await as('cap2');await assert.rejects(one('select shipping_reassign($1,$2,null)',[sourceKey,b2]),/غير مسموح/);
   await as('cap1');const before=await stock();
   await one('select shipping_reassign($1,$2,$3)',[sourceKey,b2,'الزبون الأول لن يستلم']);
   const a=await order(sourceKey),b=await order(b2);
   assert.deepEqual([a.status,a.shipping_stage,a.waybill_no,a.reassigned_to,a.cod_state,a.return_loss_bearer],['cancelled','reassigned',null,b2,'not_due',null]);
   assert.deepEqual([b.status,b.shipping_stage,b.waybill_no,b.reassigned_from,b.receipt_update_pending],['in_delivery','delivery_failed','ZJ-6001',sourceKey,true]);
   assert.deepEqual(await held(sourceKey),[]);assert.deepEqual(await held(b2),[['Rose',2,id(3)]],'the reservation moved to the new order');
   assert.equal(await stock(),before,'no stock moved: the parcel is still the same');
   await assert.rejects(one('select restore_order($1,null)',[sourceKey]),/حُوّلت إلى طلب آخر/,'the old order never comes back');
   await as('admin');const log=await one('select admin_shipping_reassignments()');
   assert.deepEqual([log.count,Number(log.saved_total),log.rows[0].source_no===(await order(sourceKey)).order_no],[1,Number((await order(sourceKey)).items_total)+15+3,true]);
  });

  await t.test('the new order shows no notice until the updated one is photographed; then the update flag clears',async()=>{
   await as('Mira');let notice=await one('select marketer_shipping_notice($1)',[b2]);
   assert.deepEqual([notice.update_pending,notice.reassigned_from,notice.receipts.length,notice.waybill_no],[true,true,0,'ZJ-6001']);
   await upload(b2,'updated');
   await as('Mira');notice=await one('select marketer_shipping_notice($1)',[b2]);
   assert.deepEqual([notice.update_pending,notice.receipts.length,notice.receipts[0].kind],[false,1,'updated']);
   await as('cap1');await one('select shipping_deliver($1,null)',[b2]);
   assert.deepEqual([(await order(b2)).cod_state,Number((await order(b2)).cod_amount)],['settled',Number((await order(b2)).items_total)+15+3]);
  });

  await t.test('time: pickup and return days per area, set by the officer; the state follows the hand-over time',async()=>{
   await as('cap1');
   const d=await one('select captain_shipping_settings()');
   assert.deepEqual([d.defaults.pickup_days,d.defaults.return_days,d.areas.length,d.areas[0].is_default],[7,14,1,true]);
   await assert.rejects(one('select captain_shipping_settings($1::jsonb)',[JSON.stringify({areas:[{area_id:shipArea,pickup_days:10,return_days:10}]})]),/تسبق/);
   await assert.rejects(one('select captain_shipping_settings($1::jsonb)',[JSON.stringify({areas:[{area_id:area,pickup_days:3,return_days:6}]})]),/غير تابعة لك/);
   const saved=await one('select captain_shipping_settings($1::jsonb)',[JSON.stringify({areas:[{area_id:shipArea,pickup_days:3,return_days:6}]})]);
   assert.deepEqual([saved.areas[0].pickup_days,saved.areas[0].return_days,saved.areas[0].is_default],[3,6,false]);
   const due=async()=>Object.fromEntries((await one('select captain_shipping_due()')).map(x=>[x.order_id,x]));
   assert.equal((await due())[b1],undefined,'a fresh hand-over is not due');
   await raw("update orders set shipping_handed_at=now()-interval '4 days' where id=$1",[b1]);
   assert.deepEqual([(await due())[b1].state,(await due())[b1].days],['pickup',4]);
   await raw("update orders set shipping_handed_at=now()-interval '9 days' where id=$1",[b1]);
   assert.equal((await due())[b1].state,'return');
   await raw("update orders set shipping_handed_at=now()-interval '1 day',shipping_stage='return_started' where id=$1",[b1]);
   assert.equal((await due())[b1].state,'return','a return the company started is waiting to be received');
   await as('cap2');assert.deepEqual((await one('select captain_shipping_settings()')).areas,[],'another captain has no shipping areas');
   assert.deepEqual(await one('select captain_shipping_due()'),[],'another captain has none');
   await as('admin');const list=await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({search:String((await order(b1)).order_no)})]);
   assert.equal(list.rows[0].due.state,'return','the console shows the same state');
  });

  await t.test('a returned order reads plainly to the marketer: returned, the customer did not receive it; no loss text',async()=>{
   await as('cap1');
   const reference=await one('select captain_reference_settings(null)');
   const repeat=await one('select captain_reference_settings($1)',[reference.revision]);
   assert.equal(reference.checked_return,true);
   assert.equal(repeat.checked_return,true);
   assert.deepEqual(repeat.live,reference.live);
   assert.equal('display' in repeat,false);
   assert.equal('captain_can_edit_price' in reference.display,false);
   const fields=Object.fromEntries((await db.query('select key,value from public.settings')).rows.map(r=>[r.key,r.value]));
   assert.deepEqual({...reference.display,...repeat.live},fields);
   const check=(id,bearer)=>one("select captain_checked_return($1,$2,$3,'captain',7000,null)",[b1,id,bearer]);
   await assert.rejects(check(id(99),'captain'),/شركة الشحن/);
   await assert.rejects(check(company,'naturecare'),/تحمّل الخسارة/);
   await check(company,'captain');
   const ev=(await raw("select note from order_events where order_id=$1 order by created_at desc,id desc limit 3",[b1])).map(r=>r.note);
   assert.ok(ev.some(n=>/الزبون لم يستلم/.test(n)));assert.ok(!ev.some(n=>/7000|الخسارة/.test(n)),'the loss is internal');
   await as('Mira');const notice=await one('select marketer_shipping_notice($1)',[b1]);
   assert.deepEqual([notice.stage,notice.returned_unclaimed],['return_received',true]);
   const mine=await one('select marketer_shipping_orders()');
   assert.ok(mine.length>=3);assert.deepEqual(mine.find(x=>x.order_id===b1).returned_unclaimed,true);
   assert.deepEqual(mine.find(x=>x.order_id===b2).has_notice,true);
   await as('cap2');assert.deepEqual(await one('select marketer_shipping_orders()'),[],'only the marketer sees her own');
  });
 }finally{await db.close();}
});
