// Customer chat (docs/customer-chat-contract.md, "A message"): a product card is a snapshot of the store's own published
// read when the message was sent (name, picture, option, the price customers pay there), and `now` is read again on
// every answer: hidden, withdrawn or repriced after the question, the snapshot stays. Ids are only looked up, and no
// company price, margin, phone or account id is ever in an answer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const ROSE=id(1);
const PRIVATE=['cost','profit','max_profit','profit_cap','margin','phone','customer_id','seller_auth_id','auth_user_id','member','live_price'];
const keysOf=(v,out=new Set())=>{
 if(Array.isArray(v))v.forEach(x=>keysOf(x,out));
 else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){out.add(k);keysOf(x,out);}
 return out;
};

test('customer chat | a product card is a snapshot, and `now` follows the store',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const [{category_id}]=await c.raw('select category_id from products where id=$1',[ROSE]);
 await c.as('admin');
 await c.save('product',ROSE,{category_id,profit_cap:20,published:true,description:'rose',
  media:[{kind:'image',url:'https://images.example/rose.png',alt:'rose'}]});
 const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
  JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]})]);
 const PINK=family.options[1].id;
 await c.call('Sara','select marketer_save_profit($1,$2)',[PINK,9]);
 await s.publish('Sara','معرض سارة');
 const store=await s.call(s.layla,'select customer_store($1)',[s.codes.sara]);
 const rose=store.products.find(p=>p.id===ROSE);
 const [red,pink]=[ROSE,PINK].map(o=>rose.options.find(x=>x.id===o).price);
 assert.notEqual(red,pink);
 const send=(k,product,body='هل متوفر هاللون؟')=>s.call(s.layla,'select customer_chat_send($1,$2,$3,$4)',[s.codes.sara,id(k),body,JSON.stringify(product)]);

 // The store shows the pink option as unavailable (no stock): she may still ask about it, and `now` says sold out.
 assert.deepEqual(rose.options.map(o=>o.available),[true,false]);
 const asked=await send(9901,{product_id:ROSE,option_id:PINK});
 assert.deepEqual(asked.message.product,{product_id:ROSE,option_id:PINK,name:rose.name,option:'وردي',
  image:'https://images.example/rose.png',price:pink,from:false,now:{state:'sold_out',price:pink}});
 const any=await send(9902,{product_id:ROSE},'');
 assert.deepEqual([any.message.body,any.message.product.option,any.message.product.price,any.message.product.from],['',null,Math.min(red,pink),true]);
 assert.deepEqual(await send(9903,{product_id:id(77)}),{ok:false,code:'product_gone'});
 assert.deepEqual(await send(9904,{product_id:ROSE,option_id:id(78)}),{ok:false,code:'option_gone'});
 assert.deepEqual(await send(9905,{product_id:'not an id'}),{ok:false,code:'product_gone'});
 assert.deepEqual(await send(9906,[ROSE]),{ok:false,code:'product_gone'});

 // Repriced: the snapshot keeps the price she asked about, `now` gives today's. A price reaches the open store without
 // publishing (#587).
 await c.call('Sara','select marketer_save_profit($1,$2)',[PINK,7]);
 const repriced=(await c.call('Sara','select seller_chat_room($1)',[asked.room.id])).messages[0].product;
 assert.equal(repriced.price,pink);
 assert.deepEqual(repriced.now,{state:'sold_out',price:pink-2});
 // Hidden: never why.
 const open=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...open.draft,hidden:[ROSE]}),open.draft_revision]);
 await s.publish('Sara','معرض سارة');
 const synced=await s.call(s.layla,'select customer_chat_sync($1,null,$2)',[s.codes.sara,asked.room.id]);
 assert.deepEqual(synced.messages.map(m=>m.product.now),[{state:'hidden',price:null},{state:'hidden',price:null}]);
 assert.deepEqual([synced.messages[0].product.name,synced.messages[0].product.price],[rose.name,pink]);
 assert.deepEqual(await send(9907,{product_id:ROSE}),{ok:false,code:'product_gone'});
 // A reply carries the start of the message it answers and the name of its product.
 const reply=await c.call('Sara','select seller_chat_send($1,$2,$3,null,$4)',[asked.room.id,id(9908),'نعم',asked.message.id]);
 assert.deepEqual(reply.message.reply,{id:asked.message.id,mine:false,body:'هل متوفر هاللون؟',product:rose.name});
 assert.deepEqual(await c.call('Sara','select seller_chat_send($1,$2,$3,$4)',[asked.room.id,id(9909),'جربي هذا',JSON.stringify({product_id:ROSE})]),
  {ok:false,code:'product_gone'});
 assert.deepEqual(PRIVATE.filter(k=>keysOf([asked,synced,reply]).has(k)),[]);
});
