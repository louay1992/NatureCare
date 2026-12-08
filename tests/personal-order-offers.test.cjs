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

  // Balance offers live in the offers engine (owner, 7 December 2026; 20261207140000): a basket tier for the balance channel
  // gives an order discount or free delivery, a discount offer from a quantity replaces the product tiers.
  const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
  const offer=async(data,key=null)=>{await as('admin');return one('select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify({starts_at:iso(-day),active:true,...data})]);};
  const tier=(min,extra={})=>offer({title:`حد ${min}`,kind:'basket',min_total:min,channels:['personal'],...extra});
  const end=async o=>{await as('admin');await one("select admin_offer_action($1,'end')",[o.id]);};
  const quoteOf=async list=>{await as('marketer');return one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,JSON.stringify(list)]);};
  const items4=JSON.stringify([{product_id:id(1),qty:4}]),items5=JSON.stringify([{product_id:id(1),qty:5}]);
  let low,mid,top;
  await t.test('balance offers live in the offers engine: the settings refuse them, the engine checks a balance tier',async()=>{
   await as('marketer');await assert.rejects(one('select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'x',kind:'basket',min_total:100,discount_type:'amount',discount_value:5,channels:['personal']})]),/للإدارة/);
   await as('admin');
   await assert.rejects(one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:[{min:200,kind:'amount',value:10}]})]),/صفحة العروض/);
   await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_offers:[]})]);
   for(const [bad,msg] of [
    [{discount_type:'amount',discount_value:200},/أقل من حد السلة/],[{discount_type:'percent',discount_value:95},/90/],[{},/هدية أو خصماً أو توصيلاً مجانياً/],
    [{discount_type:'amount',discount_value:5,channels:['weird']},/قناة/],[{discount_type:'amount',discount_value:5,total_limit:10},/الحد الكلي/]])
    await assert.rejects(tier(200,bad),msg);
   await assert.rejects(offer({title:'كمية',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'amount',discount_value:5,min_qty:3}),/الشراء من الرصيد/,
    'a discount from a quantity is for the balance channel for now');
   await assert.rejects(offer({title:'كمية',kind:'discount',scope:'all',discount_type:'amount',discount_value:5,min_qty:3,channels:['personal']}),/منتجات محددة/);
   mid=await tier(500,{title:'عرض',discount_type:'percent',discount_value:10});low=await tier(200,{discount_type:'amount',discount_value:10});top=await tier(1000,{free_delivery:true});
   assert.deepEqual([low.channels,low.free_delivery,top.free_delivery,Number(low.discount_value),low.gifts],[['personal'],false,true,10,[]]);
  });
  await t.test('quote picks the best tier at the buyer price; below the first tier nothing applies; the context shows the tiers',async()=>{
   const below=await quoteOf([{product_id:id(1),qty:1}]);
   assert.equal(Number(below.discount),0);assert.equal(Number(below.total),117);assert.equal(below.offer,null);
   const a=await quoteOf([{product_id:id(1),qty:2}]);
   assert.deepEqual([220,10,0,217],[a.items_total,a.discount,a.delivery_discount,a.total].map(Number),'220 at her price reaches the 200 tier');
   assert.deepEqual([a.offer.id,a.offer.scope,Number(a.offer.min),a.offer.kind,Number(a.offer.discount),a.offers_applied.length],[low.id,'order',200,'amount',10,1]);
   const b=await quoteOf([{product_id:id(1),qty:5}]);
   assert.deepEqual([550,55,0,502],[b.items_total,b.discount,b.delivery_discount,b.total].map(Number),'the percentage tier beats the fixed one');
   await as('marketer');const ctx=await one('select personal_order_context($1)',[team]);
   assert.deepEqual(ctx.offers.map(o=>[o.scope,Number(o.min),o.kind,Number(o.value),o.free_delivery]),[['order',200,'amount',10,false],['order',500,'percent',10,false],['order',1000,'none',0,true]]);
   assert.deepEqual(ctx.basket_offers,[],'a tier without a gift is not a gift tier');
   await as('marketer');const shop=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify([{product_id:id(1),qty:5,profit:0}])]);
   assert.ok(!('discount' in shop)||Number(shop.discount)===0,'a balance tier never touches a customer order');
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
   await offer({title:'حد 200',kind:'basket',min_total:200,channels:['personal'],discount_type:'amount',discount_value:20},low.id);
   await as('marketer');await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(702),stale.revision,team,area,JSON.stringify(customer),items]),/تغيّر السعر/);
   await offer({title:'حد 200',kind:'basket',min_total:200,channels:['personal'],discount_type:'amount',discount_value:10},low.id);
   await end(top);
  });
  await t.test('delivery pays the same shares and the captain keeps his fee; the buyer is not charged twice',async()=>{
   const before=await Promise.all(['supervisor','manager','deputy'].map(balance));
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(703),q.revision,team,area,JSON.stringify(customer),items]);
   const mine=await balance('marketer');await deliver(order);
   assert.equal(await balance('marketer'),mine,'delivery never debits the buyer again');
   const after=await Promise.all(['supervisor','manager','deputy'].map(balance));
   assert.deepEqual(after.map((n,i)=>n-before[i]),[20,4,2],'supervisor margin and leadership rates are untouched by the order discount');
   await db.exec('reset role');assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),-7,'the captain fee is not reduced');
   await as('admin');const details=await one('select admin_order_details($1)',[order]);
   assert.equal(Number(details.offer.discount),10);assert.equal(Number(details.breakdown.offer_discount),10);assert.equal(details.offer.id,low.id);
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
   await end(low);await end(mid);
   const free=await tier(200,{free_delivery:true}),big=await tier(1000,{title:'كبير',discount_type:'percent',discount_value:5});
   await db.exec('reset role');const before=Number(await one('select naturecare_private.custody_balance($1)',[id(2)]));
   await as('marketer');const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
   assert.deepEqual([220,0,7,220],[q.items_total,q.discount,q.delivery_discount,q.total].map(Number));
   const mine=await balance('marketer');const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(707),q.revision,team,area,JSON.stringify(customer),items]);
   assert.equal(await balance('marketer'),mine-220);await deliver(order);
   await db.exec('reset role');assert.equal(Number(await one('select naturecare_private.custody_balance($1)',[id(2)])),before-7);
   assert.equal(Number(await one("select count(*) from captain_payments where wallet_order_id=$1 and kind='wallet_fee' and amount=7",[order])),1);
   await end(free);await end(big);assert.equal(Number((await quoteOf([{product_id:id(1),qty:2}])).discount),0,'no live offer means no discount');
  });
  await t.test('a discount from a quantity: the line sells at its offer price and, like any offer line, stays out of the tier',async()=>{
   const order200=await tier(200,{discount_type:'amount',discount_value:10});
   const three=await offer({title:'وردة',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'amount',discount_value:5,min_qty:3,channels:['personal']});
   await offer({title:'خمس ورود',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:10,min_qty:5,channels:['personal']});
   assert.deepEqual([three.min_qty,three.channels],[3,['personal']]);
   await as('marketer');const ctx=await one('select personal_order_context($1)',[team]);
   const tiers=ctx.offers.filter(o=>o.scope==='product');
   assert.deepEqual(tiers.map(o=>[o.product_name,Number(o.min_qty),o.kind,Number(o.value)]),[['Rose',3,'amount',5],['Rose',5,'percent',10]]);
   assert.equal(ctx.products.find(p=>p.id===id(1)).offer??null,null,'a quantity discount does not change the shown price');
   const q2=await quoteOf([{product_id:id(1),qty:2}]);
   assert.deepEqual([q2.items[0].offer??null,Number(q2.discount),Number(q2.total)],[null,10,217],'below the quantity only the order tier applies');
   const q3=await quoteOf([{product_id:id(1),qty:3}]);
   assert.deepEqual([Number(q3.items[0].unit_price),q3.items[0].offer.role,q3.items[0].offer.id,Number(q3.items_total),Number(q3.discount),Number(q3.total)],
    [104.5,'discount',three.id,313.5,0,320.5],'95 at the console price plus her supervisor margin; the discounted line does not count toward the 200 tier');
   const q5=await quoteOf([{product_id:id(1),qty:5}]);
   assert.deepEqual([Number(q5.items[0].unit_price),Number(q5.total)],[99,502],'the best quantity tier for five pieces');
   const customerOnly=await offer({title:'للزبائن',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,channels:['customer']});
   const mineQ=await quoteOf([{product_id:id(1),qty:1}]);
   assert.equal(mineQ.items[0].offer??null,null,'a customer offer stays out of the balance purchase');
   await as('marketer');const shop=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify([{product_id:id(1),qty:5,profit:0}])]);
   assert.deepEqual([shop.items[0].offer?.id,Number(shop.items[0].unit_price)],[customerOnly.id,88],'and the quantity offers stay out of the customer order (80 at the console plus her supervisor margin)');
   await end(customerOnly);await end(order200);
  });
  await t.test('one basket benefit per order: her gift brings its own tier, otherwise the best discount tier applies',async()=>{
   const disc=await tier(200,{discount_type:'amount',discount_value:10});
   const gift=await tier(300,{title:'هدية 300',gift_product_ids:[id(1)],get_qty:1,free_delivery:true});
   // A product with a live offer keeps the gift away, below the offer's quantity too (owner, 8 December 2026: «عرض هدية
   // السلة يضاف فقط لسلة منتجات لا تحتوي منتجات بعروض»), so the rose's quantity discounts end first.
   await db.exec('reset role');await db.query("update product_offers set active=false where kind='discount'");
   await as('marketer');const ctx=await one('select personal_order_context($1)',[team]);
   assert.deepEqual(ctx.basket_offers.map(b=>b.id),[gift.id],'the gift tier is a gift tier for the balance purchase');
   const plain=await quoteOf([{product_id:id(1),qty:1}]);
   assert.equal(plain.basket.next.id,gift.id);
   const items3=[{product_id:id(1),qty:3}];
   const q=await quoteOf(items3);
   assert.deepEqual([Number(q.discount),Number(q.delivery_discount),q.offer.id,q.basket.gifts.map(g=>g.product_id),q.items.length],[10,0,disc.id,[id(1)],1],
    'without a pick the best benefit applies (10 beats a 7 delivery) and the gift is only offered');
   const picked=await quoteOf([...items3,{basket_gift:id(1)}]);
   assert.deepEqual([Number(picked.discount),Number(picked.delivery_discount),picked.offer.id,picked.basket.chosen,picked.items.map(i=>i.offer?.role),Number(picked.total)],
    [0,7,gift.id,id(1),['basket','free'],330],'her gift brings its tier and its free delivery, and no other tier');
   await end(disc);await end(gift);
  });
 }finally{await db.close();}
});
