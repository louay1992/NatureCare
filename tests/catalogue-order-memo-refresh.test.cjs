// Review M4: a hit on the order memo moves its snapshot and clock forward (at most once a minute), so the next check
// reads a short window of the log.
const W='./support/';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync}=require(W+'catalogue-sync-client.cjs');
test('order memo hit refreshes its snapshot',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2']});
 await check('first download');
 const x=await c.one(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null order by p.id limit 1`,[c.bulk]);
 await c.raw("update products set name='Aaa renamed first' where id=$1",[x]);
 let r=await sync(c,'A1',states.A1);states.A1=r.state;
 const memo=async()=>(await c.raw(`select snap::text s,at::text at from naturecare_private.catalogue_order_memo where kind='m'`))[0];
 const m0=await memo();
 assert.ok(m0,'memo kept');
 await c.raw(`update naturecare_private.catalogue_order_memo set at=at-interval '2 minutes'`);
 await c.raw(`update products set description=description||'.' where id=$1`,[x]);
 r=await sync(c,'A2',states.A2);states.A2=r.state;
 const m1=await memo();
 assert.notEqual(m1.s,m0.s,'the memo snapshot moved forward on a hit');
 await check('after the refresh');
});
