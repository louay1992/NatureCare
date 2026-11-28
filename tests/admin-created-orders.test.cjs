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
 }finally{await db.close();}
});
