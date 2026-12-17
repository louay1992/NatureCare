// The customers' own cart thresholds (docs/customer-app-plan.ar.md, ق5 and ق17; phase 3): NatureCare sets a threshold
// for the customer app alone. It is measured on what she pays for the products that carry no offer at all (NatureCare's
// or her seller's), without the delivery, and it combines with no other offer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

async function linked(t){
 const s=await shop(t);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=(items,options={})=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),JSON.stringify(options)]);
 const threshold=(p,tid=null)=>s.c.call('admin','select admin_save_customer_threshold($1,$2::jsonb)',[tid,JSON.stringify({active:true,...p})]);
 return {...s,ahmad,quote,threshold};
}

test('customer thresholds | a cart over the threshold gets its discount, and the quote names it',async t=>{
 const {quote,threshold}=await linked(t);
 await threshold({title:'خصم الزبائن',min_total:200,discount_type:'percent',discount_value:10});
 // Two roses at Sara's published price: 2 × 115 = 230, delivery 7.
 const q=await quote([{product_id:id(1),qty:2}]);
 assert.deepEqual([q.items_total,q.discount,q.total],[230,23,214]);
 assert.deepEqual(q.offer,{title:'خصم الزبائن',min:200,kind:'percent',value:10,free_delivery:false,counted:230,discount:23,delivery_discount:0});
});

const OIL=id(4);
const publishWith=async(c,offers)=>{
 await c.call('Sara','select marketer_save_profit($1,$2)',[OIL,5]);
 const draft=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,offers}),draft.draft_revision]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
};

test('customer thresholds | a product with any offer does not count, and a cart below is told what is missing',async t=>{
 const {c,quote,threshold}=await linked(t);
 // Sara's own discount on the rose; the oil carries no offer.
 await publishWith(c,[{id:'rose-off',kind:'discount',product_id:id(1),discount_type:'amount',discount_value:3,ends_at:null}]);
 await threshold({title:'خصم الزبائن',min_total:1000,discount_type:'amount',discount_value:50});
 const q=await quote([{product_id:id(1),qty:2},{product_id:OIL,qty:1}]);
 const oil=q.lines.find(l=>l.product_id===OIL).line_total;
 assert.equal(q.discount,0);
 assert.equal(q.offer,undefined);
 assert.deepEqual(q.offer_next,{title:'خصم الزبائن',min:1000,missing:1000-oil,kind:'amount',value:50,free_delivery:false,counted:oil});
 // NatureCare's discount on the oil takes it out of the threshold too: nothing counts now.
 await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الزيت',description:'',kind:'discount',
  scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:new Date(Date.now()-86400000).toISOString(),
  ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
 assert.equal((await quote([{product_id:id(1),qty:2},{product_id:OIL,qty:1}])).offer_next.counted,0);
});

test('customer thresholds | the order keeps it at her prices; an edit keeps it while reached, drops it below, never adds it',async t=>{
 const {c,ahmad,call,quote,threshold}=await linked(t);
 // 225 sits between the company's price for two roses (220) and hers (230): only her price reaches it.
 await threshold({title:'خصم الزبائن',min_total:225,discount_type:'percent',discount_value:10});
 const q=await quote([{product_id:id(1),qty:2}]);
 const done=await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000e001',q.quote.id,
  JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء'})]);
 const money=async()=>(await c.raw("select items_total::float8 items,discount::float8 discount,total::float8 total,offer->>'scope' scope from orders where id=$1",[done.order.id]))[0];
 assert.deepEqual(await money(),{items:230,discount:23,total:214,scope:'customer'});
 const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[done.order.id,JSON.stringify(items),null]);
 await edit([{product_id:id(1),qty:2}]);
 assert.deepEqual(await money(),{items:230,discount:23,total:214,scope:'customer'},'still reached at her price');
 await edit([{product_id:id(1),qty:1}]);
 assert.deepEqual(await money(),{items:115,discount:0,total:122,scope:null},'below the threshold it lapses');
 await edit([{product_id:id(1),qty:2}]);
 assert.deepEqual(await money(),{items:230,discount:0,total:237,scope:null},'an edit never adds it back');
});

test('customer thresholds | the console lists, refuses an empty or unfair one, pauses, resumes and deletes; a paused one never applies',async t=>{
 const {c,quote,threshold}=await linked(t);
 const saved=await threshold({title:'خصم الزبائن',min_total:200,discount_type:'percent',discount_value:10});
 assert.deepEqual((await c.call('admin','select admin_customer_thresholds()')).map(x=>[x.title,x.min_total,x.live]),[['خصم الزبائن',200,true]]);
 for(const bad of [{title:'بلا فائدة',min_total:200},{title:'نسبة كبيرة',min_total:200,discount_type:'percent',discount_value:95},
  {title:'مبلغ أكبر',min_total:200,discount_type:'amount',discount_value:200},{title:'',min_total:200,free_delivery:true}])
  await assert.rejects(threshold(bad),/THRESHOLD/);
 const act=action=>c.call('admin','select admin_customer_threshold_action($1,$2)',[saved.id,action]);
 assert.equal((await act('pause')).active,false);
 assert.equal((await quote([{product_id:id(1),qty:2}])).discount,0,'a paused threshold never applies');
 assert.equal((await act('resume')).active,true);
 assert.equal((await quote([{product_id:id(1),qty:2}])).discount,23);
 await act('delete');
 assert.deepEqual(await c.call('admin','select admin_customer_thresholds()'),[]);
 await assert.rejects(act('pause'),/THRESHOLD/);
 // Only the console's catalogue may manage them: Sara may not.
 await assert.rejects(c.call('Sara','select admin_customer_thresholds()'));
});

test('customer thresholds | a guest reading the store sees the live thresholds for the cart bar, and nothing of a paused one',async t=>{
 const {c,codes,threshold}=await linked(t);
 await threshold({title:'توصيل مجاني',min_total:150,free_delivery:true});
 await threshold({title:'خصم الزبائن',min_total:300,discount_type:'amount',discount_value:25});
 await threshold({title:'موقوفة',min_total:100,discount_type:'percent',discount_value:5,active:false});
 await c.db.exec("reset role;set role anon;select set_config('request.jwt.claims','',false)");
 const store=(await c.db.query('select customer_store($1) r',[codes.sara])).rows[0].r;
 assert.equal(store.status,'open');
 assert.deepEqual(store.thresholds,[{title:'توصيل مجاني',min:150,kind:'none',value:0,free_delivery:true},
  {title:'خصم الزبائن',min:300,kind:'amount',value:25,free_delivery:false}]);
});
