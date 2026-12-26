// The customer's notification centre (20261227105000): the conversation follows its own switch (notify), keeps one waiting
// line with no message text, and reading it settles it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | the conversation follows its own switch, keeps one waiting line, and reading it settles it',async t=>{
 const {s,c,read}=await noticesShop(t);
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9811),'هل متوفر؟'])).room.id;
 const hers=(k,b)=>c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(k),b]);
 await hers(9812,'نعم');
 assert.equal((await read()).notices.filter(n=>n.event==='message').length,0,'notify is off');
 await s.switch(true,true);
 await hers(9813,'لون وردي');
 const {seq}=(await hers(9814,'وأحمر')).message;
 const lines=(await read()).notices.filter(n=>n.event==='message');
 assert.deepEqual(lines.map(n=>[n.code,n.order_id,n.detail,n.read_at]),[[s.codes.sara,null,null,null]]);
 assert.ok(lines[0].store);
 assert.ok(!JSON.stringify(lines).includes('أحمر'),'no message text');
 // Reading up to the one before it leaves the line waiting: the last message is not read yet.
 await s.call(s.layla,'select customer_chat_read($1,$2)',[room,seq-1]);
 assert.equal((await read()).unread,1);
 await s.call(s.layla,'select customer_chat_read($1,$2)',[room,seq]);
 assert.equal((await read()).unread,0);
});
