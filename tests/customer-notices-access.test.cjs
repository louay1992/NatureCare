// The customer's notification centre (20261227105000): a marketer's own order tells no customer; guests and staff are
// refused; the table is closed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | a marketer’s own order tells no customer; guests and staff are refused; the table is closed',async t=>{
 const {c,status}=await noticesShop(t);
 const count=async()=>(await c.raw('select count(*)::int n from naturecare_private.customer_notices'))[0].n;
 const before=await count();
 await status(await c.place('Sara',id(9820),[{product_id:id(1),qty:1,profit:2}]),'in_delivery');
 assert.equal(await count(),before);
 await assert.rejects(c.call('Sara','select customer_notices(null)',[]));
 const [g]=await c.raw(`select has_function_privilege('anon','public.customer_notices(text)','execute') a,
   has_function_privilege('anon','public.customer_notices_older(timestamptz,uuid)','execute') b,
   has_function_privilege('anon','public.customer_read_notices(uuid,uuid,timestamptz)','execute') c,
   has_table_privilege('authenticated','naturecare_private.customer_notices','select') d`);
 assert.deepEqual(g,{a:false,b:false,c:false,d:false});
});
