// NC355-14 on the real migration chain (PGlite): each order row the supervisor reads (a member's profile and the team
// orders) carries what the ledger credited her for that order beside the original estimate, so the app can tell an
// expected share from an earned one and show nothing owed once the order is cancelled or fully returned.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a row carries the credited share beside the estimate through cancel, restore, delivery and a full return', async()=>{
 const c=await company('shc');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const o=await c.place('m1',id(5101),[{product_id:id(1),qty:1,profit:2}]);
 const row=async()=>{
  const p=await c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
  const r=p.orders.find(x=>x.id===o);
  return {status:r.status,estimate:Number(r.my_share),credited:Number(r.credited),total:Number(p.my_share)};
 };
 const steps=[];
 steps.push(await row());
 await c.call('cap1','select cancel_order($1,$2)',[o,'الزبون ألغى']);
 steps.push(await row());
 await c.call('cap1','select restore_order($1,$2)',[o,'الزبون عاد وطلبه']);
 steps.push(await row());
 await c.deliver(o);
 steps.push(await row());
 const delivered=(await c.call('sup','select supervisor_team_orders($1,$2)',[c.teams.A,'delivered'])).rows.find(x=>x.id===o);
 assert.deepEqual([Number(delivered.my_share),Number(delivered.credited)],[10,10],'team orders carry the credited share too');
 await c.giveBack(o);
 steps.push(await row());
 const returned=(await c.call('sup','select supervisor_team_orders($1,$2)',[c.teams.A,'cancelled'])).rows.find(x=>x.id===o);
 assert.equal(Number(returned.credited),0,'a fully returned order credits her nothing in team orders');

 assert.deepEqual(steps.map(s=>s.credited),[0,0,0,10,0],'credited follows the ledger');
 assert.deepEqual(steps.map(s=>s.total),[0,0,0,10,0],'the profile total equals the credited rows');
 for(const s of steps)assert.equal(s.credited,s.total,'one order: the row credit is the profile total');
 assert.equal(steps[0].estimate,10,'the estimate stays for an open order');
});
