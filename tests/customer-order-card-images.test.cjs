// «طلباتي»: the card carries one picture for each product that has one (20261226210000), the one the order's own page
// shows, and the rest of the card is as it was. Its rollback restores the function word for word. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer order card | the pictures of what is in it, and the rollback',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const q=await s.call(s.layla,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const order=(await s.call(s.layla,'select customer_submit_order($1,$2,$3::jsonb)',[id(9901),q.quote.id,JSON.stringify({recipient:{name:'زبونة',phone:'0944500001'},address:'المزة'})])).order.id;
 const card=async()=>(await s.call(s.layla,'select customer_my_orders($1,null)',['all'])).orders[0];
 const plain=await card();
 assert.deepEqual(plain.images,[]);
 await c.raw(`insert into product_media(product_id,kind,url,thumb_url,position) values($1,'image','https://x.test/b.webp','https://x.test/b-s.webp',2),($1,'image','https://x.test/a.webp',null,1)`,[id(1)]);
 assert.deepEqual((await card()).images,['https://x.test/a.webp']);
 assert.equal((await s.call(s.layla,'select customer_order_view($1)',[order])).order.lines[0].image,'https://x.test/a.webp');
 await c.db.exec('reset role');
 await c.db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification/20261226210000-rollback.sql'),'utf8'));
 const {images,...before}=plain;
 assert.deepEqual(await card(),before);
});
