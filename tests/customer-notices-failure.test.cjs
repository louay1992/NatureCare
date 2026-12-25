// The customer's notification centre (20261226205000): a failure here is recorded by its code alone, and the order moves on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | a failure here is recorded by its code alone, and the order moves on',async t=>{
 const {c,status,place,rami}=await noticesShop(t);
 const his=await place(rami,'0944500002',id(9802));
 await c.raw('alter table naturecare_private.customer_notices add constraint refuse_all check (false) not valid');
 try{await status(his,'in_delivery');}finally{await c.raw('alter table naturecare_private.customer_notices drop constraint refuse_all');}
 assert.equal((await c.raw('select status from orders where id=$1',[his]))[0].status,'in_delivery');
 const [err]=await c.raw("select context,order_id::text o,code from naturecare_private.customer_push_errors where context='notice' order by id desc limit 1");
 assert.deepEqual([err.context,err.o,err.code],['notice',his,'23514']);
});
