// Acceptance journey: marketer app -> administration console -> captain app, through delivery and collection.
// Every call below is one the shipped apps make (marketer: staff_my_profile, commerce_catalog, commerce_quote_order,
// commerce_submit_order, commerce_my_orders; captain: working_orders, set_order_status, deliver_order, cancel_order,
// captain_statement; console: assign_order, warehouse_inventory, receive_captain_payment), against the real migration chain.
// The evidence lines printed at the end follow the acceptance record the handoff asks for.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');
test('a marketer order reaches the right captain, reserves and leaves stock once, and collection reconciles',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'journey-admin@test',supervisor:'journey-supervisor@test',captain:'journey-captain@test',otherCaptain:'journey-other-captain@test'};
 const managed={};// accounts created the way the console does: staff_prepare, then activation
 const as=async role=>{const who=managed[role]||{email:emails[role],uid:userId(emails[role])};await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(who.email,who.uid)]);};
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Journey customer',phone:'0900000033',address:'Unit 3, journey street',note:'ring twice'};
 const lines=(qty,profit=10)=>[{product_id:id(1),qty,profit}];
 const evidence=[];const note=(step,facts)=>evidence.push(step+': '+Object.entries(facts).map(([k,v])=>k+'='+v).join(' '));
 const stock=async wh=>{const r=(await db.query('select * from warehouse_inventory($1)',[wh])).rows.find(x=>x.product_id===id(1));return {onHand:r.qty,reserved:Number(r.reserved),available:r.qty-Number(r.reserved)};};
 let province,area,farArea,category,team,member,order;
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','Main source'),('${id(4)}','Other source');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${userId(emails.captain)}',0),('${id(5)}','Other captain','${emails.otherCaptain}','${id(4)}','${userId(emails.otherCaptain)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10),('${id(4)}','${id(1)}',10);`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});category=await save('category',null,{name:'Skincare'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});farArea=await save('area',null,{name:'Far',province_id:province,delivery_fee:12});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Green team',join_code:'JOURNEY1',supervisor_email:emails.supervisor,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'Journey',media:[{kind:'image',url:'https://images.example/rose.png',alt:'Rose'}]});
  await db.exec(`reset role;update products set max_order_qty=3 where id='${id(1)}'`);
  // The administration prepares each marketer account (phone, province, team); the phone identity is created on activation;
  // her supervisor then approves the membership. This is the route the console and the app use together.
  for(const [i,who,phone] of [[20,'marketer','0900000101'],[21,'rival','0900000102']]){
   await as('admin');
   const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(i),'marketer',who,phone,province,team,null,[],null,null,null,null,null,null]);
   assert.equal(prepared.email,phone+'@sales.naturecare.local','the app signs in with this managed identity');
   await db.exec('reset role');
   await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(i+100),prepared.email,{nc_staff_request:id(i),sales_role:'marketer'}]);
   await seedSession(db,id(i+100));managed[who]={email:prepared.email,uid:id(i+100)};
   const m=await one('select id from marketer_memberships where auth_user_id=$1',[id(i+100)]);
   await as('supervisor');await one('select commerce_decide_member($1,true)',[m]);if(who==='marketer')member=m;
  }

  await t.test('the marketer app reads the profile, catalogue and quote in the shapes it depends on',async()=>{
   await as('marketer');
   const profile=await one('select staff_my_profile()');
   // The app signs in with the managed phone identity and shows these fields.
   for(const key of ['role','name','team','membership','province'])assert.ok(key in profile,'profile.'+key);
   assert.equal(profile.membership,'approved');
   const catalog=await one('select commerce_catalog()');
   for(const key of ['products','categories','provinces','areas'])assert.ok(Array.isArray(catalog[key]),'catalog.'+key);
   const product=catalog.products.find(p=>p.id===id(1));
   for(const key of ['id','name','category_id','description','price','max_profit','max_order_qty','marketer_points','media'])assert.ok(key in product,'product.'+key);
   assert.equal(product.price,110,'administration price plus the supervisor margin');assert.equal(product.max_profit,22);assert.equal(product.cost,undefined);assert.equal(product.admin_price,undefined);
   assert.deepEqual(Object.keys(catalog.areas.find(a=>a.id===area)).sort(),['delivery_fee','id','name','province_id']);
   const quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(lines(2))]);
   for(const key of ['revision','items_total','delivery_fee','total','items'])assert.ok(key in quote,'quote.'+key);
   assert.deepEqual(Object.keys(quote.items[0]).filter(k=>['name','qty','unit_price','profit'].includes(k)).sort(),['name','profit','qty','unit_price']);
   assert.equal(quote.items_total,240);assert.equal(quote.total,247);
   note('quote',{items:quote.items_total,fee:quote.delivery_fee,total:quote.total,revision:quote.revision});
  });

  await t.test('one order from the phone is the same order in the marketer list, the console and the right captain app',async()=>{
   await as('marketer');
   const quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(lines(2))]);
   const submit=key=>one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,quote.revision,province,area,JSON.stringify(customer),JSON.stringify(lines(2))]);
   order=await submit(id(31));
   assert.equal(await submit(id(31)),order,'a retry after a dropped connection returns the same order');
   const mine=await one('select commerce_my_orders()');assert.equal(mine.length,1);
   for(const key of ['id','order_no','status','customer_name','customer_address','customer_phone','created_at','delivery_fee','total','assignment_reason','items'])assert.ok(key in mine[0],'my order.'+key);
   assert.deepEqual([mine[0].status,mine[0].total,mine[0].items[0].qty,mine[0].items[0].unit_price,mine[0].items[0].profit],['assigned',247,2,120,10]);
   const orderNo=mine[0].order_no;
   await as('admin');
   const consoleRow=(await one('select working_orders(300)')).find(o=>o.id===order);
   assert.equal(consoleRow.order_no,orderNo);assert.equal(consoleRow.captain_id,id(2));assert.equal(consoleRow.order_source,'marketer_app');
   await as('captain');
   const captainRow=(await one('select working_orders(300,$1)',[id(2)])).find(o=>o.id===order);
   assert.equal(captainRow.order_no,orderNo,'the captain sees the same order number');assert.equal(captainRow.customer_address,customer.address);
   assert.equal(captainRow.order_items[0].qty,2);
   await as('otherCaptain');assert.equal((await one('select working_orders(300,null)')).filter(o=>o.id===order).length,0,'another captain cannot see it');
   await as('rival');assert.equal((await one('select commerce_my_orders()')).length,0,'another marketer cannot see it');
   note('order',{id:order,no:orderNo,captain:id(2),total:247});
  });

  await t.test('the owner of the order, and only she, gets lock-screen-safe status notifications on her bound device',async()=>{
   await db.exec(`reset role;insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value`);
   const bind=(inst,user)=>db.query("select native_device_action($1::uuid,'marketer',$2,'bind',$4,$3)",[inst,'a'.repeat(64),user,'fcm-token-'+inst]);
   await bind(id(61),managed.marketer.uid);await bind(id(62),managed.rival.uid);
   assert.deepEqual((await db.query('select installation_id from marketer_push_targets($1)',[managed.marketer.uid])).rows.map(r=>r.installation_id),[id(61)]);
   await db.exec('delete from net.calls');
  });

  await t.test('in delivery reserves stock for the captain, delivery moves it out once, and the statement follows',async()=>{
   await as('admin');const before=await stock(id(3));assert.deepEqual(before,{onHand:10,reserved:0,available:10});
   await as('captain');
   await assert.rejects(one('select deliver_order($1,null)',[order]),/جاهز/,'delivery needs the in-delivery step first');
   await one("select set_order_status($1,'in_delivery',null)",[order]);
   await as('admin');const reserved=await stock(id(3));assert.deepEqual(reserved,{onHand:10,reserved:2,available:8});
   await as('captain');
   const basket=(await one('select working_orders(300,$1)',[id(2)])).filter(o=>o.status==='in_delivery').flatMap(o=>o.order_items).reduce((n,i)=>n+i.qty,0);
   assert.equal(basket,2,'the captain basket total comes from in-delivery orders');
   await one('select deliver_order($1,null)',[order]);
   await assert.rejects(one('select deliver_order($1,null)',[order]),/جاهز/,'a repeated delivery is refused');
   await as('admin');const after=await stock(id(3));assert.deepEqual(after,{onHand:8,reserved:0,available:8});
   assert.equal(Number(await one("select count(*) from stock_movements where order_id=$1 and kind='sale'",[order])),1);
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(4),id(1)])),10,'the other warehouse is untouched');
   await as('captain');
   const statement=await one('select captain_statement($1)',[id(2)]);
   assert.ok(statement.balance&&Array.isArray(statement.orders)&&Array.isArray(statement.payments),'the app rejects a statement without these parts');
   assert.equal(statement.orders.filter(o=>o.id===order).length,1);assert.equal(Number(statement.orders[0].owed_amount),240,'the captain owes the items; the fee stays with the captain');
   note('stock',{before:JSON.stringify(before),reserved:JSON.stringify(reserved),after:JSON.stringify(after)});
   note('statement',{balance:JSON.stringify(statement.balance)});
  });

  await t.test('the marketer reads her order timeline (statuses and times, no internal notes) and was notified of each step',async()=>{
   await db.exec('reset role');
   const calls=(await db.query("select payload from net.calls where payload ? 'marketer_user' order by id")).rows.map(r=>r.payload);
   assert.deepEqual(calls.map(c=>c.body),['قيد التوصيل','تم التسليم']);
   for(const c of calls){
    assert.equal(c.marketer_user,managed.marketer.uid,'only the owner is targeted');assert.equal(c.order_id,order);
    const text=JSON.stringify(c);
    for(const secret of [customer.name,customer.phone,customer.address])assert.ok(!text.includes(secret),'no customer data in the notification');
   }
   await as('marketer');
   const events=await one('select commerce_my_order_events($1)',[order]);
   const seq=events.map(e=>e.status);
   assert.ok(seq.indexOf('assigned')<seq.indexOf('in_delivery')&&seq.indexOf('in_delivery')<seq.indexOf('delivered'),'events are in order: '+seq);
   assert.equal(events[0].kind,'created');
   assert.ok(events.every(e=>Object.keys(e).sort().join()==='at,kind,status'),'only status, time and kind leave the server');
   assert.equal(events.at(-1).status,'delivered');
   await as('rival');await assert.rejects(one('select commerce_my_order_events($1)',[order]),/غير موجود/,'another marketer cannot read it');
   // A suspended membership stops notifications even with a bound device.
   await db.exec(`reset role;update marketer_memberships set status='suspended' where auth_user_id='${managed.rival.uid}'`);
   assert.equal((await db.query('select * from marketer_push_targets($1)',[managed.rival.uid])).rows.length,0);
   await db.exec(`update marketer_memberships set status='approved' where auth_user_id='${managed.rival.uid}'`);
   // Signing out unbinds the device: no target remains.
   await db.query("select native_device_action($1,'marketer',$2,'unbind')",[id(62),'a'.repeat(64)]);
   assert.equal((await db.query('select * from marketer_push_targets($1)',[managed.rival.uid])).rows.length,0);
   note('notifications',{sent:calls.length,owner_only:true,timeline_events:events.length});
  });

  await t.test('the collection receipt settles the captain balance exactly once',async()=>{
   const balance=async()=>Number(await one('select balance from captain_balances where captain_id=$1',[id(2)]));
   const receive=(key,amount)=>one('select receive_captain_payment($1,$2,$3,$4)',[key,id(2),amount,'Cash handover']);
   await as('admin');const owed=await balance();assert.ok(owed>0);
   await assert.rejects(receive(id(80),owed+1),/تتجاوز/);
   assert.equal(await receive(id(80),owed-40),id(80));
   assert.equal(await receive(id(80),owed-40),id(80),'a retried receipt is the same movement');assert.equal(await balance(),40);
   await assert.rejects(receive(id(80),99),/بهذا المرجع/,'the same reference with a different amount is refused');
   await receive(id(81),40);assert.equal(await balance(),0);
   const statement=await (async()=>{await as('captain');return one('select captain_statement($1)',[id(2)]);})();
   assert.equal(statement.payments.length,2);assert.equal(statement.payments.reduce((n,p)=>n+Number(p.amount),0),owed,'the payments add up to what was owed');
   note('collection',{owed,payments:statement.payments.length,balance:0});
  });

  await t.test('the last piece goes to one order; cancelling after reservation frees it for the next',async()=>{
   await db.exec(`reset role;update stock set qty=3 where warehouse_id='${id(3)}' and product_id='${id(1)}'`);
   await as('marketer');
   const place=async(key,qty)=>{const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(lines(qty))]);return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify(customer),JSON.stringify(lines(qty))]);};
   const first=await place(id(32),2),second=await place(id(33),2);
   await as('captain');
   await one("select set_order_status($1,'in_delivery',null)",[first]);
   await assert.rejects(one("select set_order_status($1,'in_delivery',null)",[second]),/غير كافية/,'only one of two orders can reserve the last pieces');
   await as('admin');assert.deepEqual(await stock(id(3)),{onHand:3,reserved:2,available:1});
   await as('captain');await one("select cancel_order($1,'Customer cancelled')",[first]);
   await as('admin');assert.deepEqual(await stock(id(3)),{onHand:3,reserved:0,available:3},'cancelling releases the reservation without a stock deduction');
   await as('captain');await one("select set_order_status($1,'in_delivery',null)",[second]);
   await as('admin');assert.equal((await stock(id(3))).reserved,2);
   note('last-piece',{first:'cancelled',second:'reserved 2 of 3'});
  });

  await t.test('an area without a ready captain waits for the administration, which assigns it once a captain is linked',async()=>{
   await as('marketer');
   const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,farArea,JSON.stringify(lines(1))]);
   const waiting=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(34),q.revision,province,farArea,JSON.stringify(customer),JSON.stringify(lines(1))]);
   const mine=(await one('select commerce_my_orders()')).find(o=>o.id===waiting);
   assert.equal(mine.status,'new');assert.match(mine.assignment_reason,/بانتظار ربط كابتن/);
   await as('admin');await one('select save_captain_areas($1,$2,$3)',[id(2),[farArea],[]]);await one('select assign_order($1,$2)',[waiting,id(2)]);
   assert.equal(await one('select status from orders where id=$1',[waiting]),'assigned');
   await as('captain');assert.ok((await one('select working_orders(300,$1)',[id(2)])).some(o=>o.id===waiting));
  });

  await t.test('a captain price-change request on a marketer order is paid from her profit, never from the product price',async()=>{
   await as('marketer');
   const place=async(key,qty,profit=10)=>{await as('marketer');const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(lines(qty,profit))]);return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify(customer),JSON.stringify(lines(qty,profit))]);};
   const request=async(orderId,total)=>{await as('captain');return one("select request_price_change($1,$2,'customer agreed a lower price')",[orderId,total]);};
   const decide=async(requestId,approve)=>{await as('admin');return one('select decide_price_request($1,$2,null)',[requestId,approve]);};
   const read=async orderId=>{await as('admin');return (await db.query('select o.total,o.items_total,o.list_total,o.price_adjust,o.status,(select json_agg(json_build_object(\'unit\',i.unit_price,\'list\',i.list_price,\'qty\',i.qty,\'admin\',s.admin_price,\'margin\',s.supervisor_margin,\'price\',s.marketer_price,\'profit\',s.marketer_profit) order by i.id) from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=o.id) lines from orders o where o.id=$1',[orderId])).rows[0];};
   const pending=async orderId=>{await as('admin');return Number(await one("select count(*) from price_requests where order_id=$1 and status='pending'",[orderId]));};

   // 1) A lower total comes out of the marketer profit; the product price and the supervisor margin do not move.
   const one1=await place(id(92),1),before=await read(one1);
   assert.deepEqual([before.lines[0].price,before.lines[0].profit,before.lines[0].unit],[110,10,120]);
   const r1=await request(one1,Number(before.total)-4);await decide(r1,true);
   const after=await read(one1);
   assert.equal(Number(after.total),Number(before.total)-4);assert.equal(Number(after.price_adjust),0);
   assert.deepEqual([after.lines[0].admin,after.lines[0].margin,after.lines[0].price],[100,10,110],'administration price, margin and saved marketer price are unchanged');
   assert.deepEqual([after.lines[0].profit,after.lines[0].unit,after.lines[0].list],[6,116,116],'the whole discount comes from her profit');
   await as('marketer');const mine=(await one('select commerce_my_orders()')).find(o=>o.id===one1);
   assert.deepEqual([mine.total,mine.items[0].unit_price,mine.items[0].profit],[Number(before.total)-4,116,6],'the marketer sees the lower total and her lower profit');
   assert.equal(mine.adjustments.length,1);assert.deepEqual([mine.adjustments[0].amount,mine.adjustments[0].reason],[4,'customer agreed a lower price'],'she sees how much was taken from her profit and why');
   assert.deepEqual(Object.keys(mine.adjustments[0]).sort(),['amount','decided_at','reason'],'the administrator note and request ids are not exposed');
   const untouched=await place(id(96),1);await as('marketer');assert.deepEqual((await one('select commerce_my_orders()')).find(o=>o.id===untouched).adjustments,[],'an order without a discount has none');
   await as('admin');
   assert.match(await one("select string_agg(note,' | ') from order_events where order_id=$1 and note like '%ربح المسوّقة%'",[one1]),/خُصم 4/);

   // 2) Limits: more than her profit, or a higher price, cannot be approved; both can be rejected and nothing changes.
   const tooMuch=await request(one1,Number(after.total)-7);
   await assert.rejects(decide(tooMuch,true),/يتجاوز ربح المسوّقة/);assert.equal(await pending(one1),1);
   await decide(tooMuch,false);
   const higher=await request(one1,Number(after.total)+5);
   await assert.rejects(decide(higher,true),/زيادة السعر/);await decide(higher,false);
   assert.deepEqual(await read(one1),after,'refused and rejected requests leave the order exactly as it was');

   // 3) Several units: the discount is spread by profit; cents that cannot be split stay in the order adjustment, and the total is exact.
   const three=await place(id(93),3),base3=await read(three);
   await decide(await request(three,Number(base3.total)-5),true);
   const d3=await read(three);
   assert.equal(Number(d3.total),Number(base3.total)-5,'the total is exactly what the captain asked');
   assert.equal(Number(d3.items_total),Number(base3.items_total)-5);
   assert.equal(Math.round((d3.lines[0].qty*d3.lines[0].unit+Number(d3.price_adjust))*100),Math.round(Number(d3.items_total)*100),'lines plus the adjustment equal the saved items total');
   assert.ok(Math.abs(Number(d3.price_adjust))<=0.05);assert.deepEqual([d3.lines[0].admin,d3.lines[0].price],[100,110]);

   // 4) An order already in delivery (stock reserved) can be repriced, its quantity stays locked, and delivery owes the new total once.
   await db.exec(`reset role;update stock set qty=10 where warehouse_id='${id(3)}' and product_id='${id(1)}'`);
   const live=await place(id(94),2),liveBase=await read(live);
   await as('admin');const held=(await stock(id(3))).reserved;// an earlier step still holds two pieces
   await as('captain');await one("select set_order_status($1,'in_delivery',null)",[live]);
   await as('admin');assert.equal((await stock(id(3))).reserved,held+2);
   await decide(await request(live,Number(liveBase.total)-6),true);
   assert.equal(Number((await read(live)).total),Number(liveBase.total)-6);
   await as('admin');await assert.rejects(one('select edit_order($1,null,$2::jsonb)',[live,JSON.stringify([{product_id:id(1),qty:3,unit_price:120}])]),/محجوز|محفوظ/,'a reserved order keeps its quantities');
   await as('captain');await assert.rejects(one('select deliver_order($1,null)',[live]),/تغيّر الطلب/);
   const reviewed=(await one('select working_orders(300,$1)',[id(2)])).find(o=>o.id===live);
   assert.equal(Number(reviewed.total),Number(liveBase.total)-6);
   await one('select captain_deliver_order($1,$2,null)',[live,reviewed.content_revision]);
   await as('admin');assert.equal(Number(await one('select owed_amount from orders where id=$1',[live])),Number((await read(live)).items_total),'the captain owes the discounted items total');
   assert.deepEqual(await stock(id(3)),{onHand:8,reserved:held,available:8-held},'delivery released only this order\'s reservation');

   // 5) A delivered order can no longer be repriced, and an older (operations) order still follows the old rule.
   await as('captain');await assert.rejects(one("select request_price_change($1,$2,'late')",[live,1]),/لا يمكن طلب تعديل سعر/);
   await as('admin');
   const dq=await one('select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[province,area,JSON.stringify([{product_id:id(1),qty:1}])]);
   const direct=await one('select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(95),dq.revision,province,area,JSON.stringify(customer),JSON.stringify([{product_id:id(1),qty:1}])]);
   const directTotal=Number((await read(direct)).total);
   await decide(await request(direct,directTotal-20),true);
   assert.equal(Number((await read(direct)).total),directTotal-20);
   note('price-request',{marketerDiscount:'4 from profit 10',overProfit:'refused',increase:'refused',reserved:'repriced, quantity locked',direct:'unchanged rule'});
  });

  await t.test('a later price or fee change never rewrites an order that already exists',async()=>{
   await as('marketer');const placed=(await one('select commerce_my_orders()')).find(o=>o.id===order);const total=placed.total;
   await as('admin');await db.exec(`reset role;update products set price=300 where id='${id(1)}';update delivery_areas set delivery_fee=50 where id='${area}'`);
   await as('marketer');
   assert.equal((await one('select commerce_my_orders()')).find(o=>o.id===order).total,total,'the delivered order keeps its saved total');
   assert.equal((await one('select commerce_catalog()')).products.find(p=>p.id===id(1)).price,330,'a new order uses the current price');
   assert.equal(await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(lines(1))]).then(q=>q.delivery_fee),50);
  });
 }finally{
  console.log('\nAcceptance record (synthetic data, real migration chain)\n'+evidence.map(line=>' - '+line).join('\n'));
  await db.close();
 }
});
