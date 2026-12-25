// The customer's notification centre (20261226205000): an order that left her account takes its notices with it, from the
// list and the count.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | an order that left her account takes its notices with it, from the list and the count',async t=>{
 const {s,c,read,status,place,rami}=await noticesShop(t);
 const order=await place(s.layla,'0944500001',id(9801));
 const his=await place(rami,'0944500002',id(9802));
 await status(order,'in_delivery');
 assert.equal((await read()).unread,1);
 await c.raw('update orders set customer_account_id=(select customer_account_id from orders where id=$2) where id=$1',[order,his]);
 const gone=await read();
 assert.deepEqual([gone.unread,gone.notices],[0,[]]);
});
