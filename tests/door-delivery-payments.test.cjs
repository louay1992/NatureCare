// Door delivery and Sham Cash payments (owner batch, 2 December 2026), on the real migration chain: quote/submit v2 with
// the door fee, revision mismatch, idempotency, the prepaid code and who may read it, payment confirmation, method change
// audit and notices, the delivery guard, unchanged custody and the statistics breakdown, and older submits.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('door delivery and Sham Cash payments',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'dp-admin@test',sup:'dp-sup@test',cap1:'dp-cap1@test',cap2:'dp-cap2@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Adel',phone:'0933111111',address:'Mazza street 1',note:''};
 const door={street:'Mazza, Villat street',building:'12',floor:'3',apartment:'5',landmark:'near the bakery'};
 let province,area,area2,member;
 const items=[{product_id:id(1),qty:2,profit:10}];
 const quote=async(options,where=area,list=items)=>{await as('Mira');return one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,where,JSON.stringify(list),JSON.stringify(options)]);};
 const submit=async(key,options,{where=area,revision,list=items,person=customer}={})=>{
  const q=revision?{revision}:await quote(options,where,list);
  await as('Mira');
  return one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key,q.revision,province,where,JSON.stringify(person),JSON.stringify(list),JSON.stringify(options)]);
 };
 const order=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const balance=async cap=>(await raw('select * from captain_balances where captain_id=$1',[cap]))[0];
 const deliver=async(o,role='cap1')=>{await as(role);await one('select set_order_status($1,$2,null)',[o,'in_delivery']);await as(role);await one('select deliver_order($1,null)',[o]);};
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Rami','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100),('${id(5)}','${id(1)}',100);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  area2=await save('area',null,{name:'Dummar',province_id:province,delivery_fee:9});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  await one('select save_captain_areas($1,$2,$3)',[id(6),[area2],[]]);
  const team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  for(const [n,name,phone,uid] of [[20,'Mira','0900000201',120],[21,'Huda','0900000202',121]]){
   await as('admin');
   const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(n),'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
   await db.exec('reset role');
   await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(uid),prepared.email,{nc_staff_request:id(n),sales_role:'marketer'}]);
   await seedSession(db,id(uid));managed[name]={email:prepared.email,uid:id(uid)};
   const m=await one('select id from marketer_memberships where auth_user_id=$1',[id(uid)]);
   await as('sup');await one('select commerce_decide_member($1,true)',[m]);
   if(name==='Mira')member=m;
  }

  await t.test('options are off by default and only the administration changes them',async()=>{
   await as('Mira');
   assert.deepEqual(await one('select commerce_checkout_options($1)',[area]),{door_enabled:false,door_fee:0,methods:['cash'],shamcash_enabled:false,prepaid_ready:false});
   await assert.rejects(quote({delivery_mode:'door',door_address:door}),/لباب المنزل غير متاح/);
   await assert.rejects(quote({payment_method:'shamcash_cod'}),/شام كاش غير متاح/);
   await assert.rejects(one('select admin_save_checkout_settings(true,1500,true)'),/الإدارة/);
   await as('cap1');await assert.rejects(one('select admin_save_checkout_settings(true,1500,true)'),/الإدارة/);
   await as('admin');
   await assert.rejects(one('select admin_save_checkout_settings(true,0,true)'),/حدّد أجرة/);
   const saved=await one('select admin_save_checkout_settings(true,1500,true)');
   assert.deepEqual(saved,{door_enabled:true,door_fee:1500,methods:['cash','shamcash_cod','shamcash_prepaid'],shamcash_enabled:true,prepaid_ready:null});
  });

  await t.test('Sham Cash codes: the console sets them, the captain reads his own, nobody else lists them',async()=>{
   await as('Mira');
   assert.equal((await one('select commerce_checkout_options($1)',[area])).prepaid_ready,false,'no code yet: prepaid is not offered');
   await assert.rejects(quote({payment_method:'shamcash_prepaid'}),/غير متاح لهذه المنطقة/);
   await as('cap1');await assert.rejects(one('select admin_save_captain_payment_account($1,$2,$3)',[id(2),'SC-9988-77','Sami K']),/الإدارة/);
   await as('admin');
   await assert.rejects(one('select admin_save_captain_payment_account($1,$2,$3)',[id(2),'ش','x']),/غير صالح/);
   await one('select admin_save_captain_payment_account($1,$2,$3)',[id(2),'SC-9988-77','Sami K']);
   assert.equal((await one('select admin_captain_payment_accounts()')).length,1);
   await as('cap1');assert.equal((await one('select captain_payment_account()')).code,'SC-9988-77');
   await assert.rejects(one('select admin_captain_payment_accounts()'),/الإدارة/);
   await as('cap2');assert.equal(await one('select captain_payment_account()'),null,'another captain sees only his own (none)');
   await as('Mira');
   await assert.rejects(one('select captain_payment_account()'),/غير مسموح/);
   await assert.rejects(db.query('select * from naturecare_private.captain_payment_accounts'),/permission denied/);
   assert.equal((await one('select commerce_checkout_options($1)',[area])).prepaid_ready,true);
   assert.equal((await one('select commerce_checkout_options($1)',[area2])).prepaid_ready,false);
  });

  await t.test('quote v2: the door fee is in the delivery fee, the total and the revision',async()=>{
   const street=await quote({});
   const doorQ=await quote({delivery_mode:'door',door_address:door,payment_method:'shamcash_cod'});
   assert.deepEqual([street.delivery_fee,street.area_fee,street.door_fee,street.total,street.delivery_mode,street.payment_method],[7,7,0,247,'street','cash']);
   assert.deepEqual([doorQ.delivery_fee,doorQ.area_fee,doorQ.door_fee,doorQ.total,doorQ.delivery_mode,doorQ.payment_method,doorQ.payment_status],[1507,7,1500,1747,'door','shamcash_cod','due']);
   assert.notEqual(street.revision,doorQ.revision);
   assert.equal(doorQ.items[0].cost,undefined,'internal prices stay hidden');
   await assert.rejects(quote({delivery_mode:'door'}),/أكملي عنوان باب المنزل/);
   await assert.rejects(quote({delivery_mode:'door',door_address:{street:'x',building:'1',floor:'2'}}),/أكملي عنوان/);
   await assert.rejects(quote({payment_method:'paypal'}),/غير معروفة/);
  });

  let prepaid;
  await t.test('submit v2: door order with prepaid Sham Cash; revision mismatch; idempotent resend',async()=>{
   const options={delivery_mode:'door',door_address:door,payment_method:'shamcash_prepaid'};
   const q=await quote(options);
   assert.equal(q.payment_status,'awaiting');
   await as('admin');await one('select admin_save_checkout_settings(true,2000,true)');
   await assert.rejects(submit(id(30),options,{revision:q.revision}),/تغيّر السعر أو أجرة التوصيل/,'a fee change after the quote is refused');
   await as('admin');await one('select admin_save_checkout_settings(true,1500,true)');
   prepaid=await submit(id(31),options);
   assert.equal(await submit(id(31),options),prepaid,'the same request id returns the same order');
   assert.equal(await submit(id(31),options,{person:{...customer,phone:'+٩٦٣ ٩٣٣-١١١-١١١'}}),prepaid,'canonical phone identity keeps an equivalent retry idempotent');
   await assert.rejects(submit(id(31),{...options,payment_method:'cash'}),/لبيانات مختلفة/);
   const x=await order(prepaid);
   assert.deepEqual([x.status,x.captain_id,Number(x.delivery_fee),Number(x.door_fee),Number(x.items_total),Number(x.total),x.delivery_mode,x.payment_method,x.payment_status],
    ['assigned',id(2),1507,1500,240,1747,'door','shamcash_prepaid','awaiting']);
   assert.deepEqual(x.door_address,door);
   const ev=(await raw('select note from order_events where order_id=$1',[prepaid])).find(e=>/اعتماد تلقائي/.test(e.note||''));
   assert.match(ev.note,/توصيل لباب المنزل \(\+1500/);assert.match(ev.note,/شام كاش مسبقاً/);
   await as('Mira');
   const history=await one('select marketer_order_history()');
   const row=history.find(o=>o.id===prepaid);
   assert.deepEqual([row.payment.method,row.payment.status,row.payment.delivery_mode,Number(row.payment.door_fee),Number(row.payment.area_fee)],['shamcash_prepaid','awaiting','door',1500,7]);
  });

  await t.test('the prepaid code: only the order\'s marketer, only while it waits; nothing else is editable',async()=>{
   await as('Mira');
   const code=await one('select commerce_order_payment_code($1)',[prepaid]);
   assert.deepEqual([code.code,code.account_name,code.available,code.status,Number(code.total)],['SC-9988-77','Sami K',true,'awaiting',1747]);
   await as('Huda');await assert.rejects(one('select commerce_order_payment_code($1)',[prepaid]),/غير موجود/);
   await as('cap2');await assert.rejects(one('select commerce_order_payment_code($1)',[prepaid]),/عضوية/);
   await db.exec('reset role');
   await assert.rejects(db.query("update orders set payment_status='paid' where id=$1",[prepaid]),/مسار الدفع المعتمد/);
   await assert.rejects(db.query("update orders set door_fee=0 where id=$1",[prepaid]),/مسار الدفع المعتمد/);
  });

  await t.test('delivery waits for the confirmation; the captain confirms once; nothing is collected at the door',async()=>{
   await as('cap1');await one('select set_order_status($1,$2,null)',[prepaid,'in_delivery']);
   await as('cap1');await assert.rejects(one('select deliver_order($1,null)',[prepaid]),/لم يُؤكَّد الدفع المسبق/);
   await as('cap2');await assert.rejects(one('select captain_confirm_payment($1,$2)',[prepaid,id(60)]),/ليس معك/);
   await as('cap1');
   const r=await one('select captain_confirm_payment($1,$2)',[prepaid,id(61)]);
   assert.deepEqual([r.method,r.status,r.order_no!=null],['shamcash_prepaid','paid',true]);
   assert.deepEqual(await one('select captain_confirm_payment($1,$2)',[prepaid,id(61)]),r,'a resend returns the first answer');
   const events=await raw("select count(*)::int n from order_events where order_id=$1 and note like 'تأكيد الدفع المسبق%'",[prepaid]);
   assert.equal(events[0].n,1);
   const notices=await raw("select body from naturecare_private.marketer_notices where order_id=$1 order by created_at",[prepaid]);
   assert.ok(notices.some(n=>/تم الدفع بشام كاش/.test(n.body)));
   await as('Mira');
   assert.equal((await one('select commerce_my_order_events($1)',[prepaid])).at(-1).kind,'payment');
   const code=await one('select commerce_order_payment_code($1)',[prepaid]);
   assert.deepEqual([code.code,code.status,code.available],[null,'paid',false],'the code is hidden once paid');
   await as('cap1');await assert.rejects(one('select captain_change_payment_method($1,$2,$3)',[prepaid,'cash',null]),/مدفوع مسبقاً/);
   await one('select deliver_order($1,null)',[prepaid]);
   const x=await order(prepaid);
   assert.deepEqual([x.status,x.payment_status,Number(x.owed_amount)],['delivered','paid',240],'the company is still owed the products');
  });

  let cash,cod,changed;
  await t.test('a captain changes the method: audit, admin and marketer notices, statuses follow',async()=>{
   cod=await submit(id(32),{payment_method:'shamcash_cod'});
   cash=await submit(id(33),{});
   changed=await submit(id(34),{delivery_mode:'door',door_address:door});
   await as('cap1');
   await assert.rejects(one('select captain_change_payment_method($1,$2,$3)',[changed,'bitcoin',null]),/غير معروفة/);
   const r=await one('select captain_change_payment_method($1,$2,$3,$4)',[changed,'shamcash_prepaid','الزبون يفضّل التحويل',id(62)]);
   assert.deepEqual([r.method,r.status,r.changed],['shamcash_prepaid','awaiting',true]);
   assert.deepEqual(await one('select captain_change_payment_method($1,$2,$3,$4)',[changed,'shamcash_prepaid','الزبون يفضّل التحويل',id(62)]),r);
   const back=await one('select captain_change_payment_method($1,$2,$3)',[changed,'cash',null]);
   assert.deepEqual([back.method,back.status],['cash','due']);
   const same=await one('select captain_change_payment_method($1,$2,$3)',[changed,'cash',null]);
   assert.equal(same.changed,false);
   const events=await raw("select note from order_events where order_id=$1 and note like 'غيّر %' order by created_at,id",[changed]);
   assert.equal(events.length,2);
   assert.match(events[0].note,/الكابتن Sami طريقة الدفع: نقداً عند الاستلام ← شام كاش مسبقاً — الزبون يفضّل التحويل/);
   const admin=await raw("select title,body,level from notifications where audience='admin' and kind='payment_method' and order_id=$1",[changed]);
   assert.equal(admin.length,2);assert.match(admin[0].title,/تغيّرت طريقة دفع الطلب/);
   const notices=await raw("select body from naturecare_private.marketer_notices where order_id=$1 and body like 'تغيّرت طريقة الدفع%'",[changed]);
   assert.equal(notices.length,2);
   await as('Mira');
   const timeline=await one('select commerce_my_order_events($1)',[changed]);
   assert.deepEqual(timeline.filter(e=>e.kind==='payment_method').map(e=>e.note),['نقداً عند الاستلام ← شام كاش مسبقاً — الزبون يفضّل التحويل','شام كاش مسبقاً ← نقداً عند الاستلام']);
   await as('cap2');await assert.rejects(one('select captain_change_payment_method($1,$2,$3)',[cash,'shamcash_cod',null]),/ليس معك/);
  });

  await t.test('custody, balances and statistics stay correct for each method',async()=>{
   for(const o of [cash,cod,changed])await deliver(o);
   const rows=await raw("select o.payment_method,o.payment_status,o.items_total::numeric it,o.delivery_fee::numeric fee,o.door_fee::numeric door,o.owed_amount::numeric owed from orders o where o.captain_id=$1 and o.status='delivered' order by o.order_no",[id(2)]);
   assert.equal(rows.length,4);
   for(const r of rows){assert.equal(r.payment_status,'paid');assert.equal(Number(r.owed),Number(r.it),'owed to the company = products, for every method');}
   const custody=await raw("select coalesce(sum(amount),0)::numeric n,count(*)::int c from naturecare_private.custody_entries where captain_id=$1 and kind='collection'",[id(2)]);
   assert.deepEqual([Number(custody[0].n),custody[0].c],[960,4],'one collection of 240 per delivered order, whatever the method');
   const b=await balance(id(2));
   assert.equal(Number(b.balance),960);assert.equal(Number(b.delivered_total),960);
   assert.equal(Number(b.fees_total),7+1500+7+7+7+1500,'wages include the door fee on both door orders');
   await as('cap1');
   const mine=await one('select captain_payment_breakdown(null,null)');
   const by=Object.fromEntries(mine.methods.map(m=>[m.method,m]));
   assert.deepEqual([by.cash.orders,by.shamcash_cod.orders,by.shamcash_prepaid.orders],[2,1,1]);
   assert.deepEqual([Number(by.cash.company),Number(by.cash.wages),Number(by.cash.door_fees),Number(by.cash.received)],[480,1514,1500,1994]);
   assert.deepEqual([Number(by.shamcash_prepaid.company),Number(by.shamcash_prepaid.wages),Number(by.shamcash_prepaid.received)],[240,1507,1747]);
   assert.deepEqual([Number(mine.totals.company),Number(mine.totals.wages),mine.totals.door_orders,Number(mine.totals.cash),Number(mine.totals.shamcash)],[960,3028,2,1994,1994]);
   assert.equal(Number(mine.totals.company)+Number(mine.totals.wages),Number(mine.totals.received),'company + wages = what customers paid');
   await assert.rejects(one('select admin_payment_breakdown(null,null)'),/الإدارة/);
   await as('admin');
   const all=await one('select admin_payment_breakdown(null,null)');
   assert.equal(Number(all.totals.company),960);assert.equal(all.captains.length,1);assert.equal(all.captains[0].name,'Sami');
   const dir=await one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({payment_method:'shamcash_prepaid'})]);
   assert.equal(dir.total,1);assert.equal(dir.rows[0].payment.method,'shamcash_prepaid');
   assert.equal((await one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({delivery_mode:'door'})])).total,2);
   await assert.rejects(one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({payment_status:'maybe'})]),/فلتر غير صالح/);
  });

  await t.test('older apps: commerce_submit_order still creates a street, cash order',async()=>{
   await as('Mira');const list=JSON.stringify(items);
   const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
   const o=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(35),q.revision,province,area,JSON.stringify(customer),list]);
   const x=await order(o);
   assert.deepEqual([x.delivery_mode,Number(x.door_fee),x.payment_method,x.payment_status,Number(x.delivery_fee),Number(x.total)],['street',0,'cash','due',7,247]);
   await deliver(o);
   assert.equal((await order(o)).payment_status,'paid');
   await as('Mira');await assert.rejects(one('select commerce_order_payment_code($1)',[o]),/لا يُدفع مسبقاً/);
  });
 }finally{await db.close();}
});
