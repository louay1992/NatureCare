// Customer chat (docs/customer-chat-contract.md, "A message"): the price on a product card is the price customers pay in
// that store, after the seller's own live discount (percent or amount, cut as showcase_cut cuts it, on each option),
// both in the snapshot and in `now`; an offer that ends between the question and now leaves the snapshot as it was and
// `now` back at the price without it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const ROSE=id(1),OIL=id(4);

test('customer chat | a card carries the price after the seller\'s live discount, then and now',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
  JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]})]);
 const PINK=family.options[1].id;
 for(const [p,v] of [[PINK,7],[OIL,5]])await c.call('Sara','select marketer_save_profit($1,$2)',[p,v]);
 const open=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...open.draft,offers:[
  {id:'rose-3',kind:'discount',product_id:ROSE,discount_type:'percent',discount_value:3,ends_at:null},
  {id:'oil-2',kind:'discount',product_id:OIL,discount_type:'amount',discount_value:2,ends_at:null}]}),open.draft_revision]);
 await s.publish('Sara','معرض سارة');
 const store=await s.call(s.layla,'select customer_store($1)',[s.codes.sara]);
 assert.deepEqual(store.offers.map(o=>o.id).sort(),['oil-2','rose-3']);
 const before=p=>store.products.find(x=>x.id===p);
 const pink=before(ROSE).options.find(o=>o.id===PINK).price, oil=before(OIL).price;
 const cut3=v=>Math.round((v-Math.round(v*3)/100)*100)/100;
 const send=(k,product)=>s.call(s.layla,'select customer_chat_send($1,$2,$3,$4)',[s.codes.sara,id(k),'كم السعر؟',JSON.stringify(product)]);
 const asked=await send(9981,{product_id:ROSE,option_id:PINK});
 assert.equal(asked.message.product.price,cut3(pink));
 assert.equal(asked.message.product.now.price,cut3(pink));
 const oiled=await send(9982,{product_id:OIL});
 assert.deepEqual([oiled.message.product.price,oiled.message.product.now.price],[oil-2,oil-2]);
 // The rose's offer ends: the snapshot keeps the price she was told; now is the price without it.
 await c.raw(`update seller_showcases set published=jsonb_set(published,'{offers,0,ends_at}',to_jsonb((now()-interval '1 hour')::text))
  where store_id=(select id from seller_stores where code=$1)`,[s.codes.sara]);
 const later=(await s.call(s.layla,'select customer_chat_sync($1,null,$2)',[s.codes.sara,asked.room.id])).messages;
 assert.deepEqual([later[0].product.price,later[0].product.now.price],[cut3(pink),pink]);
 assert.deepEqual([later[1].product.price,later[1].product.now.price],[oil-2,oil-2]);
});
