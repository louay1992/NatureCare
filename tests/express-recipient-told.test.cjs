// A corrected phone reaches the people who must act on it (follow-up to 20261223233000): where the area sends messages,
// the new number gets the link of the new revision (the 'price' message, queued once the denial is lifted), and the
// captain who was told to stop hears that the order can go on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {express}=require('./express-fixture.cjs');

test('express | the new recipient gets the new link and the captain hears the order can go on',async t=>{
 const x=await express(t);
 const oid=await x.create(645);
 await x.track((await x.contract(oid)).token,'unknown');
 await x.raw(`update naturecare_private.express_contract set policy=policy||'{"messages":true}' where id=$1`,[oid]);
 await x.raw("update orders set customer_phone='0933999645' where id=$1",[oid]);
 const after=await x.contract(oid);
 assert.equal(after.approval,'pending');
 assert.equal((await x.raw("select count(*)::int n from naturecare_private.express_outbox where sale=$1 and event='price' and revision=$2",[oid,after.revision]))[0].n,1);
 assert.equal((await x.raw("select count(*)::int n from notifications where order_id=$1 and audience='captain' and title like 'تصحّح رقم%'",[oid]))[0].n,1);
});

test('express | a phone correction and reassignment in one update notify only the current captain',async t=>{
 const x=await express(t);
 const oid=await x.create(715);
 const before=await x.order(oid), other=x.id(7);
 assert.equal(before.captain_id,x.id(2));
 await x.track((await x.contract(oid)).token,'unknown');
 await x.raw("insert into captains(id,name,phone,warehouse_id,delivery_fee) values($1,'C2','0944000002',$2,0)",[other,x.id(3)]);
 await x.raw("update delivery_areas set captain_id=$1 where id=$2",[other,x.area]);
 await x.raw("update orders set customer_phone='0933421715',captain_id=$2 where id=$1",[oid,other]);
 assert.equal((await x.contract(oid)).approval,'pending');
 assert.equal((await x.order(oid)).captain_id,other);
 const notices=()=>x.raw("select captain_id from notifications where order_id=$1 and audience='captain' and title like 'تصحّح رقم%'",[oid]);
 assert.deepEqual(await notices(),[{captain_id:other}]);
 await x.raw("update orders set customer_phone='+963 933 421 715' where id=$1",[oid]);
 assert.deepEqual(await notices(),[{captain_id:other}]);
});
