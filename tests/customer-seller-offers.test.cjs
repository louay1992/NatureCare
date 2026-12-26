// Her own offers on a customer's order (docs/customer-app-plan.ar.md §5.2.1, ق16–ق20; phase 3): what her store shows is
// what the customer pays, out of her profit.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1);

test('seller offers | her discount lowers the customer price out of her profit, as her store shows it',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const s=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,
  offers:[{id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:3,ends_at:null}]}),s.draft_revision]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 assert.equal((await call(ahmad,'select customer_store($1)',[codes.sara])).offers[0].offer_price,112);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:ROSE,qty:2}]),'{}']);
 assert.deepEqual(q.lines.map(l=>[l.unit_price,l.regular_unit_price,l.line_total,l.offer?.kind]),[[112,115,224,'seller_discount']]);
});

// Sara publishes her offers; Ahmad is linked to her store. Rose: team price 110, her profit 5, her customers pay 115.
async function offered(t,offers,{profits={}}={}){
 const s=await shop(t);
 for(const [p,v] of Object.entries(profits))await s.c.call('Sara','select marketer_save_profit($1,$2)',[p,v]);
 const draft=await s.c.call('Sara','select showcase_open()');
 await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,offers}),draft.draft_revision]);
 await s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=items=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),'{}']);
 const submit=(n,q)=>s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000d'+String(n).padStart(3,'0'),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);
 return {...s,ahmad,quote,submit};
}
const linesOf=(c,o)=>c.raw(`select i.product_id,i.qty,i.unit_price::float8 unit_price,s.marketer_price::float8 price,s.marketer_profit::float8 profit,
 k.marketer_points::int points,i.offer->>'role' role from order_items i join order_price_snapshots s on s.item_id=i.id
 join order_item_capital k on k.item_id=i.id where i.order_id=$1 order by i.unit_price desc`,[o]);

test('seller offers | the order keeps the profit her discount leaves her, and her points',async t=>{
 const {c,quote,submit}=await offered(t,[{id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:3,ends_at:null}]);
 const done=await submit(1,await quote([{product_id:ROSE,qty:2}]));
 assert.equal(done.order.total,231);
 assert.deepEqual(await linesOf(c,done.order.id),[{product_id:ROSE,qty:2,unit_price:112,price:110,profit:2,points:5,role:null}]);
});

// A07 in numbers: Rose at the administration's 100,000 is 110,000 for Sara's team, and her profit on it is 15,000; Oil
// at 18,181.82 is 20,000 for her team: the gift costs her 20,000.
const bigPrices=async c=>{
 await c.raw('update products set price=100000 where id=$1',[ROSE]);
 await c.raw('update products set price=18181.82 where id=$1',[id(4)]);
};

test('seller offers | a gift dearer than her profit on the paid pieces never reaches her customer (the owner, 17 December 2026)',async t=>{
 const s=await shop(t);
 await bigPrices(s.c);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,15000]);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[id(4),1000]);
 const draft=await s.c.call('Sara','select showcase_open()');
 await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,
  offers:[{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:1,gift_product_id:id(4),ends_at:null}]}),draft.draft_revision]);
 await s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const q=await s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:ROSE,qty:1}]),'{}']);
 // One rose leaves her 15,000; the oil costs 20,000: the gift is kept back, and the rose sells alone at her price.
 assert.equal(q.status,'ok');
 assert.deepEqual(q.lines.map(l=>[l.product_id,l.qty,l.unit_price,l.free??false]),[[ROSE,1,125000,false]]);
 assert.equal((await s.c.call('Sara','select showcase_open()')).offer_checks[0].status,'gift_over_profit');
});

test('seller offers | a gift her order covers: the free piece is its own line, its price comes out of her profit, no points, stock for both',async t=>{
 const s=await shop(t);
 await bigPrices(s.c);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,15000]);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[id(4),1000]);
 const draft=await s.c.call('Sara','select showcase_open()');
 await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,
  offers:[{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:id(4),ends_at:null}]}),draft.draft_revision]);
 await s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const q=await s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:ROSE,qty:2}]),'{}']);
 assert.deepEqual(q.lines.map(l=>[l.product_id,l.qty,l.unit_price,l.free??false,l.offer.kind]),
  [[ROSE,2,125000,false,'seller_gift'],[id(4),1,0,true,'seller_gift']]);
 assert.equal(q.lines[1].regular_unit_price,20000);
 assert.equal(q.total,250007);
 const done=await s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000d101',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);
 assert.equal(done.status,'ok');
 assert.deepEqual(await linesOf(s.c,done.order.id),[
  {product_id:ROSE,qty:2,unit_price:125000,price:110000,profit:15000,points:5,role:null},
  {product_id:id(4),qty:1,unit_price:0,price:20000,profit:-20000,points:0,role:'free'}]);
 const before=Object.fromEntries((await s.c.raw('select product_id,qty from stock')).map(r=>[r.product_id,r.qty]));
 await s.c.deliver(done.order.id);
 const after=Object.fromEntries((await s.c.raw('select product_id,qty from stock')).map(r=>[r.product_id,r.qty]));
 assert.deepEqual([before[ROSE]-after[ROSE],before[id(4)]-after[id(4)]],[2,1]);
 assert.equal(await s.c.balance('Sara'),10000);
});

test('seller offers | an offer that falls over her profit before the customer confirms is withdrawn: she is shown the new quote, no order is written',async t=>{
 const s=await shop(t);
 await bigPrices(s.c);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,15000]);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[id(4),1000]);
 const draft=await s.c.call('Sara','select showcase_open()');
 await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,
  offers:[{id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:id(4),ends_at:null}]}),draft.draft_revision]);
 const publish=async()=>s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 await publish();
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=()=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:ROSE,qty:2}]),'{}']);
 const submit=(n,q)=>s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000d2'+n,q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);
 const q=await quote();
 assert.equal(q.lines.length,2,'two roses and the free oil');
 // Her profit falls to 5,000 before Ahmad confirms: two roses leave her 10,000, the oil costs 20,000; the gift is withdrawn.
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,5000]);
 const changed=await submit('01',q);
 assert.equal(changed.status,'changed');
 assert.deepEqual(changed.after.lines.map(l=>[l.product_id,l.qty,l.free??false]),[[ROSE,2,false]]);
 assert.equal(await s.c.count('select count(*) n from orders'),0);
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,15000]);
 const done=await submit('02',await quote());
 assert.equal(done.status,'ok');
 await assert.rejects(s.c.call('cap1','select request_price_change($1,$2,$3)',[done.order.id,200000,'خصم للزبون']),/أكّده الزبون/);
});

test('seller offers | her discount and NatureCare\'s add up on one product, never below her own price',async t=>{
 const {c,quote,submit}=await offered(t,[{id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:3,ends_at:null}]);
 // NatureCare's 20% takes Rose's team price from 110 to 88; Sara's 3 comes out of her 5.
 await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الورد',description:'',kind:'discount',
  scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:20,starts_at:new Date(Date.now()-86400000).toISOString(),
  ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
 const q=await quote([{product_id:ROSE,qty:1}]);
 const [line]=q.lines;
 assert.deepEqual([line.unit_price,line.regular_unit_price,line.offer.kind,line.company_offer.title],[90,115,'seller_discount','خصم الورد']);
 const done=await submit(301,q);
 const [saved]=await linesOf(c,done.order.id);
 assert.deepEqual([saved.unit_price,saved.price,saved.profit],[90,88,2]);
});

test('seller offers | a 3+1 her profit on the paid pieces cannot cover is never offered; a gift within it is delivered and returned whole',async t=>{
 const s=await shop(t);
 await bigPrices(s.c);
 for(const [p,v] of [[ROSE,15000],[id(4),4000]])await s.c.call('Sara','select marketer_save_profit($1,$2)',[p,v]);
 const draft=await s.c.call('Sara','select showcase_open()');
 await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,
  offers:[{id:'oil-3-1',kind:'bundle',product_id:id(4),buy_qty:3,ends_at:null},
   {id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:2,gift_product_id:id(4),ends_at:null}]}),draft.draft_revision]);
 await s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 // Three oils leave her 12,000 against the free oil's 20,000: the 3+1 is kept back.
 assert.deepEqual((await s.c.call('Sara','select showcase_open()')).offer_checks.map(c=>[c.id,c.status]),[['oil-3-1','free_over_profit'],['rose-gift','ok']]);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=items=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),'{}']);
 assert.deepEqual((await quote([{product_id:id(4),qty:3}])).lines.map(l=>[l.product_id,l.qty,l.free??false]),[[id(4),3,false]]);
 const q=await quote([{product_id:ROSE,qty:2}]);
 assert.deepEqual(q.lines.map(l=>[l.product_id,l.qty,l.unit_price]),[[ROSE,2,125000],[id(4),1,0]]);
 const done=await s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000d401',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);
 await s.c.deliver(done.order.id);
 assert.equal(await s.c.balance('Sara'),10000);
 await s.c.giveBack(done.order.id);
 assert.equal(await s.c.balance('Sara'),0);
});
