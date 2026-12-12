// Marketer edit and cancel of her own ordinary order before delivery starts (owner batch, 2 December 2026), on the
// real migration chain: strict status checks, idempotent request ids, saved prices, audit events, the captain's
// notice, cancelled_by 'marketer', and the offline queue's resend of commerce_submit_order creating one order only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('marketer edits and cancels an order before delivery',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'me-admin@test',sup:'me-sup@test',cap1:'me-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Adel',phone:'0933111111',address:'Mazza street 1',note:''};
 let province,area,noCaptainArea,team;
 const submit=async(key,items,where=area)=>{
  await as('Mira');const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,where,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,where,JSON.stringify(customer),list]);
 };
 const order=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const lines=async o=>(await raw('select p.name,i.qty::int qty,i.unit_price::numeric price from order_items i join products p on p.id=i.product_id where i.order_id=$1 order by p.name',[o])).map(r=>[r.name,r.qty,Number(r.price)]);
 const edit=(key,o,expected,items,c=customer)=>as('Mira').then(()=>one('select marketer_edit_order($1,$2,$3,$4::jsonb,$5::jsonb)',[key,o,expected,JSON.stringify(items),JSON.stringify(c)]));
 const cancel=(key,o,expected,reason)=>as('Mira').then(()=>one('select marketer_cancel_order($1,$2,$3,$4)',[key,o,expected,reason]));
 const moved=async(promise,pattern)=>{
  const error=await promise.then(()=>null,e=>e);
  assert.ok(error,'expected a refusal');assert.equal(error.code,'NC409');assert.match(error.message,pattern);
 };
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(4)}','Oil',50,20);
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',20),('${id(3)}','${id(4)}',20);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  noCaptainArea=await save('area',null,{name:'Kafr Souseh',province_id:province,delivery_fee:9});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
  for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update products set max_order_qty=8 where id='${id(4)}'`);
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.Mira={email:prepared.email,uid:id(120)};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  const prepared2=await (async()=>{await as('admin');return one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(21),'marketer','Huda','0900000202',province,team,null,[],null,null,null,null,null,null]);})();
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(121),prepared2.email,{nc_staff_request:id(21),sales_role:'marketer'}]);
  await seedSession(db,id(121));managed.Huda={email:prepared2.email,uid:id(121)};
  const member2=await one('select id from marketer_memberships where auth_user_id=$1',[id(121)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member2]);

  await t.test('offline queue resend: the same request id returns the same order, never a second one',async()=>{
   const first=await submit(id(30),[{product_id:id(1),qty:1,profit:5}]);
   const again=await submit(id(30),[{product_id:id(1),qty:1,profit:5}]);
   assert.equal(again,first);
   assert.equal((await raw('select count(*)::int n from orders where membership_id=$1',[member]))[0].n,1);
   await assert.rejects(submit(id(30),[{product_id:id(1),qty:2,profit:5}]),/لبيانات مختلفة/,'a reused id with other data is refused');
  });

  await t.test('edit an assigned order: quantities, removal, customer details, totals, audit and captain notice',async()=>{
   const o=await submit(id(31),[{product_id:id(1),qty:2,profit:10},{product_id:id(4),qty:1,profit:0}]);
   let x=await order(o);assert.equal(x.status,'assigned');
   assert.deepEqual(await lines(o),[['Oil',1,55],['Rose',2,120]]);
   const r=await edit(id(40),o,'assigned',[{product_id:id(1),qty:3}],{name:'Adel K',phone:'0933222222',address:'Mazza street 9',note:'call first'});
   assert.equal(r.changed,true);assert.equal(r.status,'assigned');
   assert.deepEqual(await lines(o),[['Rose',3,120]],'saved unit price is kept, removed line is gone');
   x=await order(o);
   assert.deepEqual([Number(x.items_total),Number(x.total),x.customer_name,x.customer_phone,x.customer_address,x.note],[360,367,'Adel K','0933222222','Mazza street 9','call first']);
   const events=await raw('select status,note from order_events where order_id=$1 order by created_at,id',[o]);
   const audit=events.at(-1);
   assert.equal(audit.status,'assigned');assert.match(audit.note,/^عدّلت المسوّقة الطلب: /);assert.match(audit.note,/Rose 2←3/);assert.match(audit.note,/− Oil ×1/);assert.match(audit.note,/العنوان: Mazza street 9/);
   const notice=(await raw(`select kind,level,title,body from notifications where captain_id='${id(2)}' and order_id=$1 and kind='order_revision'`,[o]));
   assert.equal(notice.length,1);assert.match(notice[0].body,/Rose 2←3/);
   await as('Mira');const timeline=await one('select commerce_my_order_events($1)',[o]);
   assert.equal(timeline.at(-1).kind,'edit');
   const again=await edit(id(40),o,'assigned',[{product_id:id(1),qty:3}],{name:'Adel K',phone:'0933222222',address:'Mazza street 9',note:'call first'});
   assert.deepEqual(await edit(id(40),o,'assigned',[{product_id:id(1),qty:3}],{name:'Adel K',phone:'+٩٦٣ ٩٣٣-٢٢٢-٢٢٢',address:'Mazza street 9',note:'call first'}),again,'the same edit with an equivalent phone is not a new edit');
   assert.deepEqual(again,r,'a resend returns the first result');
   assert.equal((await raw('select count(*)::int n from order_events where order_id=$1',[o]))[0].n,events.length,'and records nothing twice');
   const same=await edit(id(41),o,'assigned',[{product_id:id(1),qty:3}],{name:'Adel K',phone:'0933222222',address:'Mazza street 9',note:'call first'});
   assert.equal(same.changed,false);
   await assert.rejects(edit(id(41),o,'assigned',[{product_id:id(1),qty:2}]),/لبيانات مختلفة/,'an id belongs to one action and its data');
  });

  await t.test('edit refusals: new products, bad quantities, the maximum, empty lines and missing details',async()=>{
   const o=await submit(id(32),[{product_id:id(4),qty:2,profit:0}]);
   await assert.rejects(edit(id(42),o,'assigned',[{product_id:id(4),qty:2},{product_id:id(1),qty:1}]),/بطلب جديد/);
   await assert.rejects(edit(id(43),o,'assigned',[{product_id:id(4),qty:1.5}]),/عدداً صحيحاً/);
   await assert.rejects(edit(id(44),o,'assigned',[{product_id:id(4),qty:9}]),/الحد الأعلى/);
   await assert.rejects(edit(id(45),o,'assigned',[]),/ألغي الطلب/);
   await assert.rejects(edit(id(46),o,'assigned',[{product_id:id(4),qty:1}],{name:'',phone:'0933',address:'x'}),/أكملي/);
   assert.deepEqual(await lines(o),[['Oil',2,55]],'nothing changed');
  });

  await t.test('strict status: a stale screen or an order out for delivery is refused with NC409',async()=>{
   const o=await submit(id(33),[{product_id:id(1),qty:1,profit:0}]);
   await moved(edit(id(47),o,'new',[{product_id:id(1),qty:2}]),/أُسند للكابتن/);
   await as('cap1');await one('select set_order_status($1,$2,null)',[o,'in_delivery']);
   await moved(edit(id(48),o,'assigned',[{product_id:id(1),qty:2}]),/قيد التوصيل/);
   await moved(cancel(id(49),o,'assigned','الزبون غيّر رأيه'),/قيد التوصيل/);
   const x=await order(o);assert.equal(x.status,'in_delivery');
   assert.equal((await raw('select count(*)::int n from stock_reservations where order_id=$1',[o]))[0].n,1,'the reservation is untouched');
  });

  await t.test('another marketer, a personal order or a closed order cannot be edited',async()=>{
   const o=await submit(id(34),[{product_id:id(1),qty:1,profit:0}]);
   await as('Huda');
   await assert.rejects(one('select marketer_edit_order($1,$2,$3,$4::jsonb,$5::jsonb)',[id(50),o,'assigned',JSON.stringify([{product_id:id(1),qty:2}]),JSON.stringify(customer)]),/غير متاح/);
   await assert.rejects(one('select marketer_cancel_order($1,$2,$3,$4)',[id(51),o,'assigned','سبب كاف']),/غير متاح/);
   await as('cap1');await one('select cancel_order($1,$2)',[o,'الزبون ألغى']);
   await moved(edit(id(52),o,'assigned',[{product_id:id(1),qty:2}]),/ملغي/);
  });

  await t.test('cancel a waiting order with a reason: cancelled by the marketer, idempotent, timeline and no captain notice',async()=>{
   const o=await submit(id(35),[{product_id:id(1),qty:1,profit:0}],noCaptainArea);
   let x=await order(o);assert.equal(x.status,'new');assert.equal(x.captain_id,null);
   await assert.rejects(cancel(id(53),o,'new','لا'),/سبب الإلغاء/);
   const r=await cancel(id(54),o,'new','الزبون ألغى الطلب');
   assert.deepEqual([r.status,r.cancelled_by],['cancelled','marketer']);
   x=await order(o);assert.deepEqual([x.status,x.cancelled_by],['cancelled','marketer']);
   assert.deepEqual(await cancel(id(54),o,'new','الزبون ألغى الطلب'),r,'a resend after a lost answer returns the same result');
   const events=await raw('select status,note from order_events where order_id=$1 order by created_at,id',[o]);
   assert.equal(events.filter(e=>e.status==='cancelled').length,1);assert.equal(events.at(-1).note,'ألغت المسوّقة الطلب — الزبون ألغى الطلب');
   await as('Mira');assert.equal((await one('select commerce_my_order_events($1)',[o])).at(-1).kind,'marketer_cancel');
   assert.equal((await raw("select count(*)::int n from notifications where order_id=$1 and audience='captain'",[o]))[0].n,0);
  });

  await t.test('cancel an assigned order: the captain is told, pending captain proposals expire',async()=>{
   const o=await submit(id(36),[{product_id:id(1),qty:1,profit:0}]);
   await db.exec('reset role');
   await db.query("insert into naturecare_private.order_edit_requests(order_id,captain_id,membership_id,items) values($1,$2,$3,$4::jsonb)",[o,id(2),member,JSON.stringify([{product_id:id(4),name:'Oil',qty:1,price:55,max_profit:11}])]);
   await cancel(id(55),o,'assigned','خطأ في العنوان');
   assert.equal((await raw('select status from naturecare_private.order_edit_requests where order_id=$1',[o]))[0].status,'expired');
   const notice=await raw(`select title,body from notifications where captain_id='${id(2)}' and order_id=$1 and kind='order_cancelled'`,[o]);
   assert.equal(notice.length,1);assert.match(notice[0].body,/خطأ في العنوان/);
   await as('cap1');await assert.rejects(one('select set_order_status($1,$2,null)',[o,'in_delivery']));
   const admin=(await raw('select cancelled_by from orders where id=$1',[o]))[0];assert.equal(admin.cancelled_by,'marketer');
  });

  await t.test('historical phone spelling is preserved across address edits, equivalent input and retries; a different phone stays strict',async()=>{
   const histories=['0911234567','+963911234567','091 123 4567','٠٩١١٢٣٤٥٦٧','needs manual review'];
   for(const [i,historical] of histories.entries()){
    const o=await submit(id(900+i),[{product_id:id(1),qty:1,profit:0}]);
    // Disposable fixture only: restore the bytes of a row that existed before this migration's write guard.
    await raw('alter table orders disable trigger nc_syrian_mobile_order');
    try{await raw('update orders set customer_phone=$2 where id=$1',[o,historical]);}
    finally{await raw('alter table orders enable trigger nc_syrian_mobile_order');}
    const details={...customer,phone:historical,address:'Historical address corrected '+i};
    const items=[{product_id:id(1),qty:2}];
    const changed=await edit(id(910+i),o,'assigned',items,details);
    assert.equal(changed.changed,true);
    assert.equal((await order(o)).customer_phone,historical,'an unchanged historical phone is not normalized into a new write');
    const equivalent=historical==='needs manual review'?historical:'+٩٦٣ ٩١١-٢٣٤-٥٦٧';
    assert.deepEqual(await edit(id(910+i),o,'assigned',items,{...details,phone:equivalent}),changed,'an equivalent retry returns the original result');
    const same=await edit(id(920+i),o,'assigned',items,{...details,phone:equivalent});
    assert.equal(same.changed,false,'equivalent formatting is not a phone edit or a second audit entry');
    assert.equal((await order(o)).customer_phone,historical);
    await assert.rejects(edit(id(930+i),o,'assigned',items,{...details,phone:'0911234568'}),/بادئة/,'a different unused-prefix identity is not grandfathered');
    await assert.rejects(edit(id(940+i),o,'assigned',items,{...details,phone:'09412a34567'}),/أحرف/,'invalid new input is not cleaned into another identity');
    await assert.rejects(edit(id(945+i),o,'assigned',items,{...details,phone:'another wrong value'}),/أحرف/,'two invalid canonical results must not count as the same identity');
    await edit(id(950+i),o,'assigned',items,{...details,phone:'+٩٦٣ ٩٤١-٢٣٤-٥٦٧'});
    assert.equal((await order(o)).customer_phone,'0941234567','a valid new identity uses the normal local storage contract');
   }
  });
 }finally{await db.close();}
});
