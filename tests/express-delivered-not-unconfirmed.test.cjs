// A delivered order is never «unconfirmed» in the delivery facts (follow-up to 20261223233000): the customer's page is
// optional, so an order delivered while its confirmation was still pending counts like any other delivery in the
// captain's same-day cohort, fees and ratio. An order not yet delivered keeps the label.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {express}=require('./express-fixture.cjs');

test('express | a delivered order is never unconfirmed, and counts in the same-day cohort',async t=>{
 const x=await express(t);
 const delivered=await x.create(640), waiting=await x.create(641);
 await x.raw('update naturecare_private.express_contract set required=true where id=any($1)',[[delivered,waiting]]);
 await x.deliver(delivered);
 assert.equal((await x.contract(delivered)).approval,'pending');
 const facts=await x.raw("select oid,eligible,reason,same_day from naturecare_private.delivery_facts((now() at time zone 'Asia/Damascus')::date,(now() at time zone 'Asia/Damascus')::date,null)");
 const by=Object.fromEntries(facts.map(f=>[f.oid,f]));
 assert.deepEqual([by[delivered].reason,by[delivered].eligible,by[delivered].same_day],['success',true,true]);
 assert.deepEqual([by[waiting].reason,by[waiting].eligible],['unconfirmed',false]);
 const [{score}]=await x.raw("select score from naturecare_private.day_scores((now() at time zone 'Asia/Damascus')::date,$1)",[x.id(2)]);
 assert.equal(score.delivered,1);
 assert.ok(score.orders.includes(delivered));
});
