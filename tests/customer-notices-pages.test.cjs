// The customer's notification centre (20261227105000): reading up to a moment leaves what came after it, and pages of 50
// hold every row once.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | up to a moment leaves what came after it; pages of 50 hold every row once',async t=>{
 const {s,c,read,settle,place}=await noticesShop(t);
 const order=await place(s.layla,'0944500001',id(9801));
 await c.raw('delete from naturecare_private.customer_notices');
 await c.raw(`insert into naturecare_private.customer_notices(account_id,event,order_id,created_at)
   select customer_account_id,'delivered',id,timestamptz '2027-01-01'+(g/2)*interval '1 minute' from orders,generate_series(1,120) g where id=$1`,[order]);
 const first=await read();
 assert.deepEqual([first.unread,first.notices.length],[120,50]);
 const seen=first.notices.map(n=>n.id);
 for(let last=first.notices.at(-1);last;){
  const page=await s.call(s.layla,'select customer_notices_older($1,$2)',[last.created_at,last.id]);
  seen.push(...page.map(n=>n.id));last=page.at(-1);
 }
 assert.deepEqual([seen.length,new Set(seen).size],[120,120]);
 assert.equal((await settle(s.layla,[null,null,first.notices[9].created_at])).unread,first.notices.filter(n=>n.created_at>first.notices[9].created_at).length);
 await assert.rejects(s.call(s.layla,'select customer_notices_older(null,null)',[]),/NOTICES_PAGE/);
});
