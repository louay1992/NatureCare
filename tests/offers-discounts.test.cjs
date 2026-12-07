// Time-limited discounts (docs/offers-variants-plan.ar.md, phase 2) on the real migration chain. The owner's rules:
// the administration bears the discount; supervisor, manager and deputy shares come from the discounted price; the
// marketer may still add her profit within the cap of the discounted price; no points and no goals on a product with an
// offer; offers work in every sales channel (marketer, administration for a marketer, direct, personal balance, captain).
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const offer=(extra={})=>({title:'خصم الشتاء',description:'على ماء الورد',kind:'discount',scope:'products',product_ids:[ROSE],
 discount_type:'percent',discount_value:20,starts_at:iso(-day),ends_at:iso(3*day),active:true,...extra});

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.catalog=async()=>c.call('Mira','select commerce_catalog()');
 c.quote=async items=>c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
 return c;
}
const product=(cat,pid)=>cat.products.find(p=>p.id===pid);


test('a percent discount reaches the marketer catalogue with the struck price, the lower profit cap and no points',async()=>{
 const c=await shop('ofcat');
 try{
  const saved=await c.saveOffer(offer());
  assert.equal(saved.status,'active');
  const cat=await c.catalog(),rose=product(cat,ROSE),oil=product(cat,OIL);
  assert.deepEqual([Number(rose.price),Number(rose.regular_price),Number(rose.max_profit)],[88,110,17.6],'20% off the administration price of 100, then the 10% margin');
  assert.equal(rose.offer.kind,'discount');assert.equal(rose.offer.title,'خصم الشتاء');
  assert.equal(rose.offer.discount_type,'percent');assert.equal(Number(rose.offer.discount_value),20);
  assert.ok(rose.offer.ends_at,'the end of the offer is shown');
  assert.equal(rose.marketer_points,0,'no points on a product with an offer');
  assert.deepEqual(rose.point_campaigns,[]);
  assert.ok(!('admin_price' in rose.offer)&&!('regular_admin_price' in rose.offer),'administration prices never reach the marketer');
  assert.deepEqual([Number(oil.price),oil.offer??null,oil.marketer_points],[55,null,10],'other products are untouched');
 }finally{await c.db.close();}
});


test('the quote prices the offer line, keeps the profit within the discounted cap and hides administration prices',async()=>{
 const c=await shop('ofquote');
 try{
  await c.saveOffer(offer());
  const q=await c.quote([{product_id:ROSE,qty:2,profit:2},{product_id:OIL,qty:1,profit:0}]);
  const rose=q.items.find(i=>i.product_id===ROSE),oil=q.items.find(i=>i.product_id===OIL);
  assert.deepEqual([Number(rose.price),Number(rose.unit_price),Number(rose.offer.regular_unit_price)],[88,90,112]);
  assert.equal(Number(q.items_total),2*90+55);
  assert.equal(Number(q.total),2*90+55+7);
  assert.equal(oil.offer??null,null);
  assert.ok(q.items.every(i=>!('admin_price' in i)&&!('regular_admin_price' in i)&&!(i.offer&&'regular_admin_price' in i.offer)));
  await assert.rejects(c.quote([{product_id:ROSE,qty:1,profit:18}]),/بسعر العرض/,'18 is above the cap of 17.6 at the offer price');
  const out=await c.quote([{product_id:ROSE,qty:1,profit:18,offer:false}]);
  assert.equal(Number(out.items[0].unit_price),128,'without the offer the regular price and cap apply');
  assert.equal(out.items[0].offer??null,null);
 }finally{await c.db.close();}
});


test('delivery credits shares from the discounted price, writes no points for the offer line, and goals leave it out',async()=>{
 const c=await shop('ofdeliver');
 try{
  await c.saveOffer(offer());
  const o=await c.place('Mira',id(31),[{product_id:ROSE,qty:2,profit:2},{product_id:OIL,qty:1,profit:0}]);
  const lines=await c.raw(`select i.product_id,i.unit_price::numeric unit,i.offer,s.admin_price::numeric admin,s.marketer_price::numeric mp,
    s.marketer_profit::numeric profit,s.manager_share::numeric manager,s.deputy_share::numeric deputy,k.marketer_points points
    from order_items i join order_price_snapshots s on s.item_id=i.id join order_item_capital k on k.item_id=i.id where i.order_id=$1 order by i.product_id`,[o]);
  const [rose,oil]=lines;
  assert.deepEqual([Number(rose.unit),Number(rose.admin),Number(rose.mp),Number(rose.profit),Number(rose.manager),Number(rose.deputy),rose.points],[90,80,88,2,1.6,0.8,0]);
  assert.equal(rose.offer.role,'discount');assert.equal(Number(rose.offer.regular_admin_price),100);assert.equal(Number(rose.offer.admin_price),80);
  assert.equal(oil.offer,null);assert.equal(oil.points,10);
  await c.deliver(o);
  const lot=await c.raw('select earned from naturecare_private.marketer_point_lots where order_id=$1',[o]);
  assert.equal(Number(lot[0].earned),10,'only the product without an offer earns points');
  const supervisor=await c.raw("select coalesce(sum(amount),0) n from naturecare_private.ledger_entries where order_id=$1 and role='supervisor'",[o]);
  assert.equal(Number(supervisor[0].n),2*8+5,'the supervisor earns her margin on the discounted price');
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric) values($1,'هدف','جائزة',10,now()-interval '1 day',now()+interval '1 day',true,'units')`,[id(70)]);
  const goal=await c.raw('select naturecare_private.goal_metric_progress(g,$1) p from marketer_sales_goals g where id=$2',[c.members.Mira,id(70)]);
  assert.equal(Number(goal[0].p.progress),1,'the two discounted pieces do not count toward the goal');
 }finally{await c.db.close();}
});


test('the best price wins among overlapping discounts; scheduled, paused and ended offers do not apply',async()=>{
 const c=await shop('ofbest');
 try{
  const category=(await c.raw('select category_id from products where id=$1',[ROSE]))[0].category_id;
  await c.saveOffer(offer({title:'عشرة على الصنف',scope:'category',category_id:category,product_ids:[],discount_type:'amount',discount_value:10}));
  await c.saveOffer(offer());
  let cat=await c.catalog();
  assert.equal(Number(product(cat,ROSE).price),88,'20% (80) beats 10 off (90)');
  assert.equal(Number(product(cat,OIL).price),44,'10 off the 50 of the oil, then the margin');
  assert.equal(product(cat,OIL).offer.title,'عشرة على الصنف');
  await c.saveOffer(offer({title:'لاحقاً',discount_value:50,starts_at:iso(day),ends_at:iso(2*day)}));
  await c.saveOffer(offer({title:'منتهٍ',discount_value:50,starts_at:iso(-3*day),ends_at:iso(-day)}));
  await c.saveOffer(offer({title:'مسودة',discount_value:50,active:false}));
  cat=await c.catalog();
  assert.equal(Number(product(cat,ROSE).price),88,'only offers in their window and switched on apply');
  const list=await c.call('admin','select admin_offers()');
  assert.deepEqual(list.offers.map(o=>[o.title,o.status]).sort(),[['خصم الشتاء','active'],['عشرة على الصنف','active'],['لاحقاً','scheduled'],['مسودة','draft'],['منتهٍ','ended']].sort());
 }finally{await c.db.close();}
});


test('limits per order and for the whole offer; a cancelled order gives its pieces back; a spent offer stops applying',async()=>{
 const c=await shop('oflimit');
 try{
  const saved=await c.saveOffer(offer({max_per_order:3,total_limit:5}));
  await assert.rejects(c.quote([{product_id:ROSE,qty:4,profit:0}]),/3 قطع/,'four pieces are above the limit of one order');
  await c.place('Mira',id(31),[{product_id:ROSE,qty:3,profit:0}]);
  await assert.rejects(c.quote([{product_id:ROSE,qty:3,profit:0}]),/بقي.*2/,'two pieces remain of the offer');
  const second=await c.place('Mira',id(32),[{product_id:ROSE,qty:2,profit:0}]);
  let cat=await c.catalog();
  assert.equal(Number(product(cat,ROSE).price),110,'a spent offer leaves the regular price');
  assert.equal(product(cat,ROSE).offer??null,null);
  await c.call('admin','select cancel_order($1,$2)',[second,'ألغى الزبون']);
  cat=await c.catalog();
  assert.equal(Number(product(cat,ROSE).price),88,'the cancelled pieces return to the offer');
  const usage=(await c.call('admin','select admin_offers()')).offers.find(o=>o.id===saved.id).usage;
  assert.deepEqual([usage.orders,usage.units,Number(usage.discount_total)],[1,3,60],'one live order of three pieces; the company bears 20 a piece');
 }finally{await c.db.close();}
});


test('every channel prices the offer: administration for a marketer, direct order, personal balance and the captain private sale',async()=>{
 const c=await shop('ofchannels');
 try{
  await c.saveOffer(offer());
  const items=JSON.stringify([{product_id:ROSE,qty:1,profit:0}]);
  const admin=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,items]);
  assert.equal(Number(admin.items[0].unit_price),88);
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:1}])]);
  assert.equal(Number(direct.items[0].unit_price),80,'a direct order sells at the discounted administration price');
  assert.equal(direct.items[0].offer.role,'discount');
  await c.raw('update commerce_settings set personal_orders_enabled=true where id');
  const personal=await c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify([{product_id:ROSE,qty:1}])]);
  assert.equal(Number(personal.items[0].unit_price),88,'the marketer buys for herself at the supervisor price of the discounted product');
  assert.equal(personal.items[0].offer.role,'discount');
  assert.ok(!('regular_admin_price' in personal.items[0].offer));
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(90),JSON.stringify([{product_id:ROSE,qty:1,profit:4}])]);
  assert.deepEqual([Number(sale.total),Number(sale.owed),Number(sale.profit)],[84,80,4],'the captain owes the discounted price and adds his profit');
  await assert.rejects(c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(91),JSON.stringify([{product_id:ROSE,qty:1,profit:17}])]),/16/,'his cap follows the discounted price');
  const line=(await c.raw('select offer from order_items where order_id=$1',[sale.order_id]))[0];
  assert.equal(line.offer.role,'discount');
 }finally{await c.db.close();}
});


test('saving checks the offer; the preview shows the margin; actions; only the administration manages offers; changes are audited',async()=>{
 const c=await shop('ofadmin');
 try{
  for(const [bad,msg] of [[{title:''},/العنوان/],[{discount_value:95},/النسبة/],[{discount_type:'amount',discount_value:100},/أقل من سعر/],
   [{ends_at:iso(-2*day)},/النهاية/],[{product_ids:[]},/منتج/],[{kind:'basket'},/نوع/],[{max_per_order:0},/الحد/]])
   await assert.rejects(c.saveOffer(offer(bad)),msg);
  const preview=await c.call('admin','select admin_offer_preview($1::jsonb)',[JSON.stringify(offer({discount_value:70}))]);
  const row=preview.products.find(p=>p.product_id===ROSE);
  assert.deepEqual([Number(row.regular_price),Number(row.price),Number(row.cost),row.below_cost],[100,30,40,true],'70% off sells the rose below its cost of 40');
  const saved=await c.saveOffer(offer({active:false}));
  assert.equal(saved.status,'draft');
  assert.equal((await c.call('admin','select admin_offer_action($1,$2)',[saved.id,'activate'])).status,'active');
  assert.equal((await c.call('admin','select admin_offer_action($1,$2)',[saved.id,'pause'])).status,'draft');
  const copy=await c.call('admin','select admin_offer_action($1,$2)',[saved.id,'duplicate']);
  assert.notEqual(copy.id,saved.id);assert.equal(copy.status,'draft');
  assert.equal((await c.call('admin','select admin_offer_action($1,$2)',[saved.id,'end'])).status,'ended');
  await c.call('admin','select admin_offer_action($1,$2)',[copy.id,'delete']);
  assert.equal((await c.call('admin','select admin_offers()')).offers.some(o=>o.id===copy.id),false,'an unused offer can be deleted');
  const used=await c.saveOffer(offer());
  await c.place('Mira',id(31),[{product_id:ROSE,qty:1,profit:0}]);
  await assert.rejects(c.call('admin','select admin_offer_action($1,$2)',[used.id,'delete']),/استُخدم/,'an offer on an order is ended, never deleted');
  await assert.rejects(c.call('Mira','select admin_save_offer(null,$1::jsonb)',[JSON.stringify(offer())]),/غير مسموح/);
  await assert.rejects(c.call('Mira','select admin_offers()'),/غير مسموح/);
  assert.ok(await c.count("select count(*) n from commerce_audit_log where entity_kind='product_offers'")>=4);
 }finally{await c.db.close();}
});
