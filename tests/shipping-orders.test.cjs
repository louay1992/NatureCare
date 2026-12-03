// Shipping orders (cash on delivery through shipping companies) on the real migration chain: area setup, the type
// stamped at creation, the officer's path, the company owing the cash instead of the captain, profit credited only when
// the company's money arrives, and returns with who bears the loss.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('shipping orders: setup, stages, company owes the cash, profit on settlement, returns',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sh-admin@test',sup:'sh-sup@test',cap1:'sh-cap1@test',cap2:'sh-cap2@test',cap3:'sh-cap3@test',cap4:'sh-cap4@test'};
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

  await t.test('setup: validation, the officer becomes the area captain, a normal area stays delivery',async()=>{
   await as('admin');
   await assert.rejects(one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,[shipArea],'shipping',null,id(2)]),/شركة شحن فعالة/);
   await assert.rejects(one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,[shipArea],'shipping',company,null]),/مسؤول الشحن/);
   await assert.rejects(one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,null,'shipping',company,id(2)]),/محافظة أو مناطق/);
   await assert.rejects(one('select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'zajil'})]),/بهذا الاسم/);
   assert.equal(await one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,[shipArea],'shipping',company,id(2)]),1);
   const a=(await raw('select * from delivery_areas where id=$1',[shipArea]))[0];
   assert.deepEqual([a.fulfillment_mode,a.shipping_company_id,a.captain_id],['shipping',company,id(2)]);
   await as('cap2');await assert.rejects(one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,[shipArea],'delivery',null,null]),/غير مسموح/);
   const normal=await place(id(40),[{product_id:id(1),qty:1,profit:10}]);
   const n=await order(normal);assert.deepEqual([n.fulfillment_type,n.shipping_company_id,n.shipping_stage],['delivery',null,null]);
  });

  await t.test('a marketer order in a shipping area is stamped and goes to the officer',async()=>{
   o1=await place(id(41),[{product_id:id(1),qty:2,profit:10}],shipArea);
   const o=await order(o1);
   assert.deepEqual([o.fulfillment_type,o.shipping_company_id,o.shipping_stage,o.status,o.captain_id],['shipping',company,'awaiting_confirmation','assigned',id(2)]);
   await db.exec(`reset role;update delivery_areas set fulfillment_mode='delivery',shipping_company_id=null where id='${shipArea}'`);
   assert.equal((await order(o1)).fulfillment_type,'shipping','changing the area later does not change a placed order');
   await db.exec(`update delivery_areas set fulfillment_mode='shipping',shipping_company_id='${company}' where id='${shipArea}'`);
  });

  await t.test('the old paths cannot move a shipping order; only the shipping functions can',async()=>{
   await as('cap1');
   await assert.rejects(one('select deliver_order($1,null)',[o1]),/غير جاهز للتسليم/);
   await assert.rejects(status('cap1',o1,'in_delivery'),/طلب شحن/);
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o1,'ZJ-1001',id(99)]),/أكّد الطلب مع الزبون/,'not before the customer confirmed');
   await confirmOrder(o1);const rc=await receipt(o1);await as('cap1');
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o1,'ab',rc]),/رقم البوليصة/);
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o1,'ZJ-1001',id(98)]),/صوّر إشعار الشحن/,'not without the photo of the notice');
   await as('cap2');await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o1,'ZJ-1001',rc]),/غير مسموح/);
   await as('cap1');await one('select shipping_handoff($1,$2,$3,$4)',[o1,'ZJ-1001',rc,'سلمت في الفرع']);
   const o=await order(o1);
   assert.deepEqual([o.status,o.shipping_stage,o.waybill_no],['in_delivery','handed_to_carrier','ZJ-1001']);
   assert.deepEqual(await held(o1),[['Rose',2,id(3)]],'the stock is reserved from the officer warehouse');
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o1,'ZJ-1002',rc]),/أكّد الطلب مع الزبون/);
  });

  await t.test('waybill numbers are unique per company',async()=>{
   o2=await place(id(42),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await confirmOrder(o2);const rc2=await receipt(o2);await as('cap1');await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o2,'zj-1001',rc2]),/مستخدم لطلب آخر/);
   await one('select shipping_handoff($1,$2,$3,null)',[o2,'ZJ-1002',rc2]);
  });

  await t.test('stages: in transit, failed attempt needs a reason, then delivered; the company owes, custody does not',async()=>{
   await as('cap1');
   await one('select shipping_progress($1,$2,null)',[o1,'in_transit']);
   await assert.rejects(one('select shipping_progress($1,$2,null)',[o1,'delivery_failed']),/سبب/);
   await one('select shipping_progress($1,$2,$3)',[o1,'delivery_failed','لا يرد']);
   assert.equal((await order(o1)).shipping_stage,'delivery_failed');
   const before=await stock();
   await one('select shipping_deliver($1,null)',[o1]);
   const o=await order(o1);
   assert.deepEqual([o.status,o.shipping_stage,o.cod_state,Number(o.owed_amount),Number(o.cod_amount)],['delivered','delivered_by_carrier','due_from_carrier',0,Number(o.items_total)+15]);
   assert.equal(await stock(),before-2,'stock left at delivery');
   assert.equal(await balance(),0,'the captain holds no cash for a shipping order');
   assert.equal((await raw(`select count(*)::int n from naturecare_private.custody_entries where order_id='${o1}'`))[0].n,0);
   assert.deepEqual(await ledger(o1),[],'no profit before the company pays');
   await assert.rejects(one('select shipping_deliver($1,null)',[o1]),/ليس عند شركة الشحن/);
  });

  await t.test('profit is credited once, when the money arrives',async()=>{
   await db.exec(`reset role;update orders set cod_state='settled' where id='${o1}'`);
   const credited=await ledger(o1);
   assert.ok(credited.length>=1&&credited.some(([r,a])=>r==='marketer'&&a===20),JSON.stringify(credited));
   await db.exec(`update orders set cod_state='settled' where id='${o1}'`);
   assert.deepEqual(await ledger(o1),credited,'settling twice does not credit twice');
  });

  await t.test('return: the parcel comes back, stock is free, the loss bearer and amount are recorded, no profit',async()=>{
   await as('cap1');await one('select shipping_start_return($1,$2)',[o2,'رفض الزبون']);
   assert.equal((await order(o2)).shipping_stage,'return_started');
   await assert.rejects(one('select shipping_receive_return($1,$2,0)',[o2,'nobody']),/من يتحمل/);
   await assert.rejects(one('select shipping_receive_return($1,$2,-1)',[o2,'captain']),/مبلغ الخسارة/);
   await one('select shipping_receive_return($1,$2,$3,$4)',[o2,'captain',25,'وصل المرتجع']);
   const o=await order(o2);
   assert.deepEqual([o.status,o.shipping_stage,o.return_loss_bearer,Number(o.return_loss_amount)],['cancelled','return_received','captain',25]);
   assert.deepEqual(await held(o2),[]);
   assert.deepEqual(await ledger(o2),[]);
   assert.equal(await balance(),0,'the loss is the captain own cost: nothing is charged to his custody');
  });

  await t.test('a restored shipping order starts its stages again',async()=>{
   await as('admin');await one('select restore_order($1,null)',[o2]);
   const o=await order(o2);
   assert.deepEqual([o.shipping_stage,o.waybill_no,o.return_loss_bearer],['awaiting_confirmation',null,null]);
   await handoff(o2,'ZJ-2002');
  });

  await t.test('a captain cancel before the hand-off works and a delivery order is not a shipping order',async()=>{
   o3=await place(id(43),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await as('cap1');await one('select cancel_order($1,$2)',[o3,'الزبون ألغى']);
   assert.equal((await order(o3)).status,'cancelled');
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[(await raw("select id from orders where fulfillment_type='delivery' limit 1"))[0].id,'ZZ-9999',id(97)]),/ليس طلب شحن/);
  });

  await t.test('fees: the province fee and the officer wage are saved on the order; the wage is not a captain statement wage',async()=>{
   await as('admin');
   await assert.rejects(one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[shipArea],'shipping',company,id(2),-1,null]),/أجرة الشحن/);
   await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[shipArea],'shipping',company,id(2),20,3]);
   const a=(await raw('select delivery_fee::numeric f,officer_fee::numeric w from delivery_areas where id=$1',[shipArea]))[0];
   assert.deepEqual([Number(a.f),Number(a.w)],[20,3]);
   const o=await place(id(44),[{product_id:id(1),qty:1,profit:10}],shipArea);o4=o;await as('admin');
   const r=await order(o);assert.deepEqual([Number(r.delivery_fee),Number(r.officer_fee)],[20,3]);
   await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[shipArea],'shipping',company,id(2),15,null]);
   assert.equal(Number((await order(o)).officer_fee),3,'later area changes do not touch a placed order');
   await handoff(o,'ZJ-3003');await one('select shipping_deliver($1,null)',[o]);
   const w=await one("select captain_account_overview(current_date-30,current_date+1)");
   assert.equal(Number(w.wages.delivery),0,'a shipping order is not a wage in the captain statement');
  });

  await t.test('settlement: one transfer pays orders once, computes fees, credits profit, reports the difference',async()=>{
   await as('admin');
   const items=[{order_id:o1},{order_id:o4}];
   await assert.rejects(one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,null)',[id(90),company,'2026-12-02',100,JSON.stringify([{order_id:o1}])]),/ليس مستحقاً/);
   await as('cap1');await assert.rejects(one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,null)',[id(91),company,'2026-12-02',100,JSON.stringify([{order_id:o4}])]),/غير مسموح/);
   await as('admin');
   await assert.rejects(one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,null)',[id(92),company,'2026-12-02',100,JSON.stringify([{order_id:o4,fee:99999}])]),/رسوم/);
   const due=Number((await order(o4)).cod_amount);
   const sid=await one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,$6)',[id(93),company,'2026-12-02',due-10,JSON.stringify([{order_id:o4}]),'تحويل أول']);
   const s=(await raw('select * from carrier_settlements where id=$1',[sid]))[0];
   assert.deepEqual([Number(s.gross_amount),Number(s.fees_total),Number(s.expected_net),Number(s.difference)],[due,Math.round(due*2)/100,due-Math.round(due*2)/100,-10+Math.round(due*2)/100]);
   assert.equal((await order(o4)).cod_state,'settled');
   assert.ok((await ledger(o4)).some(([r])=>r==='marketer'),'profit credited with the money');
   assert.equal(await one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,$6)',[id(93),company,'2026-12-02',due-10,JSON.stringify([{order_id:o4}]),'تحويل أول']),sid,'a repeat returns the same settlement');
   await assert.rejects(one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,null)',[id(94),company,'2026-12-02',1,JSON.stringify([{order_id:o4}])]),/ليس مستحقاً/,'an order is paid once');
   assert.equal((await one('select admin_shipping_settlements($1)',[company])).rows.length,1);
  });

  await t.test('write-off, officer fees and loss follow-up',async()=>{
   const o6=await place(id(46),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await handoff(o6,'ZJ-6006');await one('select shipping_receive_return($1,$2,$3,null)',[o6,'captain',25]);
   await as('admin');
   const ov=await one('select admin_shipping_overview()');
   const co=ov.companies.find(c=>c.id===company);
   assert.deepEqual([co.due_count,Number(co.due_total)>0],[0,false],'o1 was settled directly and o4 through the settlement');
   assert.ok(ov.officer_fees.length>=1&&Number(ov.officer_fees[0].total)>=3);
   assert.deepEqual(ov.return_losses.map(r=>[r.name,Number(r.total)]),[['Sami',25]]);
   assert.equal(await one('select admin_pay_officer_fees($1)',[ov.officer_fees[0].order_ids]),ov.officer_fees[0].orders);
   assert.equal(await one('select admin_pay_officer_fees($1)',[ov.officer_fees[0].order_ids]),0,'paid once');
   assert.equal(await balance(),0,'a return loss never touches custody');
   const o7=await place(id(47),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await handoff(o7,'ZJ-7007');await one('select shipping_receive_return($1,$2,$3,null)',[o7,'naturecare',40]);
   await as('admin');
   const back=(await one('select admin_shipping_overview()')).reimbursements;
   assert.deepEqual(back.map(r=>[r.name,Number(r.total),r.orders]),[['Sami',40,1]],'a loss on the company is a reimbursement owed to the captain');
   assert.equal(await one('select admin_pay_return_reimbursements($1)',[back[0].order_ids]),1);
   assert.equal(await one('select admin_pay_return_reimbursements($1)',[back[0].order_ids]),0,'reimbursed once');
   assert.deepEqual((await one('select admin_shipping_overview()')).reimbursements,[]);
   assert.equal(await balance(),0,'reimbursement never touches custody');
   await as('cap1');await assert.rejects(one('select admin_pay_return_reimbursements($1)',[[o7]]),/غير مسموح/);
   await as('admin');
   const o5=await place(id(45),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await handoff(o5,'ZJ-5005');await one('select shipping_deliver($1,null)',[o5]);
   await as('admin');await assert.rejects(one('select admin_write_off_shipping_order($1,null)',[o5]),/سبب/);
   await one('select admin_write_off_shipping_order($1,$2)',[o5,'ضاعت الشحنة']);
   const r=await order(o5);assert.equal(r.cod_state,'written_off');assert.deepEqual(await ledger(o5),[],'no profit for a written-off order');
  });

  await t.test('console lists: coverage, orders with filters and tracking links',async()=>{
   await as('admin');
   const cov=await one('select admin_shipping_coverage()');
   const area=cov.provinces.flatMap(p=>p.areas).find(a=>a.id===shipArea);
   assert.deepEqual([area.mode,area.company_id,area.captain_id,Number(area.officer_fee)],['shipping',company,id(2),3].map((v,i)=>i===3?Number(area.officer_fee):v));
   const list=await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({search:'ZJ-1001'})]);
   assert.equal(list.total,1);assert.equal(list.rows[0].tracking_url,'https://zajil.example/t/ZJ-1001');
   const settled=await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({cod:'settled'})]);assert.equal(settled.total,2);
   await as('cap1');await assert.rejects(one('select admin_shipping_overview()'),/غير مسموح/);
  });

  await t.test('the officer sees only the companies of his own shipping areas and orders',async()=>{
   await as('cap1');
   const mine=await one('select shipping_company_lookup()');
   assert.deepEqual(mine.map(c=>[c.id,c.name,c.tracking_url,c.return_loss_bearer]),[[company,'Zajil','https://zajil.example/t/{waybill}','captain']]);
   assert.ok(!('remit_days' in mine[0])&&!('cod_fee_percent' in mine[0]),'no commercial terms');
   await as('cap2');assert.deepEqual(await one('select shipping_company_lookup()'),[],'another captain sees none');
   await as('admin');assert.equal((await one('select shipping_company_lookup()')).length,1);
  });

  await t.test('collection fees: amount tiers per company set by the officer, area exceptions, frozen on each order',async()=>{
   const tiers=[{from:0,to:200,fee:5},{from:201,to:null,fee:9}],fee=t=>t<=200?5:9;
   const total=async o=>{const r=await order(o);return Number(r.items_total)+Number(r.delivery_fee);};
   const expected=async o=>{const v=(await raw('select naturecare_private.shipping_expected_fee($1) f',[o]))[0].f;return v===null?null:Number(v);};
   await as('cap1');
   let view=await one('select captain_shipping_fees()');
   assert.deepEqual(view.map(c=>[c.company_id,c.company,c.tiers,c.exceptions]),[[company,'Zajil',[],[]]]);
   const bad=(list,re)=>assert.rejects(one('select captain_save_shipping_fees($1,null,$2::jsonb)',[company,JSON.stringify(list)]),re);
   await bad([{from:1,to:null,fee:5}],/من 0/);
   await bad([{from:0,to:200,fee:5},{from:250,to:null,fee:9}],/مباشرة/);
   await bad([{from:0,to:null,fee:5},{from:1,to:null,fee:9}],/الأخيرة/);
   await bad([{from:0,to:200,fee:-1}],/رسوم الشريحة/);
   await bad([{from:0,to:200,fee:5},{from:201,to:100,fee:9}],/نهاية الشريحة/);
   await bad(Array.from({length:21},(_,i)=>({from:i,to:i,fee:1})),/عشرين/);
   view=await one('select captain_save_shipping_fees($1,null,$2::jsonb)',[company,JSON.stringify(tiers)]);
   assert.deepEqual(view[0].tiers,tiers);
   assert.equal(view[0].updated_by_admin,false);
   await as('cap2');await assert.rejects(one('select captain_save_shipping_fees($1,null,$2::jsonb)',[company,JSON.stringify(tiers)]),/ليست من مناطق/);
   // A second shipping area of the same company, with its own fee.
   await as('admin');const dummar=await save('area',null,{name:'Dummar',province_id:province,delivery_fee:15});
   await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[dummar],'shipping',company,id(2),15,null]);
   await as('cap1');
   view=await one('select captain_save_shipping_fees($1,$2,$3::jsonb)',[company,dummar,JSON.stringify([{from:0,to:null,fee:2}])]);
   assert.deepEqual(view[0].exceptions.map(e=>[e.area_id,e.name,e.tiers]),[[dummar,'Dummar',[{from:0,to:null,fee:2}]]]);
   assert.deepEqual(view[0].areas.map(a=>a.name).sort(),['Dummar','Qudsaya']);
   await assert.rejects(one('select captain_save_shipping_fees($1,$2,$3::jsonb)',[company,area,JSON.stringify(tiers)]),/ليست من مناطق/,'a delivery area takes no exception');
   // Each order keeps the rule that applied when it was placed; a later change applies to new orders only.
   const a=await place(id(61),[{product_id:id(4),qty:1,profit:0}],shipArea),b=await place(id(62),[{product_id:id(4),qty:1,profit:0}],dummar);
   assert.equal((await order(a)).carrier_fee_rule.source,'company');
   assert.equal((await order(b)).carrier_fee_rule.source,'area');
   await as('cap1');await one('select captain_save_shipping_fees($1,null,$2::jsonb)',[company,JSON.stringify([{from:0,to:null,fee:777}])]);
   assert.equal(await expected(a),fee(await total(a)),'a later change does not touch a placed order');
   assert.equal(await expected(b),2,'the area exception wins over the company tiers');
   const c=await place(id(63),[{product_id:id(4),qty:1,profit:0}],shipArea);
   assert.equal(await expected(c),777,'a new order takes the new tiers');
   await as('admin');
   const row=(await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({company})])).rows.find(r=>r.id===b);
   assert.equal(Number(row.expected_fee),2,'the console sees the expected fee');
   // The company settlement fills each fee from the order's own rule.
   await handoff(a,'ZJ-6001');await as('cap1');await one('select shipping_deliver($1,null)',[a]);
   await as('admin');
   const sid=await one('select admin_record_carrier_settlement($1,$2,$3,$4,$5::jsonb,null)',[id(95),company,'2026-12-02',0,JSON.stringify([{order_id:a}])]);
   assert.equal(Number((await raw('select fee from carrier_settlement_items where settlement_id=$1',[sid]))[0].fee),fee(await total(a)));
   // The console reads and edits the same schedules; an empty list removes an exception.
   let all=await one('select admin_shipping_fees()');
   const mine=all.find(x=>x.captain_id===id(2)&&x.company_id===company);
   assert.deepEqual([mine.captain_name,mine.tiers],['Sami',[{from:0,to:null,fee:777}]]);
   all=await one('select admin_save_shipping_fees($1,$2,$3,$4::jsonb)',[id(2),company,dummar,'[]']);
   assert.deepEqual(all.find(x=>x.captain_id===id(2)).exceptions,[]);
   all=await one('select admin_save_shipping_fees($1,$2,null,$3::jsonb)',[id(2),company,JSON.stringify(tiers)]);
   assert.equal(all.find(x=>x.captain_id===id(2)).updated_by_admin,true);
   await as('cap1');assert.equal((await one('select captain_shipping_fees()'))[0].updated_by_admin,true,'the officer sees that the console changed it');
   await assert.rejects(one('select admin_shipping_fees()'),/غير مسموح/);
   await assert.rejects(one('select admin_save_shipping_fees($1,$2,null,$3::jsonb)',[id(2),company,'[]']),/غير مسموح/);
  });

  await t.test('the marketer home card follows a shipping order from its creation, by its stage',async()=>{
   const o=await place(id(64),[{product_id:id(4),qty:1,profit:0}],shipArea);
   await as('Mira');
   let live=await one('select marketer_live_orders()');
   assert.equal(live.orders.find(r=>r.id===o).shipping_stage,'awaiting_confirmation','a new shipping order carries its stage');
   await as('cap1');await one('select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);
   await as('Mira');live=await one('select marketer_live_orders()');
   assert.equal(live.orders.find(r=>r.id===o).shipping_stage,'awaiting_handoff','the stage follows the officer');
   const delivery=(await raw("select id from orders where fulfillment_type='delivery' and membership_id=$1 and status not in ('delivered','cancelled','returned') limit 1",[member]))[0];
   if(delivery){await as('Mira');assert.equal((await one('select marketer_live_orders()')).orders.find(r=>r.id===delivery.id)?.shipping_stage??null,null,'a delivery order has no stage');}
  });

  await t.test('stages move by themselves: on the road after 24 hours, arrived after the area\'s pickup days; a return stays manual',async()=>{
   const stage=async o=>(await order(o)).shipping_stage;
   const tick=async()=>Number((await raw('select naturecare_private.shipping_auto_tick() n'))[0].n);
   const back=(o,hours)=>raw("update orders set shipping_handed_at=now()-make_interval(hours=>$2) where id=$1",[o,hours]);
   const a=await place(id(65),[{product_id:id(4),qty:1,profit:0}],shipArea);
   await handoff(a,'ZJ-6501');
   await back(a,23);await tick();
   assert.equal(await stage(a),'handed_to_carrier','not before 24 hours');
   await back(a,25);assert.ok(await tick()>=1);
   assert.equal(await stage(a),'in_transit','on the road 24 hours after the hand-over');
   assert.ok((await raw("select note from order_events where order_id=$1 order by created_at desc limit 1",[a]))[0].note.includes('تلقائياً'));
   // The officer's own days for this area decide the arrival.
   await as('cap1');await one('select captain_shipping_settings($1::jsonb)',[JSON.stringify({areas:[{area_id:shipArea,pickup_days:3,return_days:9}]})]);
   await back(a,2*24);await tick();
   assert.equal(await stage(a),'in_transit','not before the area\'s pickup days');
   await back(a,3*24+1);await tick();
   assert.equal(await stage(a),'arrived','arrived after the area\'s pickup days');
   // A handed parcel already past both moves straight to arrived; a failed attempt and a return are never moved.
   const b=await place(id(66),[{product_id:id(4),qty:1,profit:0}],shipArea);await handoff(b,'ZJ-6502');
   await back(b,5*24);await tick();
   assert.equal(await stage(b),'arrived');
   const c=await place(id(67),[{product_id:id(4),qty:1,profit:0}],shipArea);await handoff(c,'ZJ-6503');
   await as('cap1');await one('select shipping_start_return($1,null)',[c]);
   await back(c,20*24);await tick();
   assert.equal(await stage(c),'return_started','a return stays manual');
   assert.equal(await tick(),0,'nothing left to move');
  });

  await t.test('the officer sees each shipping area with its province, company, the customer\'s fee and his wage',async()=>{
   await as('cap1');
   const areas=(await one('select captain_shipping_settings(null)')).areas;
   const q=areas.find(a=>a.area_id===shipArea);
   assert.deepEqual([q.name,q.province,q.company_id,q.company,Number(q.delivery_fee),Number(q.officer_fee)],['Qudsaya','Damascus',company,'Zajil',15,3]);
  });

  await t.test('checkout in a shipping area: shipping with its company, no door or Sham Cash, and no street address needed',async()=>{
   await as('admin');await one('select admin_save_checkout_settings(true,1500,true)');
   await as('Mira');
   const opts=await one('select commerce_checkout_options($1)',[shipArea]);
   assert.deepEqual([opts.fulfillment,opts.shipping_company,opts.door_enabled,opts.prepaid_ready],['shipping','Zajil',false,false]);
   assert.deepEqual(opts.methods,['cash','shamcash_prepaid'],'shipping offers cash to the company or Sham Cash prepaid, never Sham Cash on delivery');
   assert.equal((await one('select commerce_checkout_options($1)',[area])).door_enabled,true,'a delivery area keeps the door choice');
   const list=JSON.stringify([{product_id:id(1),qty:1,profit:10}]);
   const quote=options=>one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,shipArea,list,JSON.stringify(options)]);
   await assert.rejects(quote({delivery_mode:'door',door_address:{street:'Main street',building:'1',floor:'2'}}),/الشحن/);
   await assert.rejects(quote({payment_method:'shamcash_cod'}),/الشحن/);
   const q=await quote({});
   assert.deepEqual([q.fulfillment,q.shipping_company,Number(q.delivery_fee)],['shipping','Zajil',15]);
   const person={name:'Adel',phone:'0933111111',address:'',note:'call before'};
   const o=await one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[id(990),q.revision,province,shipArea,JSON.stringify(person),list,'{}']);
   const row=await order(o);
   assert.deepEqual([row.fulfillment_type,row.delivery_mode,row.payment_method,row.customer_address],['shipping','street','cash','']);
   await as('Mira');
   const home=await one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,area,list,'{}']);
   assert.equal(home.fulfillment,undefined,'a delivery quote is unchanged');
   await assert.rejects(one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[id(991),home.revision,province,area,JSON.stringify(person),list,'{}']),/عنوانه/,'a delivery order still needs its address');
  });

  await t.test('shipping payments: cash to the company with the collection fee on products and shipping, Sham Cash prepaid to the administration\'s code, methods set by the administration',async()=>{
   const list=JSON.stringify([{product_id:id(1),qty:1,profit:10}]);
   const quote=(a,options)=>as('Mira').then(()=>one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,a,list,JSON.stringify(options)]));
   const person={name:'Adel',phone:'0933111111',address:'',note:''};
   const submit=(key,a,q,options)=>as('Mira').then(()=>one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key,q.revision,province,a,JSON.stringify(person),list,JSON.stringify(options)]));
   const methods=(d,sh,code=null,name=null)=>one('select admin_save_payment_settings($1,$2,$3,$4)',[d,sh,code,name]);
   // The administration chooses the methods of each kind of order and the Sham Cash code that shipping orders are paid to.
   await as('admin');
   await assert.rejects(methods([],['cash']),/طريقة دفع واحدة/);
   await assert.rejects(methods(['cash'],[]),/طريقة دفع واحدة/);
   await assert.rejects(methods(['cash'],['shamcash_cod']),/الشحن/);
   await assert.rejects(methods(['cash'],['cash'],'??'),/رمز شام كاش/);
   await assert.rejects(methods(['cash'],['shamcash_prepaid']),/أضف رمز شام كاش/,'prepaid as the only shipping method needs the code, or no shipping order could be sent');
   const saved=await methods(['shamcash_prepaid','cash','shamcash_cod'],['shamcash_prepaid','cash'],' SC-SHIP-9001 ',' NatureCare ');
   assert.deepEqual([saved.delivery_methods,saved.shipping_methods,saved.shipping_code,saved.shipping_account_name],
    [['cash','shamcash_cod','shamcash_prepaid'],['cash','shamcash_prepaid'],'SC-SHIP-9001','NatureCare']);
   await as('Mira');await assert.rejects(methods(['cash'],['cash']),/الإدارة/);
   let opts=await one('select commerce_checkout_options($1)',[shipArea]);
   assert.deepEqual([opts.methods,opts.prepaid_ready,opts.door_enabled],[['cash','shamcash_prepaid'],true,false]);
   assert.equal(JSON.stringify(opts).includes('SC-SHIP'),false,'the code is never in the checkout options');

   // Cash to the company: the company's collection fee, taken from its bands on the products and the shipping fee together.
   const items=Number((await quote(shipArea,{payment_method:'cash'})).items_total),cut=Math.floor(items)+1;
   await as('admin');await one('select admin_save_shipping_fees($1,$2,null,$3::jsonb)',[id(2),company,JSON.stringify([{from:0,to:cut,fee:500},{from:cut+1,to:null,fee:900}])]);
   const cash=await quote(shipArea,{payment_method:'cash'});
   assert.deepEqual([Number(cash.items_total),Number(cash.delivery_fee),Number(cash.collection_fee),Number(cash.total)],[items,15,900,items+15+900],
    'the products alone fall in the first band; products and shipping together fall in the second');
   await assert.rejects(quote(shipArea,{payment_method:'shamcash_cod'}),/الشحن لا يُدفع بشام كاش عند الاستلام/);
   const c=await submit(id(992),shipArea,cash,{payment_method:'cash'});
   let row=await order(c);
   assert.deepEqual([Number(row.collection_fee),Number(row.total)],[900,items+15+900]);
   await as('Mira');
   const mine=(await one('select marketer_order_history(null,null)')).find(x=>x.id===c);
   assert.deepEqual([Number(mine.payment.collection_fee),mine.payment.method_label],[900,'نقداً لشركة الشحن عند الاستلام']);
   // The officer confirms the full amount and hands it over; the company collects all of it and keeps its fee.
   await handoff(c,'ZJ-7001');await as('cap1');await one('select shipping_deliver($1,null)',[c]);
   row=await order(c);
   assert.deepEqual([Number(row.shipping_confirmed_total),Number(row.cod_amount),row.cod_state],[items+15+900,items+15+900,'due_from_carrier']);
   assert.equal(Number((await raw('select naturecare_private.shipping_expected_fee($1) f',[c]))[0].f),900,'the company keeps the fee the customer paid');
   await as('admin');
   const listed=(await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({company})])).rows.find(r=>r.id===c);
   assert.deepEqual([Number(listed.collection_fee),Number(listed.total),listed.payment_method],[900,items+15+900,'cash'],'the console sees every amount');

   // The officer may switch a shipping order between cash and prepaid before the hand-off; the fee follows the method.
   const d=await submit(id(996),shipArea,cash,{payment_method:'cash'});
   await as('cap1');
   await assert.rejects(one('select captain_change_payment_method($1,$2,null,null)',[d,'shamcash_cod']),/الشحن لا يُدفع بشام كاش عند الاستلام/);
   await one('select captain_change_payment_method($1,$2,null,null)',[d,'shamcash_prepaid']);
   row=await order(d);
   assert.deepEqual([Number(row.collection_fee),Number(row.total),row.payment_status],[0,items+15,'awaiting']);
   await assert.rejects(one('select captain_change_payment_method($1,$2,null,null)',[c,'shamcash_prepaid']),/الشحن|مغلق/,'not after the hand-off');

   // Sham Cash prepaid: the administration's code, no collection fee, and the administration confirms before the hand-off.
   const pre=await quote(shipArea,{payment_method:'shamcash_prepaid'});
   assert.deepEqual([Number(pre.collection_fee),Number(pre.total),pre.payment_status],[0,items+15,'awaiting']);
   const p=await submit(id(993),shipArea,pre,{payment_method:'shamcash_prepaid'});
   await as('Mira');
   const code=await one('select commerce_order_payment_code($1)',[p]);
   assert.deepEqual([code.code,code.account_name,code.available,Number(code.total)],['SC-SHIP-9001','NatureCare',true,items+15]);
   await confirmOrder(p);const r=await receipt(p);await as('cap1');
   await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[p,'ZJ-7002',r]),/الدفع المسبق/);
   await assert.rejects(one('select captain_confirm_payment($1,$2)',[p,id(994)]),/الإدارة/,'the officer does not confirm a payment to the administration\'s code');
   await as('admin');assert.equal((await one('select captain_confirm_payment($1,$2)',[p,id(995)])).status,'paid');
   await as('cap1');await one('select shipping_handoff($1,$2,$3,null)',[p,'ZJ-7002',r]);await one('select shipping_deliver($1,null)',[p]);
   row=await order(p);
   assert.deepEqual([Number(row.cod_amount),row.cod_state],[0,'settled'],'nothing to collect: the money already reached the administration');
   assert.ok((await ledger(p)).length>0,'the marketer\'s profit is credited at delivery');

   // The administration can keep a single method: prepaid only for shipping, cash only for delivery.
   await as('admin');await methods(['cash'],['shamcash_prepaid'],'SC-SHIP-9001');
   await as('Mira');
   assert.deepEqual((await one('select commerce_checkout_options($1)',[shipArea])).methods,['shamcash_prepaid']);
   opts=await one('select commerce_checkout_options($1)',[area]);
   assert.deepEqual([opts.methods,opts.shamcash_enabled],[['cash'],false]);
   await assert.rejects(quote(shipArea,{payment_method:'cash'}),/غير متاح/);
   await assert.rejects(quote(area,{payment_method:'shamcash_cod'}),/غير متاح/);
   // Without the code, prepaid shipping is not offered as ready and cannot be quoted.
   await as('admin');await methods(['cash'],['cash','shamcash_prepaid']);
   await as('Mira');
   assert.equal((await one('select commerce_checkout_options($1)',[shipArea])).prepaid_ready,false);
   await assert.rejects(quote(shipArea,{payment_method:'shamcash_prepaid'}),/غير متاح/);
   // The door settings keep the methods when they leave Sham Cash unset.
   await as('admin');await one('select admin_save_checkout_settings(true,1500,null)');
   assert.deepEqual((await raw('select delivery_payment_methods m from commerce_settings'))[0].m,['cash']);
  });

  await t.test('a later change of a shipping order\'s method: the officer sees the fee first, the new total is confirmed again, the marketer and the administration are told the amount',async()=>{
   const list=JSON.stringify([{product_id:id(1),qty:1,profit:10}]),person={name:'Adel',phone:'0933111111',address:'',note:''};
   const money=n=>Number(n).toLocaleString('en-US');
   const lastNotice=async o=>(await raw('select body from naturecare_private.marketer_notices where order_id=$1 order by created_at desc, id desc limit 1',[o]))[0]?.body;
   const lastAlert=async o=>(await raw("select body from notifications where order_id=$1 and kind='payment_method' order by created_at desc, id desc limit 1",[o]))[0]?.body;
   await as('admin');await one('select admin_save_payment_settings($1,$2,$3,$4)',[['cash'],['cash','shamcash_prepaid'],'SC-SHIP-9001',null]);
   await as('Mira');
   const pre=await one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,shipArea,list,JSON.stringify({payment_method:'shamcash_prepaid'})]);
   const base=Number(pre.items_total)+Number(pre.delivery_fee);
   assert.deepEqual([Number(pre.collection_fee),Number(pre.total)],[0,base],'prepaid shipping carries no collection fee');
   const o=await one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[id(1001),pre.revision,province,shipArea,JSON.stringify(person),list,JSON.stringify({payment_method:'shamcash_prepaid'})]);
   await confirmOrder(o);
   assert.equal(Number((await order(o)).shipping_confirmed_total),base,'the customer agreed to the prepaid total');

   // Before saving, the officer sees what the change does to the order's amounts.
   await as('cap1');
   const look=await one('select captain_payment_method_quote($1,$2)',[o,'cash']);
   assert.deepEqual([Number(look.collection_before),Number(look.collection_after),Number(look.total_before),Number(look.total_after),look.reconfirm,look.shipping],
    [0,900,base,base+900,true,true]);
   const same=await one('select captain_payment_method_quote($1,$2)',[o,'shamcash_prepaid']);
   assert.deepEqual([Number(same.collection_after),Number(same.total_after),same.reconfirm],[0,base,false]);
   await assert.rejects(one('select captain_payment_method_quote($1,$2)',[o,'shamcash_cod']),/الشحن لا يُدفع بشام كاش عند الاستلام/);
   await assert.rejects(one('select captain_payment_method_quote($1,$2)',[o,'bitcoin']),/غير معروفة/);
   await as('cap2');await assert.rejects(one('select captain_payment_method_quote($1,$2)',[o,'cash']),/ليس معك/);

   // Saving adds the fee to the total, reopens the customer's confirmation of the new total and names the amount to everyone.
   await as('cap1');await one('select captain_change_payment_method($1,$2,$3,null)',[o,'cash','لم يتمكن الزبون من التحويل']);
   let row=await order(o);
   assert.deepEqual([row.payment_method,row.payment_status,Number(row.collection_fee),Number(row.total),row.shipping_stage,row.shipping_confirmed_total],
    ['cash','due',900,base+900,'awaiting_confirmation',null]);
   let told=await lastNotice(o);
   assert.match(told,/شام كاش مسبقاً ← نقداً لشركة الشحن/);
   assert.ok(told.includes('أُضيفت رسوم تحصيل بقيمة 900 ل.س'),told);
   assert.ok(told.includes('الإجمالي الآن '+money(base+900)+' ل.س'),told);
   assert.ok((await lastAlert(o)).includes('أُضيفت رسوم تحصيل بقيمة 900 ل.س'),'the administration is told the amount too');
   const event=(await raw('select note from order_events where order_id=$1 order by created_at desc, id desc limit 1',[o]))[0].note;
   assert.ok(event.includes('أكّد الإجمالي الجديد مع الزبون'),event);
   await as('cap1');await assert.rejects(one('select shipping_handoff($1,$2,$3,null)',[o,'ZJ-7101',await receipt(o)]),/تأكيد|أكّد/,'the old agreement no longer holds');
   await confirmOrder(o);
   assert.equal(Number((await order(o)).shipping_confirmed_total),base+900,'the customer agreed to the new total');

   // Back to prepaid: the fee is removed, and everyone is told so.
   await as('cap1');await one('select captain_change_payment_method($1,$2,null,null)',[o,'shamcash_prepaid']);
   row=await order(o);
   assert.deepEqual([Number(row.collection_fee),Number(row.total),row.payment_status,row.shipping_stage],[0,base,'awaiting','awaiting_confirmation']);
   told=await lastNotice(o);
   assert.ok(told.includes('أُلغيت رسوم التحصيل (900 ل.س)'),told);
   assert.ok(told.includes('الإجمالي الآن '+money(base)+' ل.س'),told);

   // A change that leaves the total as it was (the company has no bands, so no fee) keeps the customer's agreement.
   await as('admin');await one('select admin_save_shipping_fees($1,$2,null,$3::jsonb)',[id(2),company,'[]']);
   await as('Mira');
   const flat=await one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,shipArea,list,JSON.stringify({payment_method:'shamcash_prepaid'})]);
   const o2=await one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[id(1002),flat.revision,province,shipArea,JSON.stringify(person),list,JSON.stringify({payment_method:'shamcash_prepaid'})]);
   await confirmOrder(o2);
   await as('cap1');assert.equal((await one('select captain_payment_method_quote($1,$2)',[o2,'cash'])).reconfirm,false);
   await one('select captain_change_payment_method($1,$2,null,null)',[o2,'cash']);
   row=await order(o2);
   assert.deepEqual([row.shipping_stage,Number(row.shipping_confirmed_total),Number(row.total)],['awaiting_handoff',base,base],'no bands: no fee, the same total');
   assert.equal((await lastNotice(o2)).includes('رسوم'),false);
  });
 }finally{await db.close();}
});
