const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
test('administrators create area orders for an approved marketer or directly, with exact retries and no unsafe path',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'order-admin@test',supervisor:'order-supervisor@test',marketer:'order-marketer@test',pending:'order-pending@test',captain:'order-captain@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Synthetic customer',phone:'0900000022',address:'Unit 9, test street',note:'  call first  '};
 const lines=(qty,profit=10)=>[{product_id:id(1),qty,profit}];
 const direct=qty=>[{product_id:id(1),qty}];
 let province,area,bareArea,team,member,pending;
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(9)}','Retired',50,20);
   insert into warehouses(id,name) values('${id(3)}','Source');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${userId(emails.captain)}',99);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10);
   update products set active=false where id='${id(9)}';`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Skincare'});
  await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  bareArea=await save('area',null,{name:'Far',province_id:province,delivery_fee:12});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Green team',join_code:'GREEN456',supervisor_email:emails.supervisor,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'Test',media:[{kind:'image',url:'https://images.example/rose.png',alt:'Rose'}]});
  await as('marketer');member=await one('select commerce_join_team($1,$2,$3,$4)',['GREEN456','Marketer','0900000001',province]);
  await as('pending');pending=await one('select commerce_join_team($1,$2,$3,$4)',['GREEN456','Waiting','0900000002',province]);
  await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);
  const quoteFor=(m=member,a=area,items=lines(2))=>one('select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[m,province,a,JSON.stringify(items)]);
  const submitFor=(key,revision,m=member,c=customer,items=lines(2),a=area)=>one('select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[key,revision,m,province,a,JSON.stringify(c),JSON.stringify(items)]);
  const directQuote=(a=area,items=direct(2))=>one('select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[province,a,JSON.stringify(items)]);
  const directSubmit=(key,revision,c=customer,items=direct(2),a=area)=>one('select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,revision,province,a,JSON.stringify(c),JSON.stringify(items)]);

  await t.test('only a full administrator can quote or submit',async()=>{
   await as('admin');const quote=await quoteFor();
   for(const role of ['marketer','captain','pending']){
    await as(role);
    await assert.rejects(quoteFor(),/غير مسموح/);await assert.rejects(submitFor(id(70),quote.revision),/غير مسموح/);
    await assert.rejects(directQuote(),/غير مسموح/);await assert.rejects(directSubmit(id(71),'x'),/غير مسموح/);
   }
   await db.exec('reset role;set role anon');
   await assert.rejects(quoteFor(),/permission denied/);await assert.rejects(directQuote(),/permission denied/);
  });

  await t.test('an order for an approved marketer keeps the app pricing, snapshots and area assignment',async()=>{
   await as('admin');
   const quote=await quoteFor();assert.equal(quote.total,247,'100 + 10% margin + 10 profit, twice, plus the area fee');assert.equal(quote.items[0].cost,undefined);
   await assert.rejects(submitFor(id(30),'stale'),/تغيّر السعر/);
   const order=await submitFor(id(31),quote.revision);
   assert.equal(await submitFor(id(31),quote.revision),order,'an exact retry returns the same order');
   assert.equal(await submitFor(id(31),quote.revision,member,{...customer,phone:'+٩٦٣ ٩٠٠-٠٠٠-٠٢٢'}),order,'equivalent phone spelling keeps the same request identity');
   await assert.rejects(submitFor(id(31),quote.revision,member,{...customer,name:'Changed'}),/بيانات مختلفة/);
   const row=(await db.query('select order_source,membership_id,marketer_id,captain_id,status,delivery_fee,total,customer_address,note,created_by_auth_user_id from orders where id=$1',[order])).rows[0];
   assert.equal(row.order_source,'marketer_app');assert.equal(row.membership_id,member);assert.ok(row.marketer_id);
   assert.equal(row.captain_id,id(2));assert.equal(row.status,'assigned');assert.equal(Number(row.delivery_fee),7);assert.equal(Number(row.total),247);
   assert.equal(row.note,'call first','note is trimmed');assert.equal(row.created_by_auth_user_id,userId(emails.admin),'the administrator is recorded as creator');
   assert.equal(Number(await one('select count(*) from order_price_snapshots')),1);
   assert.ok(Number(await one("select count(*) from order_events where order_id=$1 and note like '%باسم المسوّقة%'",[order]))===1);
   // The existing app-order protections apply to this order too.
   await db.query('update products set price=200 where id=$1',[id(1)]);
   await assert.rejects(submitFor(id(32),quote.revision),/تغيّر السعر/);
   await db.query('update products set price=100 where id=$1',[id(1)]);
   await as('marketer');assert.equal((await one('select commerce_my_orders()'))[0].total,247,'the marketer sees the order made for her');
  });

  await t.test('a marketer who is pending, unknown or over the profit cap is refused',async()=>{
   await db.exec(`reset role;update products set max_order_qty=3 where id='${id(1)}'`);await as('admin');
   await assert.rejects(quoteFor(pending),/العضوية غير مفعلة/);await assert.rejects(quoteFor(id(99)),/العضوية غير مفعلة/);
   await assert.rejects(submitFor(id(40),'x',pending),/العضوية غير مفعلة/);
   await assert.rejects(submitFor(id(41),'x',null),/اختر المسوّقة/);
   await assert.rejects(quoteFor(member,area,lines(2,30)),/السقف/);
   await assert.rejects(quoteFor(member,area,lines(4)),/الحد الأعلى/);
   await assert.rejects(submitFor(id(42),(await quoteFor()).revision,member,{...customer,address:'ab'}),/أكمل اسم الزبون/);
  });

  await t.test('a direct order uses the administration price and no marketer, margin or snapshot',async()=>{
   await as('admin');
   const quote=await directQuote();assert.equal(quote.total,207);assert.equal(quote.delivery_fee,7);assert.equal(quote.items[0].unit_price,100);
   await assert.rejects(directSubmit(id(50),'stale'),/تغيّر السعر/);
   const order=await directSubmit(id(51),quote.revision);
   assert.equal(await directSubmit(id(51),quote.revision),order);
   await assert.rejects(directSubmit(id(51),quote.revision,{...customer,phone:'0900000099'}),/بيانات مختلفة/);
   const row=(await db.query('select order_source,membership_id,marketer_id,captain_id,status,total,area_id from orders where id=$1',[order])).rows[0];
   assert.equal(row.order_source,'operations');assert.equal(row.membership_id,null);assert.equal(row.marketer_id,null);
   assert.equal(row.captain_id,id(2));assert.equal(row.status,'assigned');assert.equal(Number(row.total),207);assert.equal(row.area_id,area);
   assert.equal(Number(await one('select count(*) from order_price_snapshots')),1,'no new price snapshot for a direct order');
   assert.ok(Number(await one("select count(*) from order_events where order_id=$1 and note like '%مباشرة%'",[order]))===1);
   // It follows the existing delivery path: stock leaves the captain warehouse once.
   await one('select deliver_order($1,$2)',[order,null]);
   assert.equal(await one('select status from orders where id=$1',[order]),'delivered');
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),8);
   await assert.rejects(one('select deliver_order($1,$2)',[order,null]));
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),8,'a repeated delivery never deducts again');
  });

  await t.test('direct orders reject inactive products, wrong areas and a price that changed after the quote',async()=>{
   await as('admin');
   await assert.rejects(directQuote(area,[{product_id:id(9),qty:1}]),/منتج غير متاح/);
   await assert.rejects(directQuote(area,[{product_id:id(1),qty:1},{product_id:id(1),qty:2}]),/المكرر/);
   await assert.rejects(directQuote(area,[{product_id:id(1),qty:1.5}]),/عددًا صحيحًا/);
   await assert.rejects(directQuote(id(98),direct(1)),/المنطقة/);
   const quote=await directQuote();
   await db.query('update products set price=150 where id=$1',[id(1)]);
   await assert.rejects(directSubmit(id(60),quote.revision),/تغيّر السعر/);
   await db.query('update products set price=100 where id=$1',[id(1)]);
  });

  await t.test('an area without a ready captain keeps the order awaiting assignment, with the reason',async()=>{
   await as('admin');
   const quote=await directQuote(bareArea,direct(1)),order=await directSubmit(id(61),quote.revision,customer,direct(1),bareArea);
   const row=(await db.query('select status,captain_id,assignment_reason,delivery_fee from orders where id=$1',[order])).rows[0];
   assert.equal(row.status,'new');assert.equal(row.captain_id,null);assert.match(row.assignment_reason,/بانتظار ربط كابتن/);assert.equal(Number(row.delivery_fee),12);
  });

  await t.test('the map saves both execution types and applies their effective terms from the first order',async()=>{
   await as('admin');
   const company=await one("select admin_save_shipping_company(null,$1::jsonb)",[JSON.stringify({name:'Carrier A',remit_days:5})]);
   const saveCoverage=rows=>one('select admin_save_area_coverage($1::jsonb)',[JSON.stringify(rows)]);
   const coverage=()=>one('select admin_area_coverage_options()');
   const areas=async()=>Object.fromEntries((await coverage()).areas.map(a=>[a.id,a]));
   const zeroBands=[{from:0,to:null,fee:0}], collectionBands=[{from:0,to:null,fee:3}];
   const shippingArea=id(210), deliveryArea=id(209);
   const request={name:'North quarter',province_id:province,active:true,delivery_fee:16,captain_id:id(2),revision:null};
   const shipping={...request,id:shippingArea,fulfillment_mode:'shipping',shipping_company_id:company,officer_fee:2,
    tiers:collectionBands,previous_tiers:[]};
   const delivery={...request,id:deliveryArea,name:'City centre',fulfillment_mode:'delivery',delivery_fee:0};

   await as('captain');
   await assert.rejects(coverage(),/غير مسموح/);
   await assert.rejects(saveCoverage([shipping]),/غير مسموح/);
   await db.exec('reset role;set role anon');
   await assert.rejects(saveCoverage([shipping]),/permission denied/);
   await as('admin');
   await assert.rejects(saveCoverage([{...shipping,tiers:[]}]),/شرائح تحصيل/);
   await assert.rejects(saveCoverage([delivery,{...shipping,shipping_company_id:null}]),/شركة شحن/);
   assert.equal((await areas())[deliveryArea],undefined,'an invalid batch never saves the first area');
   assert.equal(await saveCoverage([shipping,delivery]),2);
   assert.equal(await saveCoverage([shipping,delivery]),2,'an exact save retry is acknowledged');
   const config=await coverage();
   assert.deepEqual(config.schedules.find(row=>row.area_id===shippingArea).tiers,collectionBands);
   assert.equal(config.areas.find(a=>a.id===shippingArea).shipping_company_id,company);
   assert.equal(config.areas.find(a=>a.id===deliveryArea).delivery_fee,0);
   await assert.rejects(one('select save_captain_areas($1,$2,$3)',[id(2),[],[shippingArea]]),/خريطة التوصيل/);

   const linesToShip=direct(1);
   const q=await directQuote(shippingArea,linesToShip);
   assert.equal(q.fulfillment,'shipping');
   assert.equal(q.captain_id,id(2));
   assert.equal(q.shipping_company,'Carrier A');
   assert.equal(q.collection_fee,3);
   // The products, the area's fee (16) with the officer's wage (2) the customer pays, and the collection fee (3).
   assert.equal(q.total,121);
   const directId=await directSubmit(id(220),q.revision,{...customer,note:'direct shipping'},linesToShip,shippingArea);
   const mq=await quoteFor(member,shippingArea,lines(1));
   assert.equal(mq.collection_fee,3);
   const namedId=await submitFor(id(221),mq.revision,member,{...customer,note:'marketer admin shipping'},lines(1),shippingArea);

   await one('select admin_save_payment_settings($1,$2,$3,$4)',[['cash'],['cash','shamcash_prepaid'],'700011','Preview payee']);
   const payment=(method)=>({payment_method:method,delivery_mode:'street'});
   await as('marketer');
   const appQuote=(method)=>one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[province,shippingArea,JSON.stringify(lines(1)),JSON.stringify(payment(method))]);
   assert.equal((await appQuote('cash')).collection_fee,3);
   const prepaidQuote=await appQuote('shamcash_prepaid');
   assert.equal(prepaidQuote.collection_fee,0);
   const appId=await one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
    [id(224),prepaidQuote.revision,province,shippingArea,JSON.stringify(customer),JSON.stringify(lines(1)),JSON.stringify(payment('shamcash_prepaid'))]);
   await as('admin');

   const savedShipping=(await areas())[shippingArea];
   const convert={...delivery,id:shippingArea,name:savedShipping.name,delivery_fee:16,revision:savedShipping.revision};
   await saveCoverage([convert]);
   const nowLocal=await directQuote(shippingArea,linesToShip);
   assert.equal(nowLocal.fulfillment,'delivery');
   assert.equal(nowLocal.total,116);
   await assert.rejects(directSubmit(id(222),q.revision,customer,linesToShip,shippingArea),/تغيّر السعر أو إعداد المنطقة/);
   const localId=await directSubmit(id(223),nowLocal.revision,{...customer,note:'after switching zone'},linesToShip,shippingArea);
   const stored=async(order)=> (await db.query('select fulfillment_type,shipping_company_id,captain_id,status,total,collection_fee from orders where id=$1',[order])).rows[0];
   assert.deepEqual(await stored(directId),{fulfillment_type:'shipping',shipping_company_id:company,captain_id:id(2),status:'assigned',total:'121.00',collection_fee:'3.00'});
   assert.equal(Number((await stored(namedId)).total),mq.total);
   assert.equal(Number((await stored(appId)).collection_fee),0);
   assert.equal((await stored(appId)).shipping_company_id,company);
   assert.equal((await stored(localId)).fulfillment_type,'delivery');
   // The existing shipment uses its saved type even after the map now routes this area to local delivery.
   await as('captain');
   const adjustment=await one('select captain_payment_method_quote($1,$2)',[directId,'shamcash_prepaid']);
   assert.equal(adjustment.collection_after,0);
   assert.equal(adjustment.total_after,118,'prepaid drops the collection fee, never the officer\'s wage');
   await one('select captain_change_payment_method($1,$2,$3,$4)',[directId,'shamcash_prepaid',null,id(227)]);
   await as('admin');
   assert.equal(Number((await stored(directId)).collection_fee),0);
   assert.equal(Number((await stored(directId)).total),118);
   await assert.rejects(saveCoverage([{...convert,delivery_fee:18}]),/تغيّرت المنطقة/);

   const legacy=id(225);
   await save('area',legacy,{name:'Legacy shipping',province_id:province,delivery_fee:15});
   await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[province,[legacy],'shipping',company,id(2),15,4]);
   const legacyQuote=await directQuote(legacy,linesToShip);
   const legacyOrder=await directSubmit(id(226),legacyQuote.revision,{...customer,note:'legacy shipping'},linesToShip,legacy);
   assert.equal((await stored(legacyOrder)).collection_fee,null);
   await saveCoverage([{...(await areas())[legacy],tiers:zeroBands,previous_tiers:[]}]);
   const oldRule=await one('select carrier_fee_rule from orders where id=$1',[legacyOrder]);
   assert.deepEqual(oldRule.tiers,[],'the legacy order retains its former no-band terms');
   assert.equal(Number((await stored(legacyOrder)).total),legacyQuote.total);
   assert.equal((await directQuote(legacy,linesToShip)).collection_fee,0,'zero is an explicit valid collection schedule');
   await one('select admin_save_payment_settings($1,$2,$3,$4)',[['cash'],['shamcash_prepaid'],'700011','Preview payee']);
   const prepaidAdmin=await directQuote(legacy,linesToShip);
   assert.equal(prepaidAdmin.payment_method,'shamcash_prepaid');
   const paidOrder=await directSubmit(id(228),prepaidAdmin.revision,{...customer,note:'prepaid-only area'},linesToShip,legacy);
   assert.equal(await one('select payment_status from orders where id=$1',[paidOrder]),'awaiting');

  });
 }finally{await db.close();}
});
