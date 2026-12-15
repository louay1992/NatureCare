// Whole-lira pricing is the price a marketer actually pays per unit, not a
// display format. The administration base and her own profit may have cents.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {priceDatabase}=require('./supervisor-price-plan-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');

test('whole team prices | one rounding before quantity across channels, offers and settlement',async t=>{
 const db=await priceDatabase(t);
 const c=await company('priceu',db,{availability:true});
 const {priceAt}=await import('../apps/marketer/src/live/supervisor/pricing.ts');
 const {call,raw}=c;
 const team=c.teams.A,oil=id(4),rose=id(1);
 let n=50000;
 const key=()=>id(n++);
 await c.marketer('Mira',key(),key(),'Mira','0900000401',team,'sup');
 await c.marketer('Raya',key(),key(),'Raya','0900000402',team,'sup');
 const d=await call('sup','select supervisor_deputy_promote($1,$2,20)',[key(),c.members.Raya]);
 await raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[d.id]);
 await raw('update commerce_settings set personal_orders_enabled=true where id');
 const item=(doc,pid)=>doc.products.find(x=>x.id===pid);
 const book=()=>call('sup','select supervisor_pricing_book($1)',[team]);
 const preview=async plan=>call('sup','select supervisor_price_plan($1,$2,$3)',[team,plan,(await book()).revision]);
 const apply=async plan=>call('sup','select supervisor_price_apply($1,$2,$3)',[team,plan,(await preview(plan)).revision]);
 const rate=rate=>apply({kind:'percent',rate,category:null});
 const cart=(product_id,qty=1,profit=0)=>[{product_id,qty,profit}];
 const quote=(items,role='Mira')=>call(role,role==='sup'?'select supervisor_quote_sale($1,$2,$3)':'select commerce_quote_order($1,$2,$3)',
  [c.province,c.area,JSON.stringify(items)]);
 const personal=(pid,role='Mira')=>call(role,'select personal_order_quote($1,$2,$3)',[team,c.area,JSON.stringify(cart(pid))]);
 const catalog=(who='Mira')=>call(who,who==='sup'?'select supervisor_storefront_catalog()':'select commerce_catalog()');
 const promo=rule=>call('admin','select admin_save_offer(null,$1)',[{title:'تجربة عرض',active:true,starts_at:new Date(Date.now()-86400000).toISOString(),...rule}]);
 const category=item(await book(),oil).category_id;
 const add=async price=>{
  const pid=key();
  await raw(`insert into products(id,name,price,cost,category_id,active,app_published,marketer_profit_cap)
   values($1,$2,$3,0,$4,true,true,20)`,[pid,'Product '+n,price,category]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,80)',[id(3),pid]);
  return pid;
 };
 const split=async oid=>(await raw(`select i.id,i.qty,i.unit_price::float8 sold,s.admin_price::float8 base,s.marketer_price::float8 team,
   s.marketer_profit::float8 profit,s.supervisor_margin::float8 margin,s.team_deputy_share::float8 deputy,
   s.supervisor_net_share::float8 net from order_items i join order_price_snapshots s on s.item_id=i.id
   where i.order_id=$1 order by i.unit_price desc`,[oid]));
 const balance=async oid=>Object.fromEntries((await raw(`select role,sum(amount)::float8 amount
   from naturecare_private.ledger_entries where order_id=$1 and role in ('supervisor','team_deputy','marketer')
   group by role`,[oid])).map(x=>[x.role,x.amount]));

 await t.test('55.50 becomes 56 for a 50-unit base, then the personal amount, quantity and shares use that unit',async()=>{
  const plan={kind:'percent',rate:11,category:null};
  assert.equal((await preview(plan)).rows.find(x=>x.id===oil).after,56);
  assert.equal(item(await apply(plan),oil).before,56);
  const items=cart(oil,3,2.25),q=await quote(items);
  assert.deepEqual([q.items[0].price,q.items[0].unit_price,q.items_total,q.total],[56,58.25,174.75,181.75]);
  assert.equal(item(await catalog(),oil).price,56);
  assert.equal((await personal(oil)).items[0].unit_price,56);
  assert.equal((await personal(oil,'sup')).items[0].unit_price,50);
  const o=await c.place('Mira',key(),items);
  const [line]=await split(o);
  assert.deepEqual(line,{id:line.id,qty:3,sold:58.25,base:50,team:56,profit:2.25,margin:11,deputy:1.2,net:4.8});
  const cap=await call('cap1','select captain_catalog($1)',[o]);
  assert.deepEqual([item(cap,oil).marketer.price,item(cap,oil).marketer.max_profit],[56,11.2]);
  await c.deliver(o);
  assert.deepEqual(await balance(o),{supervisor:14.4,team_deputy:3.6,marketer:6.75});
  await rate(10);
  const ctx=await call('admin','select order_return_context($1)',[o]);
  await call('admin','select order_return_submit($1,$2,$3,$4,$5,true)',
   [key(),o,ctx.revision,JSON.stringify([{item_id:line.id,qty:1}]),'إرجاع قطعة']);
  assert.deepEqual(await balance(o),{supervisor:9.6,team_deputy:2.4,marketer:4.5});
  assert.deepEqual((await split(o))[0],line);
 });

 await t.test('55.495 rounds once to 55 and an exact complementary amount can yield 56',async()=>{
  const p=await add(50.45);
  assert.equal(priceAt(50.45,10),55);
  assert.equal(item(await book(),p).before,55);
  assert.equal((await quote(cart(p))).items[0].price,55);
  assert.equal((await quote(cart(p),'sup')).items[0].price,50.45);
  assert.equal((await personal(p)).items[0].unit_price,55);
  await assert.rejects(preview({kind:'amount',product:p,amount:5}),/صحيحاً/);
  const adjusted=await apply({kind:'amount',product:p,amount:5.55});
  assert.equal(item(adjusted,p).before,56);
  assert.equal((await quote(cart(p))).items[0].price,56);
  const fast=await add(1750);
  const price=await apply({kind:'strategy',strategy:'fast',category:null,coreOnly:true});
  assert.deepEqual([item(price,fast).margin,item(price,fast).before],[6.5,1864]);
  const o=await c.place('Mira',key(),cart(fast,2));
  const [snap]=await split(o);
  assert.deepEqual([snap.margin,snap.team,snap.net,snap.deputy],[6.5,1864,91.2,22.8]);
 });

 await t.test('a discounted administration amount keeps cents while the resulting team unit and cap are shared',async()=>{
  await rate(11);
  const p=await add(100.45);
  await promo({kind:'discount',scope:'products',product_ids:[p],discount_type:'percent',discount_value:25,channels:['customer','personal']});
  const buyer=item(await catalog(),p),own=item(await catalog('sup'),p);
  assert.deepEqual([buyer.regular_price,buyer.price,buyer.max_profit],[111,84,16.8]);
  assert.deepEqual([own.regular_price,own.price],[100.45,75.34]);
  assert.deepEqual([(await personal(p)).items[0].unit_price,(await personal(p,'sup')).items[0].unit_price],[84,75.34]);
  const balanceCard=item(await call('Mira','select personal_order_context($1)',[team]),p);
  assert.deepEqual([balanceCard.price,balanceCard.regular_price],[84,111]);
  await assert.rejects(quote(cart(p,1,16.81)),/السقف/);
  const q=await quote(cart(p,2,16.8));
  assert.deepEqual([q.items[0].price,q.items[0].unit_price,q.items_total],[84,100.8,201.6]);
  const o=await c.place('Mira',key(),cart(p,2,16.8));
  const cap=item(await call('cap1','select captain_catalog($1)',[o]),p);
  assert.deepEqual([cap.marketer.price,cap.marketer.regular_price,cap.admin_price],[84,111,75.34]);
  const [snap]=await split(o);
  assert.deepEqual([snap.base,snap.team,snap.net,snap.deputy],[75.34,84,6.93,1.73]);
 });

 await t.test('an offer on the third piece uses the original administration price, never a second discount on the rounded team price',async()=>{
  const p=await add(51);
  await promo({kind:'multibuy',scope:'products',product_ids:[p],buy_qty:2,get_qty:1,discount_value:50});
  const member=item(await catalog(),p),own=item(await catalog('sup'),p);
  assert.deepEqual([member.price,member.deal_offer.team_price],[57,28]);
  assert.equal('team_price' in own.deal_offer,false);
  const items=cart(p,3,1),q=await quote(items),mine=await quote(items,'sup');
  assert.deepEqual(q.items.map(x=>[x.qty,x.price,x.unit_price]),[[2,57,58],[1,28,29]]);
  assert.deepEqual(mine.items.map(x=>[x.qty,x.price]),[[2,51],[1,25.5]]);
  assert.equal(q.items_total,145);
  const o=await c.place('Mira',key(),items);
  assert.deepEqual((await split(o)).map(x=>[x.base,x.team]),[[51,57],[25.5,28]]);
 });

 await t.test('every paid part of a bundle matches its quote and its underlying fractional administration share',async()=>{
  const a=await add(53),b=await add(47);
  await promo({kind:'combo',parts:[{product_id:a,qty:1},{product_id:b,qty:1}],bundle_price:81});
  const pack=(await catalog()).combos[0],items=[...cart(a),...cart(b)];
  const member=await quote(items),own=await quote(items,'sup');
  assert.equal(own.items_total,81);
  assert.equal(pack.price,member.items_total);
  assert.equal(pack.price,pack.parts.reduce((n,x)=>n+x.price*x.qty,0));
  for(const entry of own.items){
   const line=member.items.find(x=>x.product_id===entry.product_id);
   assert.equal(line.price,priceAt(entry.price,11));
   assert.equal(line.price,pack.parts.find(x=>x.product_id===entry.product_id).price);
  }
 });

 await t.test('rounding to less than the administration base blocks a sale, including a discounted piece',async()=>{
  const p=await add(1.1),promoProduct=await add(11);
  assert.equal(item(await book(),p).before,null);
  assert.equal(item(await catalog(),p),undefined);
  await assert.rejects(quote(cart(p)));
  assert.equal((await quote(cart(p),'sup')).items[0].price,1.1);
  await promo({kind:'discount',scope:'products',product_ids:[promoProduct],discount_type:'percent',discount_value:90});
  assert.equal(item(await catalog(),promoProduct),undefined);
  await assert.rejects(quote(cart(promoProduct)),/التقريب/);
  assert.equal((await quote(cart(promoProduct),'sup')).items[0].price,1.1);
  await c.as('admin');
  await c.save('limits',null,{min:0,max:15});
  await assert.rejects(preview({kind:'percent',rate:0,category:null}),/التقريب/);
 });
});
