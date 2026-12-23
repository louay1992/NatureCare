// What the waived wage of a returned order is computed from stays as it was posted (migration-reviewer, 23 December
// 2026): the readers recompute it from the order, the ledger posted it once, so an update that moves the order to
// another captain, drops its captain or changes its waived delivery is refused, and the four figures never part.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {freeDeliveryOrder,custody,returnAll,id}=require('./customer-return-wage-fixture.cjs');

test('customer money | a returned order owing its captain the waived wage cannot change what that wage is read from',async t=>{
 const {c,o,captain}=await freeDeliveryOrder(t,'0944300095','00000000-0000-4000-8000-00000000c495');
 await returnAll(c,o.id,id(9951));
 await c.raw("insert into captains(id,name,phone,warehouse_id,active) select $1,'كابتن آخر','0999111223',warehouse_id,true from captains where id=$2",[id(9952),captain]);
 // The second captain now covers the area, so nothing but the waived wage stands in the way of the move.
 await c.raw('update delivery_areas set captain_id=$1 where id=(select area_id from orders where id=$2)',[id(9952),o.id]);
 for(const change of ['captain_id=$2','captain_id=null','delivery_discount=0']){
  const args=change.includes('$2')?[o.id,id(9952)]:[o.id];
  await assert.rejects(c.raw('update orders set '+change+' where id=$1',args),/أجر التوصيل/,change);
 }
 assert.equal(await custody(c,o.id),-7);
 const [{b}]=await c.raw('select balance::float8 b from captain_balances where captain_id=$1',[captain]);
 const [{l}]=await c.raw('select coalesce(sum(amount),0)::float8 l from naturecare_private.custody_entries where captain_id=$1',[captain]);
 assert.equal(b,l);
});
