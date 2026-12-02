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
  let o1,o2,o3;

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
   assert.deepEqual([o.fulfillment_type,o.shipping_company_id,o.shipping_stage,o.status,o.captain_id],['shipping',company,'awaiting_handoff','assigned',id(2)]);
   await db.exec(`reset role;update delivery_areas set fulfillment_mode='delivery',shipping_company_id=null where id='${shipArea}'`);
   assert.equal((await order(o1)).fulfillment_type,'shipping','changing the area later does not change a placed order');
   await db.exec(`update delivery_areas set fulfillment_mode='shipping',shipping_company_id='${company}' where id='${shipArea}'`);
  });

  await t.test('the old paths cannot move a shipping order; only the shipping functions can',async()=>{
   await as('cap1');
   await assert.rejects(one('select deliver_order($1,null)',[o1]),/غير جاهز للتسليم/);
   await assert.rejects(status('cap1',o1,'in_delivery'),/طلب شحن/);
   await assert.rejects(one('select shipping_handoff($1,$2)',[o1,'ab']),/رقم البوليصة/);
   await as('cap2');await assert.rejects(one('select shipping_handoff($1,$2)',[o1,'ZJ-1001']),/غير مسموح/);
   await as('cap1');await one('select shipping_handoff($1,$2,$3)',[o1,'ZJ-1001','سلمت في الفرع']);
   const o=await order(o1);
   assert.deepEqual([o.status,o.shipping_stage,o.waybill_no],['in_delivery','handed_to_carrier','ZJ-1001']);
   assert.deepEqual(await held(o1),[['Rose',2,id(3)]],'the stock is reserved from the officer warehouse');
   await assert.rejects(one('select shipping_handoff($1,$2)',[o1,'ZJ-1002']),/حالته الحالية/);
  });

  await t.test('waybill numbers are unique per company',async()=>{
   o2=await place(id(42),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await as('cap1');await assert.rejects(one('select shipping_handoff($1,$2)',[o2,'zj-1001']),/مستخدم لطلب آخر/);
   await one('select shipping_handoff($1,$2)',[o2,'ZJ-1002']);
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
  });

  await t.test('a restored shipping order starts its stages again',async()=>{
   await as('admin');await one('select restore_order($1,null)',[o2]);
   const o=await order(o2);
   assert.deepEqual([o.shipping_stage,o.waybill_no,o.return_loss_bearer],['awaiting_handoff',null,null]);
   await as('cap1');await one('select shipping_handoff($1,$2)',[o2,'ZJ-2002']);
  });

  await t.test('a captain cancel before the hand-off works and a delivery order is not a shipping order',async()=>{
   o3=await place(id(43),[{product_id:id(1),qty:1,profit:10}],shipArea);
   await as('cap1');await one('select cancel_order($1,null)',[o3]);
   assert.equal((await order(o3)).status,'cancelled');
   await assert.rejects(one('select shipping_handoff($1,$2)',[(await raw("select id from orders where fulfillment_type='delivery' limit 1"))[0].id,'ZZ-9999']),/ليس طلب شحن/);
  });
 }finally{await db.close();}
});
