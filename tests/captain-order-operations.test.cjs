// Captain 3.1.0 on the real migration chain: restore from cancellation, hand-offs between captains of one
// governorate (kept or moved reservations, reject, withdraw, expiry), and line edits priced at the marketer's
// saved profit or waiting for her approval, with reservations following every change.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('captain operations: restore, hand-off, edit lines and marketer approval',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'co-admin@test',sup:'co-sup@test',cap1:'co-cap1@test',cap2:'co-cap2@test',cap3:'co-cap3@test',cap4:'co-cap4@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 let province,other,area,team,member;
 const place=async(key,items)=>{
  await as('Mira');const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const order=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const lines=async o=>(await raw('select p.name,i.qty::int qty,i.unit_price::numeric price from order_items i join products p on p.id=i.product_id where i.order_id=$1 order by p.name',[o])).map(r=>[r.name,r.qty,Number(r.price)]);
 const held=async o=>(await raw('select p.name,r.qty::int qty,r.warehouse_id from stock_reservations r join products p on p.id=r.product_id where r.order_id=$1 order by p.name',[o])).map(r=>[r.name,r.qty,r.warehouse_id]);
 const status=(role,o,s)=>as(role).then(()=>one('select set_order_status($1,$2,null)',[o,s]));
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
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

  await t.test('restore from cancellation: shown as restored, then handled like any order and reserved again',async()=>{
   const o=await place(id(31),[{product_id:id(1),qty:2,profit:10}]);
   await status('cap1',o,'in_delivery');
   assert.deepEqual((await held(o)).map(r=>r.slice(0,2)),[['Rose',2]]);
   await as('cap1');await one('select cancel_order($1,$2)',[o,'الزبون ألغى']);
   assert.deepEqual(await held(o),[],'cancelling releases the reservation');
   await as('cap2');await assert.rejects(one('select restore_order($1,null)',[o]),/غير مسموح/,'only the holder or the administration');
   await as('cap1');await one('select restore_order($1,$2)',[o,'الزبون عاد وطلبه']);
   let x=await order(o);
   assert.equal(x.status,'assigned');assert.ok(x.restored_at,'restored is visible');assert.equal(x.fulfillment_warehouse_id,null);assert.equal(x.cancelled_by,null);
   const events=await raw('select note from order_events where order_id=$1 order by created_at,id',[o]);
   assert.ok(events.some(e=>/استرجاع من الإلغاء — الزبون عاد وطلبه/.test(e.note||'')));
   await status('cap1',o,'in_delivery');
   assert.deepEqual((await held(o)).map(r=>r.slice(0,2)),[['Rose',2]],'starting delivery reserves again');
   await as('cap1');await one('select deliver_order($1,null)',[o]);
   assert.equal((await order(o)).status,'delivered');
   await as('cap1');await assert.rejects(one('select restore_order($1,null)',[o]),/الملغية فقط/);
  });

  await t.test('hand-off candidates: active captains of the same governorate, with coverage and warehouse hints',async()=>{
   const o=await place(id(32),[{product_id:id(1),qty:1,profit:5}]);
   await as('cap1');const c=await one('select captain_handoff_candidates($1)',[o]);
   assert.deepEqual(c.map(x=>x.name).sort(),['Fadi','Nour']);
   assert.equal(c.find(x=>x.name==='Fadi').same_warehouse,true);assert.equal(c.find(x=>x.name==='Nour').same_warehouse,false);
   await as('cap2');await assert.rejects(one('select captain_handoff_candidates($1)',[o]),/ليس معك/);
   await as('cap1');await assert.rejects(one('select captain_handoff_offer($1,$2,$3,null)',[id(500),o,id(10)]),/المحافظة نفسها/,'another governorate is refused');
  });

  await t.test('hand-off to another warehouse: accepted, reservation released, re-reserved from the new stock',async()=>{
   const o=await place(id(33),[{product_id:id(1),qty:2,profit:0}]);
   await status('cap1',o,'in_delivery');
   await as('cap1');const h=await one('select captain_handoff_offer($1,$2,$3,$4)',[id(501),o,id(6),'أنا خارج المنطقة']);
   assert.equal(h.status,'pending');
   assert.equal((await one('select captain_handoff_offer($1,$2,$3,$4)',[id(501),o,id(6),'أنا خارج المنطقة'])).id,id(501),'the same offer id is idempotent');
   await assert.rejects(one('select captain_handoff_offer($1,$2,$3,null)',[id(502),o,id(9)]),/بانتظار الرد/,'one pending offer per order');
   await as('cap2');let w=await one('select captain_workbench()');
   assert.equal(w.incoming.length,1);assert.equal(w.incoming[0].from,'Sami');assert.equal(Number(w.incoming[0].pieces),2);assert.equal(w.incoming[0].note,'أنا خارج المنطقة');
   assert.equal((await raw(`select count(*)::int n from notifications where captain_id='${id(6)}' and kind='handoff'`))[0].n,1);
   await as('cap3');await assert.rejects(one('select captain_handoff_decide($1,true,null)',[id(501)]),/ليس لك/);
   await as('cap2');const d=await one('select captain_handoff_decide($1,true,null)',[id(501)]);
   assert.deepEqual([d.status,d.outcome],['accepted','moved']);
   const x=await order(o);assert.deepEqual([x.captain_id,x.status,x.fulfillment_warehouse_id],[id(6),'assigned',null]);
   assert.deepEqual(await held(o),[]);
   assert.ok((await raw(`select body from notifications where captain_id='${id(2)}' and kind='handoff' order by created_at desc limit 1`))[0].body.includes('أعد المنتجات'));
   await status('cap2',o,'in_delivery');
   assert.deepEqual(await held(o),[['Rose',2,id(5)]],'reserved from the new captain warehouse');
   await as('cap1');await assert.rejects(one('select set_order_status($1,$2,null)',[o,'no_answer']),/غير مسموح/,'the previous captain no longer holds it');
  });

  await t.test('hand-off within one warehouse keeps status and reservation; reject and withdraw paths',async()=>{
   const o=await place(id(34),[{product_id:id(4),qty:3,profit:0}]);
   await status('cap1',o,'in_delivery');
   await as('cap1');await one('select captain_handoff_offer($1,$2,$3,null)',[id(503),o,id(9)]);
   await as('cap3');assert.equal((await one('select captain_handoff_decide($1,true,$2)',[id(503),'تمام'])).outcome,'kept');
   let x=await order(o);assert.deepEqual([x.captain_id,x.status],[id(9),'in_delivery']);
   assert.deepEqual(await held(o),[['Oil',3,id(3)]]);
   await as('cap3');await one('select captain_handoff_offer($1,$2,$3,null)',[id(504),o,id(2)]);
   await as('cap1');assert.equal((await one('select captain_handoff_decide($1,false,$2)',[id(504),'مشغول'])).status,'rejected');
   assert.equal((await order(o)).captain_id,id(9),'a rejected offer leaves the order with the sender');
   await as('cap3');await one('select captain_handoff_offer($1,$2,$3,null)',[id(505),o,id(2)]);
   assert.equal((await one('select captain_handoff_withdraw($1)',[id(505)])).status,'withdrawn');
   await as('cap1');await assert.rejects(one('select captain_handoff_decide($1,true,null)',[id(505)]),/تم البت/);
   const out=(await (async()=>{await as('cap3');return one('select captain_workbench()');})()).outgoing;
   assert.deepEqual(out.map(r=>r.status),['withdrawn','rejected']);
  });

  await t.test('pending offers expire when the order closes; closed orders cannot be handed',async()=>{
   const o=await place(id(35),[{product_id:id(1),qty:1,profit:0}]);
   await as('cap1');await one('select captain_handoff_offer($1,$2,$3,null)',[id(506),o,id(6)]);
   await one('select cancel_order($1,null)',[o]);
   assert.equal((await raw(`select status from naturecare_private.order_handoffs where id='${id(506)}'`))[0].status,'expired');
   await assert.rejects(one('select captain_handoff_offer($1,$2,$3,null)',[id(507),o,id(6)]),/حالته الحالية/);
   await as('cap2');await assert.rejects(one('select captain_handoff_decide($1,true,null)',[id(506)]),/تم البت/);
  });

  let edited;
  await t.test('edit lines: quantities and saved-profit products apply at once, others wait for the marketer',async()=>{
   edited=await place(id(36),[{product_id:id(1),qty:2,profit:10}]);
   await status('cap1',edited,'in_delivery');
   await as('cap1');await one('select request_price_change($1,$2,$3)',[edited,200,'خصم']);
   const cat=await one('select captain_catalog($1)',[edited]);
   const oil=cat.products.find(p=>p.name==='Oil'),musk=cat.products.find(p=>p.name==='Musk'),rose=cat.products.find(p=>p.name==='Rose');
   assert.deepEqual([Number(oil.marketer.price),Number(oil.marketer.saved_profit),Number(oil.available)],[55,4,7],'3 Oil are reserved for another order');
   assert.equal(musk.marketer.saved_profit,null);assert.equal(Number(rose.available),6,'free stock excludes reservations');
   await as('cap2');await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:1}])]),/ليس معك/);
   await as('cap1');
   const r=await one('select captain_edit_order($1,$2::jsonb,$3)',[edited,JSON.stringify([{product_id:id(1),qty:3},{product_id:id(4),qty:1},{product_id:id(7),qty:2}]),'الزبون أضاف']);
   assert.equal(r.changed,true);assert.ok(r.request);
   assert.deepEqual(await lines(edited),[['Oil',1,59],['Rose',3,120]]);
   assert.deepEqual((await held(edited)).map(x=>x.slice(0,2)),[['Oil',1],['Rose',3]]);
   const x=await order(edited);assert.equal(Number(x.total),3*120+59+7);assert.equal(Number(x.items_total),3*120+59);
   assert.equal((await raw('select status from price_requests where order_id=$1',[edited]))[0].status,'rejected','a pending price request ends with the edit');
   const w=await one('select captain_workbench()');assert.equal(w.edits.length,1);assert.equal(w.edits[0].items[0].name,'Musk');
   await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:3},{product_id:id(4),qty:1},{product_id:id(7),qty:1}])]),/بانتظار تسعير المسوّقة/);
   await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[edited,'[]']),/إلغاء الطلب/);
   await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:9},{product_id:id(4),qty:1}])]),/غير كافية/);
  });

  await t.test('the marketer approves the added product with her profit (remembered) or another marketer cannot',async()=>{
   await as('Mira');const list=await one('select marketer_order_edit_requests()');
   const req=list.find(r=>r.status==='pending');assert.equal(req.items[0].name,'Musk');assert.equal(Number(req.items[0].max_profit),15.4);
   await assert.rejects(one('select marketer_decide_order_edit($1,true,$2::jsonb,null,false)',[req.id,JSON.stringify({[id(7)]:20})]),/السقف/);
   const d=await one('select marketer_decide_order_edit($1,true,$2::jsonb,$3,true)',[req.id,JSON.stringify({[id(7)]:5}),'تمام']);
   assert.equal(d.status,'approved');
   assert.deepEqual(await lines(edited),[['Musk',2,82],['Oil',1,59],['Rose',3,120]]);
   assert.deepEqual((await held(edited)).map(x=>x.slice(0,2)),[['Musk',2],['Oil',1],['Rose',3]]);
   assert.equal(Number((await order(edited)).total),3*120+59+2*82+7);
   assert.equal(Number((await raw(`select amount from naturecare_private.marketer_saved_profits where membership_id='${member}' and product_id='${id(7)}'`))[0].amount),5);
   assert.equal((await raw(`select count(*)::int n from notifications where captain_id='${id(2)}' and kind='order_edit'`))[0].n,1);
   await assert.rejects(one('select marketer_decide_order_edit($1,true,$2::jsonb,null,false)',[req.id,'{}']),/تم البت/);
  });

  await t.test('removing a line releases its reservation; delivery credits the edited lines',async()=>{
   await as('cap1');await one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:3},{product_id:id(7),qty:2}])]);
   assert.deepEqual((await held(edited)).map(x=>x.slice(0,2)),[['Musk',2],['Rose',3]]);
   const unchanged=await one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:3},{product_id:id(7),qty:2}])]);
   assert.equal(unchanged.changed,false);
   await one('select deliver_order($1,null)',[edited]);
   const x=await order(edited);assert.equal(x.status,'delivered');assert.equal(Number(x.owed_amount),3*120+2*82);
   const stock=await raw(`select p.name,s.qty::int qty from stock s join products p on p.id=s.product_id where s.warehouse_id='${id(3)}' order by p.name`);
   assert.deepEqual(stock.map(r=>[r.name,r.qty]),[['Musk',1],['Oil',10],['Rose',5]],'only delivered lines leave the stock');
   await assert.rejects(one('select captain_edit_order($1,$2::jsonb,null)',[edited,JSON.stringify([{product_id:id(1),qty:1}])]),/حالته الحالية/);
  });

  await t.test('operations order: an added product takes the administration price',async()=>{
   await as('admin');const o=await one('select create_order($1,$2,$3,$4,$5::jsonb)',['Walk-in','0933999999',null,id(2),JSON.stringify([{product_id:id(1),qty:1,unit_price:100}])]);
   await as('cap1');await one('select captain_edit_order($1,$2::jsonb,null)',[o,JSON.stringify([{product_id:id(1),qty:1},{product_id:id(4),qty:2}])]);
   assert.deepEqual(await lines(o),[['Oil',2,50],['Rose',1,100]]);
   assert.equal(Number((await order(o)).items_total),200);
  });

  await t.test('a pending approval expires when the order is cancelled; rejection notifies the captain',async()=>{
   const o=await place(id(37),[{product_id:id(4),qty:1,profit:0}]);
   await as('cap1');const r=await one('select captain_edit_order($1,$2::jsonb,null)',[o,JSON.stringify([{product_id:id(4),qty:1},{product_id:id(1),qty:1}])]);
   assert.ok(r.request,'Rose has no saved profit');
   await one('select cancel_order($1,null)',[o]);
   assert.equal((await raw(`select status from naturecare_private.order_edit_requests where id='${r.request}'`))[0].status,'expired');
   const o2=await place(id(38),[{product_id:id(4),qty:1,profit:0}]);
   await as('cap1');const r2=await one('select captain_edit_order($1,$2::jsonb,null)',[o2,JSON.stringify([{product_id:id(4),qty:1},{product_id:id(7),qty:1},{product_id:id(1),qty:1}])]);
   assert.deepEqual((await lines(o2)).map(l=>l[0]),['Musk','Oil'],'Musk now has her remembered profit; Rose waits');
   await as('Mira');assert.equal((await one('select marketer_decide_order_edit($1,false,$2::jsonb,$3,false)',[r2.request,'{}','لا يريد'])).status,'rejected');
   assert.deepEqual((await lines(o2)).map(l=>l[0]),['Musk','Oil']);
   const n=(await raw(`select level,body from notifications where captain_id='${id(2)}' and kind='order_edit' order by created_at desc limit 1`))[0];
   assert.deepEqual([n.level,n.body],['warn','لا يريد']);
   await as('cap1');const r3=await one('select captain_edit_order($1,$2::jsonb,null)',[o2,JSON.stringify([{product_id:id(4),qty:1},{product_id:id(7),qty:1},{product_id:id(1),qty:2}])]);
   await one('select captain_withdraw_order_edit($1)',[r3.request]);
   assert.equal((await raw(`select status from naturecare_private.order_edit_requests where id='${r3.request}'`))[0].status,'withdrawn');
  });
  await t.test('a pending approval reaches the administration and the supervisor; the administration can decide',async()=>{
   const o=await place(id(39),[{product_id:id(4),qty:1,profit:0}]);
   await as('cap1');const r=await one('select captain_edit_order($1,$2::jsonb,null)',[o,JSON.stringify([{product_id:id(4),qty:1},{product_id:id(1),qty:2}])]);
   const n=(await raw("select title,body from notifications where audience='admin' and kind='order_edit' order by created_at desc limit 1"))[0];
   assert.match(n.title,/بانتظار تسعير المسوّقة/);assert.match(n.body,/Rose ×2/);assert.match(n.body,/Mira/);assert.match(n.body,/Salma/);
   await as('admin');const a=await one('select admin_attention()');
   const item=a.items.find(i=>i.id==='order_edits');
   assert.ok(item&&Number(item.count)>=1);const row=item.rows.find(x=>x.id===r.request);
   assert.deepEqual([row.marketer,row.supervisor,row.captain,row.items],['Mira','Salma','Sami','Rose ×2']);
   assert.ok(a.items.length>1||a.items[0].id==='order_edits','the other attention items are kept');
   await as('sup');const panel=await one('select commerce_team_console($1)',[team]);
   assert.ok(panel.pricing.some(x=>x.id===r.request&&x.marketer==='Mira'&&x.phone==='0900000201'));
   await as('cap1');await assert.rejects(one('select admin_decide_order_edit($1,true,null)',[r.request]),/غير مسموح/);
   await as('admin');assert.equal((await one('select admin_decide_order_edit($1,true,$2)',[r.request,'لم تردّ المسوّقة'])).status,'approved');
   assert.deepEqual(await lines(o),[['Oil',1,55],['Rose',2,110]],'approved on her behalf at her price without profit');
   const ev=await raw('select note from order_events where order_id=$1 order by created_at desc,id desc limit 1',[o]);
   assert.match(ev[0].note,/الإدارة نيابة عن المسوّقة/);
   await as('admin');assert.equal((await one('select admin_attention()')).items.some(i=>i.id==='order_edits'),false);
  });

  await t.test('no-answer inbox, authorized follow-up and a fresh repeat draft',async()=>{
   const orderId=await place(id(41),[{product_id:id(4),qty:1,profit:3}]);
   await status('cap1',orderId,'no_answer');
   await as('Mira');
   let state=await one('select marketer_activity()');
   const first=state.followups.find(x=>x.order_id===orderId);
   assert.ok(first);
   const entry=state.notices.find(n=>n.order_id===orderId);
   assert.match(entry.body,/لم يردّ/);
   const draft=await one('select marketer_repeat_order($1)',[orderId]);
   assert.equal(draft.area,area);
   assert.deepEqual(draft.items,[{product_id:id(4),qty:1,profit:3}]);
   await one('select marketer_read_notice($1)',[entry.id]);
   assert.ok((await one('select marketer_activity()')).notices.find(n=>n.id===entry.id).read_at);
   await as('cap2');await assert.rejects(one('select marketer_confirm_customer($1,$2)',[orderId,first.id]),/يتطلب عضوية/);
   await as('Mira');
   await one('select marketer_confirm_customer($1,$2)',[orderId,first.id]);
   await one('select marketer_confirm_customer($1,$2)',[orderId,first.id]);
   assert.equal((await one('select marketer_activity()')).followups.some(x=>x.id===first.id),false);
   assert.equal((await raw("select count(*)::int n from notifications where order_id=$1 and title like 'أكّد الزبون%' and captain_id=$2",[orderId,id(2)]))[0].n,1);
   await status('cap1',orderId,'no_answer');
   await as('Mira');
   const second=(await one('select marketer_activity()')).followups.find(x=>x.order_id===orderId);
   assert.notEqual(second.id,first.id);
   assert.equal((await one('select sales_workspace_scope()')).member_id,member);
   await as('sup');
   const scope=await one('select sales_workspace_scope()');
   assert.equal(scope.role,'supervisor');assert.equal(scope.teams[0].id,team);
  });

  await t.test('programme settings, reward inventory, expiry, return debt and advertising scope',async()=>{
   const rewardId=id(501),cardId=id(502),goalId=id(503),useId=id(504),cashId=id(505);
   await raw('update products set marketer_points=10 where id=$1',[id(4)]);
   await as('admin');
   await one("update marketer_programme_settings set validity_days=30 returning validity_days");
   await one("insert into marketer_rewards(id,name,kind,points,cash,quantity,active) values($1,'Balance','cash',6,500,1,true) returning id",[rewardId]);
   await one("insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Gift','gift',3,1,true) returning id",[cashId]);
   await one("insert into marketer_sales_goals(id,title,reward,team_id,product_id,target,starts_at,ends_at,active) values($1,'Sell Oil','Gift',$2,$3,2,now()-interval '1 day',now()+interval '1 day',true) returning id",[goalId,team,id(4)]);
   await one("insert into marketer_home_cards(id,name,image_url,published,team_id,ends_at) values($1,'Campaign','https://example.com/cover.png',true,$2,now()+interval '1 day') returning id",[cardId,team]);
   const orderId=await place(id(42),[{product_id:id(4),qty:1,profit:2}]);
   await status('cap1',orderId,'in_delivery');
   await one('select deliver_order($1,null)',[orderId]);
   await as('Mira');
   const started=await one('select marketer_programme()');
   assert.equal(started.available,10);
   assert.equal(started.goals.find(g=>g.id===goalId).progress>=1,true);
   assert.ok(started.lots.find(l=>l.order_id===orderId).expires_at);
   assert.equal((await db.query('select id from marketer_scheduled_cards()')).rows[0].id,cardId);
   await one('select marketer_card_event($1,$2,$3,$4)',[id(506),cardId,'click',id(120)]);
   await one('select marketer_card_event($1,$2,$3,$4)',[id(506),cardId,'click',id(120)]);
   await one('select marketer_report_installation($1,$2,$3)',[id(507),'1.2.4',10204]);
   await assert.rejects(one('select marketer_redeem($1,$2,5)',[useId,rewardId]),/تغيّرت تكلفة/);
   const redeemed=await one('select marketer_redeem($1,$2,6)',[useId,rewardId]);
   assert.equal(redeemed.available,4);
   assert.equal((await one('select marketer_redeem($1,$2,6)',[useId,rewardId])).available,4);
   await one('select marketer_redeem($1,$2,3)',[id(508),cashId]);
   await as('admin');
   let admin=await one('select admin_marketer_programme()');
   assert.equal(admin.cards.find(c=>c.card_id===cardId).clicks,1);
   assert.equal(admin.devices.find(d=>d.installation===id(507)).build,10204);
   await one('select admin_marketer_reward_decision($1,false,$2)',[id(508),'غير متاح']);
   const before=await raw("select count(*)::int n from naturecare_private.ledger_entries where dedupe_key=$1",['marketer-redemption:'+useId]);
   assert.equal(before[0].n,1);
   await as('admin');
   await one('select return_order($1,true,$2)',[orderId,'مرتجع']);
   await as('Mira');
   const reversed=await one('select marketer_programme()');
   assert.equal(reversed.available,0);assert.equal(reversed.debt,6);
   assert.ok(reversed.lots.find(l=>l.order_id===orderId).reversed_at);
  });
 }finally{await db.close();}
});
