// NatureCare's other offers in the customer app (docs/customer-app-plan.ar.md, phase 3: «عروض الإدارة الأخرى على قناة
// الزبون»). A free piece (1+1), a gift, a third at a lower price and free delivery with a product reach her store as they
// reach the sellers' orders: shown on the product, and applied by the quote. Her seller may hide one from her store (ق18):
// that hides its badge only, never a price.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

async function linked(t){
 const s=await shop(t);
 // Sara publishes the oil too, so both products are in her store.
 await s.c.call('Sara','select marketer_save_profit($1,$2)',[OIL,5]);
 await s.publish('Sara','معرض سارة');
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const store=()=>s.call(ahmad,'select customer_store($1)',[s.codes.sara]);
 const quote=(items)=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),'{}']);
 const offer=d=>s.c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({starts_at:iso(-day),active:true,...d})]);
 const hide=async ids=>{
  const draft=(await s.c.call('Sara','select showcase_open()')).draft;
  await s.c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft,hidden_offers:ids}),(await s.c.call('Sara','select showcase_open()')).draft_revision]);
  await s.c.call('Sara','select showcase_publish($1)',[(await s.c.call('Sara','select showcase_open()')).draft_revision]);
 };
 return {...s,ahmad,store,quote,offer,hide};
}

test('customer company offers | the store names NatureCare\'s other offers on each product, with no internal number',async t=>{
 const {store,offer,hide,quote}=await linked(t);
 const bundle=await offer({title:'1+1 الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1});
 const free=await offer({title:'توصيل مجاني مع الورد',kind:'delivery',scope:'products',product_ids:[ROSE]});
 const third=await offer({title:'الثالثة بنصف السعر',kind:'multibuy',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,discount_value:50});
 const deals=async()=>Object.fromEntries((await store()).products.map(p=>[p.id,p.deals]));
 const shown=await deals();
 assert.deepEqual(shown[ROSE],[
  {id:bundle.id,kind:'bundle',title:'1+1 الورد',buy_qty:1,get_qty:1,gift_name:'Rose'},
  {id:free.id,kind:'delivery',title:'توصيل مجاني مع الورد'}]);
 assert.deepEqual(shown[OIL],[{id:third.id,kind:'multibuy',title:'الثالثة بنصف السعر',buy_qty:2,get_qty:1,discount_value:50}]);
 // Sara hides the 1+1 from her store: its badge goes, the free piece stays in the quote.
 await hide([bundle.id]);
 assert.deepEqual((await deals())[ROSE],[{id:free.id,kind:'delivery',title:'توصيل مجاني مع الورد'}]);
 const q=await quote([{product_id:ROSE,qty:1}]);
 assert.deepEqual(q.lines.map(l=>[l.qty,l.unit_price,l.offer?.role??null]),[[1,115,'paid'],[1,0,'free']]);
});

test('customer company offers | her seller sees the third-at-half and the free delivery among NatureCare\'s offers, and may hide them',async t=>{
 const {c,store,offer,hide}=await linked(t);
 const free=await offer({title:'توصيل مجاني مع الورد',kind:'delivery',scope:'products',product_ids:[ROSE]});
 const third=await offer({title:'الثالثة بنصف السعر',kind:'multibuy',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,discount_value:50});
 const listed=async()=>(await c.call('Sara','select showcase_open()')).company_offers.map(o=>[o.id,o.kind,o.product_ids,o.hidden]);
 assert.deepEqual(await listed(),[[third.id,'multibuy',[OIL],false],[free.id,'delivery',[ROSE],false]]);
 await hide([free.id,third.id]);
 assert.deepEqual(await listed(),[[third.id,'multibuy',[OIL],true],[free.id,'delivery',[ROSE],true]]);
 assert.deepEqual((await store()).products.map(p=>p.deals),[[],[]]);
});

const submit=(s,q,key)=>s.call(s.ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[key,q.quote.id,
 JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);

test('customer company offers | free delivery with a product applies to her quote and her order, and goes with the product',async t=>{
 const s=await linked(t);
 await s.offer({title:'توصيل مجاني مع الورد',kind:'delivery',scope:'products',product_ids:[ROSE]});
 // The oil alone: the delivery is paid.
 const oil=await s.quote([{product_id:OIL,qty:1}]);
 assert.deepEqual([oil.delivery.discount,oil.delivery_offer],[0,undefined]);
 const q=await s.quote([{product_id:ROSE,qty:1},{product_id:OIL,qty:1}]);
 assert.deepEqual([q.items_total,q.delivery.fee,q.delivery.discount,q.total],[175,7,7,175]);
 assert.deepEqual(q.delivery_offer,{title:'توصيل مجاني مع الورد'});
 const done=await submit(s,q,'00000000-0000-4000-8000-00000000e101');
 const money=async()=>(await s.c.raw("select total::float8 total,delivery_discount::float8 dd,offer->>'scope' scope from orders where id=$1",[done.order.id]))[0];
 assert.deepEqual(await money(),{total:175,dd:7,scope:'product'});
 // The captain takes the rose out: the free delivery goes with it.
 await s.c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[done.order.id,JSON.stringify([{product_id:OIL,qty:1}]),null]);
 assert.deepEqual((await money()).dd,0);
});

test('customer company offers | with a threshold: the free-delivery product does not count, the delivery is free once, and an edit re-measures each',async t=>{
 const s=await linked(t);
 await s.offer({title:'توصيل مجاني مع الورد',kind:'delivery',scope:'products',product_ids:[ROSE]});
 await s.c.call('admin','select admin_save_customer_threshold(null,$1::jsonb)',[JSON.stringify({title:'خصم الزبائن',min_total:50,
  discount_type:'percent',discount_value:10,free_delivery:true,active:true})]);
 // The rose (115) carries the free delivery; only the oil (60) counts: 10% of 60, and the delivery is not taken twice.
 const q=await s.quote([{product_id:ROSE,qty:1},{product_id:OIL,qty:1}]);
 assert.deepEqual([q.items_total,q.discount,q.delivery.discount,q.total],[175,6,7,169]);
 assert.deepEqual([q.offer.title,q.offer.counted,q.offer.discount,q.offer.delivery_discount,q.delivery_offer],
  ['خصم الزبائن',60,6,0,{title:'توصيل مجاني مع الورد'}]);
 const done=await submit(s,q,'00000000-0000-4000-8000-00000000e102');
 const money=async()=>(await s.c.raw("select total::float8 total,discount::float8 d,delivery_discount::float8 dd,offer->>'scope' scope,offer->'delivery_offer'->>'title' free from orders where id=$1",[done.order.id]))[0];
 assert.deepEqual(await money(),{total:169,d:6,dd:7,scope:'customer',free:'توصيل مجاني مع الورد'});
 const edit=items=>s.c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[done.order.id,JSON.stringify(items),null]);
 // The oil goes: the threshold lapses, the free delivery stays with the rose.
 await edit([{product_id:ROSE,qty:1}]);
 assert.deepEqual(await money(),{total:115,d:0,dd:7,scope:'product',free:null});
});
