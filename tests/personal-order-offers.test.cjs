const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
test('personal order offers: tiers, net hold, free delivery, proportional refunds and validation',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails=Object.fromEntries(['admin','marketer','supervisor','manager','deputy','captain','stranger'].map(r=>[r,`personal-${r}@test`]));
 const uid=r=>userId(emails[r]);
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const as=async r=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[r])]);};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي',note:''};
 const items=JSON.stringify([{product_id:id(1),qty:2}]);let team,area;
 const balance=async r=>{await db.exec('reset role');return Number(await one('select naturecare_private.ledger_balance($1)',[uid(r)]));};
 const quote=async r=>{await as(r);return one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);};
 const place=async(r,key)=>{const q=await quote(r);return one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(key),q.revision,team,area,JSON.stringify(customer),items]);};
 const deliver=async order=>{await as('captain');await one("select set_order_status($1,'in_delivery',null)",[order]);await one('select deliver_order($1,null)',[order]);};
 try{
  await bootstrap(db);for(const e of Object.values(emails)) await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${uid('admin')}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','Main');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${uid('captain')}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100);`);
  for(const [n,role] of ['marketer','supervisor','manager','deputy'].entries())await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,$4,$4,$5)",[uid(role),id(80+n),uid('admin'),role,'091100008'+n]);
  await as('admin');const province=await save('province',null,{name:'Damascus'}),category=await save('category',null,{name:'Care'});
  await save('limits',null,{min:5,max:15});area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Personal team',join_code:'PERSONAL26',supervisor_email:emails.supervisor,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,personal_orders_enabled:true})]);
  await db.exec('reset role');await db.query('update sales_teams set manager_id=$1,deputy_id=$2 where id=$3',[uid('manager'),uid('deputy'),team]);
  await db.exec('reset role');await db.query('update naturecare_private.staff_accounts set province_id=$1',[province]);
  await as('admin');await one('select staff_assign_marketer($1,$2)',[uid('marketer'),team]);
  await db.exec('reset role');const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid('marketer')]);
  await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);
  for(const role of ['marketer','supervisor','manager','deputy']){
   await as('admin');await one("select earnings_admin_adjust($1,$2,'reward',1000,'رصيد قبول')",[id(200+['marketer','supervisor','manager','deputy'].indexOf(role)),uid(role)]);
  }

  const saveOffers=async offers=>{await as('admin');await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:offers})]);};
  const items4=JSON.stringify([{product_id:id(1),qty:4}]),items5=JSON.stringify([{product_id:id(1),qty:5}]);
  await t.test('only the full admin saves offers; invalid or duplicate tiers are refused with a clear message',async()=>{
   await as('marketer');await assert.rejects(one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:[]})]),/الإدارة/);
   await as('admin');
   for(const [bad,msg] of [
    [[{min:0,kind:'amount',value:5}],/حد الشراء/],[[{min:100,kind:'amount',value:100}],/أقل من حد الشراء/],[[{min:100,kind:'percent',value:95}],/نسبة الخصم/],
    [[{min:100,kind:'none',free_delivery:false}],/خصماً أو توصيلاً/],[[{min:100,kind:'amount',value:5},{min:100,kind:'percent',value:5}],/لا تكرري/],[[{min:100,kind:'weird',value:5}],/نوع العرض/]])
    await assert.rejects(one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:bad})]),msg);
   await saveOffers([{min:500,kind:'percent',value:10,label:'عرض'},{min:200,kind:'amount',value:10},{min:1000,kind:'none',free_delivery:true}]);
   const saved=(await one('select earnings_admin_overview()')).settings.personal_offers;
   assert.deepEqual(saved.map(x=>Number(x.min)),[200,500,1000],'sorted by threshold');
   await saveOffers(undefined);assert.equal((await one('select earnings_admin_overview()')).settings.personal_offers.length,3,'a save without offers keeps them');
  });
  await t.test('quote picks the best tier; below the first tier nothing applies; the context shows the tiers',async()=>{
   await as('marketer');
   const below=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,JSON.stringify([{product_id:id(1),qty:1}])]);
   assert.equal(Number(below.discount),0);assert.equal(Number(below.total),117);assert.equal(below.offer,null);
   const a=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   assert.deepEqual([220,10,0,217],[a.items_total,a.discount,a.delivery_discount,a.total].map(Number));
   const b=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items5]);
   assert.deepEqual([550,55,0,502],[b.items_total,b.discount,b.delivery_discount,b.total].map(Number),'the percentage tier beats the fixed one');
   assert.equal((await one('select personal_order_context($1)',[team])).offers.length,3);
  });
  let held;
  await t.test('the hold is the net total; cancelling releases exactly the net; a changed offer invalidates the old quote',async()=>{
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   held=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(701),q.revision,team,area,JSON.stringify(customer),items]);
   assert.equal(await balance('marketer'),1000-217);
   await as('marketer');const listed=(await one('select personal_order_list()'))[0];
   assert.deepEqual([listed.total,listed.items_total,listed.discount,listed.delivery_discount].map(Number),[217,220,10,0]);
   await db.exec('reset role');assert.equal(Number(await one('select total from orders where id=$1',[held])),217);
   await as('marketer');await one('select personal_order_cancel($1)',[held]);assert.equal(await balance('marketer'),1000);
   await as('marketer');const stale=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   await saveOffers([{min:200,kind:'amount',value:20}]);
   await as('marketer');await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(702),stale.revision,team,area,JSON.stringify(customer),items]),/تغيّر السعر/);
   await saveOffers([{min:200,kind:'amount',value:10},{min:500,kind:'percent',value:10}]);
  });
  await t.test('delivery pays the same shares and the captain keeps his fee; the buyer is not charged twice',async()=>{
   const before=await Promise.all(['supervisor','manager','deputy'].map(balance));
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(703),q.revision,team,area,JSON.stringify(customer),items]);
   const mine=await balance('marketer');await deliver(order);
   assert.equal(await balance('marketer'),mine,'delivery never debits the buyer again');
   const after=await Promise.all(['supervisor','manager','deputy'].map(balance));
   assert.deepEqual(after.map((n,i)=>n-before[i]),[20,4,2],'supervisor margin and leadership rates are untouched by the discount');
   await db.exec('reset role');assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),-7,'the captain fee is not reduced');
   await as('admin');const details=await one('select admin_order_details($1)',[order]);
   assert.equal(Number(details.offer.discount),10);assert.equal(Number(details.breakdown.offer_discount),10);
  });
  await t.test('returns refund the product value minus the proportional discount; a full return refunds exactly items minus discount',async()=>{
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items4]);
   assert.deepEqual([440,10,437],[q.items_total,q.discount,q.total].map(Number));
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(704),q.revision,team,area,JSON.stringify(customer),items4]);await deliver(order);
   const start=await balance('marketer');
   await as('admin');let ctx=await one('select personal_return_context($1)',[order]);const line=ctx.items[0];
   const r1=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(705),order,ctx.revision,JSON.stringify([{item_id:line.item_id,qty:1}]),'قطعة مرتجعة']);
   assert.equal(Number(r1.amount),107,'110 minus its share of the discount');
   ctx=await one('select personal_return_context($1)',[order]);
   const r2=await one('select personal_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(706),order,ctx.revision,JSON.stringify([{item_id:line.item_id,qty:3}]),'باقي القطع']);
   assert.equal(Number(r2.amount),323);assert.equal(r2.all_returned,true);
   assert.equal(await balance('marketer'),start+430,'the buyer gets items 440 minus the 10 discount back, never the fee');
   await as('admin');const summary=(await one('select admin_order_details($1)',[order])).returns;
   assert.deepEqual([summary.refunded,summary.net_products,summary.discount].map(Number),[430,0,10]);
   await db.exec('reset role');assert.equal(Number(await one('select wallet_refunded_total from orders where id=$1',[order])),440,'the gross refunded stays at product value for the captain ledger');
   await db.exec('reset role');await db.exec('select naturecare_private.personal_restore_validate()');
  });
  await t.test('free delivery: the buyer pays no fee, the captain still receives his wage from the company',async()=>{
   await saveOffers([{min:200,kind:'none',free_delivery:true},{min:1000,kind:'percent',value:5,label:'كبير'}]);
   await db.exec('reset role');const before=Number(await one('select naturecare_private.custody_balance($1)',[id(2)]));
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   assert.deepEqual([220,0,7,220],[q.items_total,q.discount,q.delivery_discount,q.total].map(Number));
   const mine=await balance('marketer');const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(707),q.revision,team,area,JSON.stringify(customer),items]);
   assert.equal(await balance('marketer'),mine-220);await deliver(order);
   await db.exec('reset role');assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),before-7);
   assert.equal(Number(await one("select count(*) from captain_payments where wallet_order_id=$1 and kind='wallet_fee' and amount=7",[order])),1);
   await as('admin');await saveOffers([]);await as('marketer');assert.equal(Number((await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items])).discount),0,'no offers means no discount');
  });
  await t.test('product offers: a quantity of one product earns a per-piece or percentage discount or free delivery, on top of the order tier',async()=>{
   await as('admin');
   for(const [bad,msg] of [
    [[{scope:'product',product_id:id(999),min_qty:2,kind:'percent',value:5}],/منتج العرض/],[[{scope:'product',product_id:id(1),min_qty:0,kind:'percent',value:5}],/الكمية المطلوبة/],
    [[{scope:'product',product_id:id(1),min_qty:2,kind:'amount',value:100}],/أقل من سعر المنتج/],[[{scope:'product',product_id:id(1),min_qty:2,kind:'percent',value:5},{scope:'product',product_id:id(1),min_qty:2,kind:'amount',value:1}],/لا تكرري/]])
    await assert.rejects(one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:bad})]),msg);
   await saveOffers([{min:200,kind:'amount',value:10},{scope:'product',product_id:id(1),min_qty:3,kind:'amount',value:5,label:'وردة'},{scope:'product',product_id:id(1),min_qty:5,kind:'percent',value:10}]);
   await as('marketer');
   const ctx=await one('select personal_order_context($1)',[team]);
   assert.equal(ctx.offers.filter(o=>o.scope==='product').length,2);assert.equal(ctx.offers.find(o=>o.scope==='product').product_name,'Rose');
   const q2=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   assert.deepEqual([q2.discount,q2.total].map(Number),[10,217],'below the quantity only the order tier applies');
   const q3=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,JSON.stringify([{product_id:id(1),qty:3}])]);
   assert.deepEqual([330,25,312].map(Number),[q3.items_total,q3.discount,q3.total].map(Number),'5 per piece x3 plus the order tier 10');
   assert.equal(q3.offers_applied.length,2);
   const q5=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items5]);
   assert.deepEqual([550,55+10,492].map(Number),[q5.items_total,q5.discount,q5.total].map(Number),'the best product tier (10%) for 5 pieces plus the order tier');
   await saveOffers([{scope:'product',product_id:id(1),min_qty:1,kind:'none',free_delivery:true}]);
   await as('marketer');const free=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,JSON.stringify([{product_id:id(1),qty:1}])]);
   assert.deepEqual([110,0,7,110],[free.items_total,free.discount,free.delivery_discount,free.total].map(Number),'free delivery from a product offer');
   const mine=await balance('marketer');
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(708),free.revision,team,area,JSON.stringify(customer),JSON.stringify([{product_id:id(1),qty:1}])]);
   assert.equal(await balance('marketer'),mine-110);await one('select personal_order_cancel($1)',[order]);assert.equal(await balance('marketer'),mine);
   await saveOffers([]);
  });
 }finally{await db.close();}
});
