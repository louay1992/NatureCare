// The order discount and free delivery of a basket tier on customer orders (owner, 7 December 2026; stage C2 of
// docs/offers-basket.ar.md). The owner's rules: a basket tier may take a discount off the order or waive its delivery in
// customer orders as in the balance purchase; the threshold counts the console prices of the lines without another offer;
// the company bears both: the customer pays less, so the captain collects less, but the captain's wage (the delivery fee)
// and every share of the team stay as they were.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const tier=(title,min,extra={})=>({title,kind:'basket',min_total:min,channels:['customer'],starts_at:iso(-day),active:true,...extra});
const money=v=>v===null||v===undefined?v:Number(v);

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.quote=items=>c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
 c.submit2=async(key,items)=>{
  const q=await c.call('Mira','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify(items),'{}']);
  return c.call('Mira','select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key,q.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1',note:''}),JSON.stringify(items),'{}']);};
 c.money=async o=>{const r=(await c.raw('select * from orders where id=$1',[o]))[0];
  return {items:money(r.items_total),fee:money(r.delivery_fee),discount:money(r.discount),delivery:money(r.delivery_discount),total:money(r.total),
   owed:money(r.owed_amount),offer:r.offer?.id??null};};
 return c;
}
const benefit=q=>[money(q.items_total),money(q.delivery_fee),money(q.discount),money(q.delivery_discount),money(q.total),q.offer?.id??null];

test('the quote takes the customer tier with the largest benefit, counted at console prices',async()=>{
 const c=await shop('oddquote');
 try{
  await c.saveOffer(tier('توصيل 300',300,{free_delivery:true}));
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const five=await c.quote([{product_id:ROSE,qty:5,profit:2}]);
  assert.deepEqual(benefit(five),[560,7,50,7,510,ten.id],'500 at console prices reaches both tiers: 10% (50) and the delivery (7) beat the delivery alone');
 }finally{await c.db.close();}
});

test('the quote names the next tier and keeps the lines with another offer out of the threshold',async()=>{
 const c=await shop('oddnext');
 try{
  const ship=await c.saveOffer(tier('توصيل 300',300,{free_delivery:true}));
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const three=await c.quote([{product_id:ROSE,qty:3,profit:2},{product_id:OIL,qty:4,profit:0}]);
  // Three roses at 112 and four discounted oils at 49.50, each rounded to 50 before multiplication.
  assert.equal(Number(three.items.find(row=>row.product_id===OIL).unit_price),50);
  assert.deepEqual(benefit(three),[536,7,0,7,536,ship.id],'the discounted oil stays out of the threshold: 300 reaches the delivery tier only');
  assert.deepEqual([three.offer_next.id,Number(three.offer_next.missing),three.offer_next.discount_type,Number(three.offer_next.discount_value),three.offer_next.free_delivery],
   [ten.id,100,'percent',10,true],'the next tier and what is missing to reach it');
 }finally{await c.db.close();}
});

test('below every customer tier the order pays everything, and a balance tier never applies to it',async()=>{
 const c=await shop('oddbelow');
 try{
  const ship=await c.saveOffer(tier('توصيل 300',300,{free_delivery:true}));
  await c.saveOffer(tier('رصيد 100',100,{discount_type:'amount',discount_value:30,channels:['personal']}));
  const two=await c.quote([{product_id:ROSE,qty:2,profit:2}]);
  assert.deepEqual(benefit(two),[224,7,0,0,231,null]);
  assert.deepEqual([two.offer_next.id,Number(two.offer_next.missing)],[ship.id,100]);
  const v2=await c.call('Mira','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3,profit:2}]),'{}']);
  assert.deepEqual(benefit(v2),[336,7,0,7,336,ship.id],'the checkout quote waives the delivery too');
 }finally{await c.db.close();}
});

test('a tier with a gift takes its discount on the lines it counted; without a pick the largest benefit wins',async()=>{
 const c=await shop('oddgift');
 try{
  const gift=await c.saveOffer(tier('هدية 300',300,{gift_product_id:OIL,get_qty:1,discount_type:'amount',discount_value:15}));
  await c.saveOffer(tier('توصيل 300',300,{free_delivery:true}));
  const picked=await c.quote([{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  assert.deepEqual(benefit(picked),[330,7,15,0,322,gift.id],'the gift she picks binds the order to its tier and its discount');
  assert.equal(picked.items.at(-1).offer.role,'free');
  const none=await c.quote([{product_id:ROSE,qty:3,profit:0}]);
  assert.deepEqual(benefit(none),[330,7,15,0,322,gift.id],'without a pick 15 off beats a delivery of 7');
 }finally{await c.db.close();}
});

test('the company bears the discount: the customer pays less, the captain owes less, his wage and the shares stay',async()=>{
 const c=await shop('oddpay');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const o=await c.submit2(id(601),[{product_id:ROSE,qty:5,profit:2}]);
  assert.deepEqual(await c.money(o),{items:560,fee:7,discount:50,delivery:7,total:510,owed:null,offer:ten.id},'the order keeps its discount and pays 510');
  const plain=await c.submit2(id(602),[{product_id:ROSE,qty:2,profit:2}]);
  assert.deepEqual(await c.money(plain),{items:224,fee:7,discount:0,delivery:0,total:231,owed:null,offer:null});
  await c.deliver(o);await c.deliver(plain);
  assert.equal((await c.money(o)).owed,503,'he collects 510, keeps his wage of 7 that the company pays, and owes 503');
  assert.equal((await c.money(plain)).owed,224);
  const b=(await c.raw('select * from captain_balances where captain_id=$1',[id(2)]))[0];
  assert.deepEqual([money(b.balance),money(b.fees_total)],[727,14],'his wage stays the delivery fee of both orders');
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',5],['manager',10],['marketer',10],['supervisor',50]],'every share is the one without the offer');
  const custody=await c.raw("select sum(amount)::float8 n from naturecare_private.custody_entries where order_id=$1",[o]);
  assert.equal(custody[0].n,503,'custody follows what he owes');
 }finally{await c.db.close();}
});

test('the order details take the offer off the company net, and the offer counts the order',async()=>{
 const c=await shop('odddetail');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const o=await c.submit2(id(641),[{product_id:ROSE,qty:4,profit:2}]);
  const plain=await c.submit2(id(642),[{product_id:ROSE,qty:2,profit:2}]);
  const details=await c.call('admin','select admin_order_details($1)',[o]);
  assert.deepEqual([Number(details.offer.discount),Number(details.offer.delivery_discount),details.offer.label,Number(details.breakdown.offer_discount)],[40,7,'خصم 400',47]);
  const before=await c.call('admin','select admin_order_details($1)',[plain]);
  assert.equal(before.offer,undefined,'an order without a tier shows no offer');
  assert.equal(Number(details.breakdown.company_net),Number(before.breakdown.company_net)*2-47,'the discount and the waived delivery come off the company net only');
  const row=(await c.call('admin','select admin_offers()')).offers.find(r=>r.id===ten.id);
  assert.deepEqual([row.usage.orders,Number(row.usage.discount_total)],[1,47],'the offer counts the order and what it took off');
 }finally{await c.db.close();}
});

test('a return refunds the pieces net of their part of the discount, and the captain keeps his wage',async()=>{
 const c=await shop('oddback');
 try{
  await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const o=await c.submit2(id(611),[{product_id:ROSE,qty:5,profit:2}]);
  await c.deliver(o);
  const item=(await c.raw('select id from order_items where order_id=$1',[o]))[0].id;
  const back=async(key,qty)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify([{item_id:item,qty}]),'مرتجع',true]);};
  const first=await back(id(612),2);
  assert.deepEqual([Number(first.refund),Number(first.owed_reduction)],[204,204],'two of five pieces: 224 less their 20 of the discount, refunded by the captain');
  assert.equal((await c.money(o)).owed,299);
  const rest=await back(id(613),3);
  assert.deepEqual([Number(rest.refund),Number(rest.owed_reduction),rest.all_returned],[306,306,true],'the rest refunds what the customer paid for it');
  assert.equal((await c.money(o)).owed,-7,'he refunded every piece and the company still owes him his wage');
 }finally{await c.db.close();}
});

test('an edit keeps the offer while the order reaches its threshold and drops it below; it never adds one',async()=>{
 const c=await shop('oddedit');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  await c.saveOffer(tier('توصيل 300',300,{free_delivery:true}));
  const o=await c.submit2(id(621),[{product_id:ROSE,qty:5,profit:2}]);
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify(items),null]);
  await edit([{product_id:ROSE,qty:4}]);
  assert.deepEqual(await c.money(o),{items:448,fee:7,discount:40,delivery:7,total:408,owed:null,offer:ten.id},'400 still reaches the tier: 10% of 400');
  await edit([{product_id:ROSE,qty:3}]);
  assert.deepEqual(await c.money(o),{items:336,fee:7,discount:0,delivery:0,total:343,owed:null,offer:null},'below its threshold the offer lapses, and no other tier joins');
  await edit([{product_id:ROSE,qty:5}]);
  assert.deepEqual(await c.money(o),{items:560,fee:7,discount:0,delivery:0,total:567,owed:null,offer:null},'an edit never adds an offer');
 }finally{await c.db.close();}
});

test('the administration orders take the order discount, and the direct order owes its products less the offer',async()=>{
 const c=await shop('oddadmin');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
  const items=JSON.stringify([{product_id:ROSE,qty:5,profit:0}]);
  const q=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,items]);
  assert.deepEqual(benefit(q),[550,7,50,7,500,ten.id],'ordering for a marketer');
  const placed=await c.call('admin','select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[id(631),q.revision,c.members.Mira,c.province,c.area,customer,items]);
  assert.deepEqual(await c.money(placed),{items:550,fee:7,discount:50,delivery:7,total:500,owed:null,offer:ten.id});
  const direct=JSON.stringify([{product_id:ROSE,qty:4}]);
  const dq=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,direct]);
  assert.deepEqual(benefit(dq),[400,7,40,7,360,ten.id],'the direct order at console prices');
  const d=await c.call('admin','select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(632),dq.revision,c.province,c.area,customer,direct]);
  await c.deliver(d);
  assert.deepEqual(await c.money(d),{items:400,fee:7,discount:40,delivery:7,total:360,owed:353,offer:ten.id});
 }finally{await c.db.close();}
});

test('the captain private sale takes the order discount off what the customer pays and what he owes, never his profit',async()=>{
 const c=await shop('oddsale');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(633),JSON.stringify([{product_id:ROSE,qty:5,profit:4}])]);
  assert.deepEqual([Number(sale.total),Number(sale.owed),Number(sale.profit),Number(sale.discount),sale.offer.id],[470,450,20,50,ten.id]);
  assert.deepEqual(await c.money(sale.order_id),{items:520,fee:0,discount:50,delivery:0,total:470,owed:null,offer:ten.id});
  await c.call('cap1','select deliver_order($1,null)',[sale.order_id]);
  assert.equal((await c.money(sale.order_id)).owed,450);
  const cat=await c.call('cap1','select captain_catalog(null)');
  assert.deepEqual(cat.order_offers.map(o=>[o.id,Number(o.min_total),o.discount_type,Number(o.discount_value),o.free_delivery]),[[ten.id,400,'percent',10,true]],
   'his catalogue lists the order tiers');
 }finally{await c.db.close();}
});

test('the console saves a customer tier with a discount; a quantity discount stays for the balance; the catalogue lists the tiers',async()=>{
 const c=await shop('oddsave');
 try{
  const both=await c.saveOffer(tier('خصم للجميع',400,{discount_type:'amount',discount_value:25,channels:['customer','personal']}));
  assert.deepEqual(both.channels,['customer','personal']);
  await assert.rejects(c.saveOffer({title:'كمية',kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'amount',discount_value:5,min_qty:3,starts_at:iso(-day),active:true}),
   /الشراء من الرصيد/,'a discount from a quantity is still for the balance channel');
  await c.saveOffer(tier('رصيد فقط',100,{free_delivery:true,channels:['personal']}));
  const cat=await c.call('Mira','select commerce_catalog()');
  assert.deepEqual(cat.order_offers.map(o=>[o.id,Number(o.min_total),o.discount_type,Number(o.discount_value),o.free_delivery]),[[both.id,400,'amount',25,false]],
   'the catalogue lists the order tiers of the customer channel only');
  assert.ok(cat.order_offers.every(o=>!('price' in o)&&!('cost' in o)));
 }finally{await c.db.close();}
});

test('a shipping order takes the order discount but pays the shipping company its fee',async()=>{
 const c=await shop('oddship');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  await c.as('admin');
  const carrier=await c.one('select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',remit_days:5})]);
  const far=await c.save('area',null,{name:'Qudsaya',province_id:c.province,delivery_fee:15});
  assert.equal(await c.one('select admin_set_fulfillment($1,$2,$3,$4,$5)',[null,[far],'shipping',carrier,id(2)]),1);
  const q=await c.call('Mira','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,far,JSON.stringify([{product_id:ROSE,qty:5,profit:2}]),'{}']);
  assert.equal(q.fulfillment,'shipping');
  assert.deepEqual([Number(q.discount),Number(q.delivery_discount),q.offer.id],[50,0,ten.id],'10% off; the shipping fee is not the captain\'s delivery');
  assert.equal(Number(q.total),560+Number(q.delivery_fee)+Number(q.collection_fee||0)-50,'the customer pays the products less the discount, the shipping fee and any collection fee');
 }finally{await c.db.close();}
});

test('a price change on a discounted order moves the products and keeps the offer that the customer still gets',async()=>{
 const c=await shop('oddprice');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const o=await c.submit2(id(631),[{product_id:ROSE,qty:5,profit:2}]);
  const asked=await c.call('cap1',"select request_price_change($1,505,'الزبون اتفق على أقل')",[o]);
  await c.call('admin','select decide_price_request($1,true,null)',[asked]);
  assert.deepEqual(await c.money(o),{items:555,fee:7,discount:50,delivery:7,total:505,owed:null,offer:ten.id},'the 5 come off the products and her profit; the offer stays as it was');
  await c.deliver(o);
  assert.equal((await c.money(o)).owed,498,'he collects 505 and keeps his wage of 7');
 }finally{await c.db.close();}
});

test('her order history shows the offer the order took',async()=>{
 const c=await shop('oddhistory');
 try{
  const ten=await c.saveOffer(tier('خصم 400',400,{discount_type:'percent',discount_value:10,free_delivery:true}));
  const o=await c.submit2(id(641),[{product_id:ROSE,qty:5,profit:2}]);
  const mine=(await c.call('Mira','select marketer_order_history()')).find(x=>x.id===o);
  assert.deepEqual([Number(mine.discount),Number(mine.delivery_discount),mine.offer.id,mine.offer.label,Number(mine.total)],[50,7,ten.id,'خصم 400',510]);
 }finally{await c.db.close();}
});
