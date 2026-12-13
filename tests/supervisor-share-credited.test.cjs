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
  return {status:r.status,state:r.share_state,estimate:Number(r.my_share),credited:Number(r.credited),total:Number(p.my_share)};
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
 assert.deepEqual(steps.map(s=>s.state),['open','cancelled','open','credited','returned'],'each step names its state');
 assert.deepEqual(steps.map(s=>s.total),[0,0,0,10,0],'the profile total equals the credited rows');
 for(const s of steps)assert.equal(s.credited,s.total,'one order: the row credit is the profile total');
 assert.equal(steps[0].estimate,10,'the estimate stays for an open order');
});

// NC355-116: a delivered order whose whole supervision went to the team deputy is credited, not returned; a shipping order
// the carrier delivered is still awaited until the company is paid. Neither may read as a return.
async function shipped(c,o){
 await c.db.exec(`reset role;set session_replication_role=replica;
  insert into public.shipping_companies(id,name) values('${id(950)}','Carrier') on conflict do nothing;
  update public.orders set status='delivered',fulfillment_type='shipping',shipping_company_id='${id(950)}',
   shipping_stage='delivered_by_carrier',cod_state='due_from_carrier',delivered_at=now() where id='${o}';
  set session_replication_role=origin`);
}

test('a share the deputy took in full and a shipping order awaiting the carrier money are never shown as returned', async()=>{
 const c=await company('shd');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const team=async o=>(await c.call('sup','select supervisor_team_orders($1,$2)',[c.teams.A,'all'])).rows.find(x=>x.id===o);
 const member=async o=>(await c.call('sup','select supervisor_member_profile($1)',[c.members.m1])).orders.find(x=>x.id===o);
 const view=r=>[r.share_state,Number(r.credited),Number(r.deputy_credited)];

 const whole=await c.place('m1',id(5201),[{product_id:id(1),qty:1,profit:20000}]);
 await c.db.exec(`reset role;set session_replication_role=replica;
  update public.order_price_snapshots s set team_deputy_share=s.marketer_price-s.admin_price,supervisor_net_share=0
  from public.order_items i where i.id=s.item_id and i.order_id='${whole}';set session_replication_role=origin`);
 await c.deliver(whole);
 assert.deepEqual(view(await member(whole)),['credited',0,10000],'the deputy took it all and nothing came back');
 assert.deepEqual(view(await team(whole)),['credited',0,10000]);

 const ship=await c.place('m1',id(5202),[{product_id:id(1),qty:1,profit:20000}]);await shipped(c,ship);
 assert.deepEqual(view(await member(ship)),['awaiting_carrier',0,0],'delivered by the carrier, not paid yet');
 assert.deepEqual(view(await team(ship)),['awaiting_carrier',0,0]);
 await c.db.exec(`reset role;update public.orders set cod_state='settled' where id='${ship}'`);
 assert.deepEqual(view(await member(ship)),['credited',8000,2000],'settlement credits it');

 const oil=await c.place('m1',id(5203),[{product_id:id(1),qty:2,profit:20000}]);await c.deliver(oil);
 const item=(await c.raw('select i.id from order_items i where i.order_id=$1',[oil]))[0].id;
 const ctx=await c.call('admin','select order_return_context($1)',[oil]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(42),oil,ctx.revision,JSON.stringify([{item_id:item,qty:1}]),'مرتجع',true]);
 assert.deepEqual(view(await member(oil)),['partly_returned',8000,2000],'one of two pieces came back');
});

// NC355-119: when the team moves to another supervisor the shares stay with whoever is on the order snapshot
// (docs/supervisor-app-plan.ar.md, «عند انتقال الفريق نفسه لمشرفة أخرى»). The successor reads the order's state from its
// whole allocation and return history, sees her own amount as zero, and is told the share is the earlier supervisor's,
// never that the deputy took it all.
test('after the team changes supervisor the successor sees the earlier owner, the whole order state and her own zero', async()=>{
 const c=await company('shs');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const before=await c.place('m1',id(5301),[{product_id:id(1),qty:2,profit:20000}]);
 const after=await c.place('m1',id(5302),[{product_id:id(1),qty:2,profit:20000}]);await c.deliver(after);
 const mine=async(role,o)=>(await c.call(role,'select supervisor_member_profile($1)',[c.members.m1])).orders.find(x=>x.id===o);
 const team=async(role,o)=>(await c.call(role,'select supervisor_team_orders($1,$2)',[c.teams.A,'all'])).rows.find(x=>x.id===o);
 const view=r=>[r.share_owner,r.share_state,Number(r.credited)];
 assert.deepEqual(view(await mine('sup',after)),['me','credited',16000],'the supervisor on the snapshot owns it');

 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]);
 assert.deepEqual(view(await mine('supB',before)),['other','open',0],'reassigned before delivery: still the earlier owner');
 await c.deliver(before);
 for(const o of [before,after]){
  assert.deepEqual(view(await mine('supB',o)),['other','credited',0]);
  assert.deepEqual(view(await team('supB',o)),['other','credited',0]);
 }
 const item=(await c.raw('select i.id from order_items i where i.order_id=$1',[after]))[0].id;
 const ctx=await c.call('admin','select order_return_context($1)',[after]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(43),after,ctx.revision,JSON.stringify([{item_id:item,qty:1}]),'مرتجع',true]);
 assert.deepEqual(view(await mine('supB',after)),['other','partly_returned',0],'the earlier owner return history names the state');
 assert.deepEqual(view(await team('supB',after)),['other','partly_returned',0]);
 await c.giveBack(before);
 assert.deepEqual(view(await team('supB',before)),['other','returned',0]);
});

// NC355-119, the other two allocations: no deputy, and a deputy who takes the whole supervision share. Either way the
// successor sees the earlier owner, the state of the whole order and a zero of her own, before and after delivery.
for(const pct of [null,100]) test(`after the team changes supervisor, deputy ${pct??'none'}: the successor sees the earlier owner and her own zero`, async()=>{
 const c=await company(pct?'shf':'shn');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(63),id(73),'Lina','0933000073',c.teams.A,'sup');
 await c.marketer('m2',id(64),id(74),'Rana','0933000074',c.teams.A,'sup');
 if(pct){
  const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(902),c.members.m2,pct]);
  await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 }
 const before=await c.place('m1',id(5401),[{product_id:id(1),qty:2,profit:20000}]);
 const after=await c.place('m1',id(5402),[{product_id:id(1),qty:2,profit:20000}]);await c.deliver(after);
 const mine=async(role,o)=>(await c.call(role,'select supervisor_member_profile($1)',[c.members.m1])).orders.find(x=>x.id===o);
 const team=async(role,o)=>(await c.call(role,'select supervisor_team_orders($1,$2)',[c.teams.A,'all'])).rows.find(x=>x.id===o);
 const view=r=>[r.share_owner,r.share_state,Number(r.credited),Number(r.deputy_credited)];
 const own=pct?[0,20000]:[20000,0];
 assert.deepEqual(view(await mine('sup',after)),['me','credited',...own],'the supervisor on the snapshot reads her own split');

 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]);
 assert.deepEqual(view(await mine('supB',before)),['other','open',0,0]);
 assert.deepEqual(view(await mine('supB',after)),['other','credited',0,own[1]],'never her own share, whoever took it');
 await c.deliver(before);
 assert.deepEqual(view(await team('supB',before)),['other','credited',0,own[1]]);
 const item=(await c.raw('select i.id from order_items i where i.order_id=$1',[after]))[0].id;
 const ctx=await c.call('admin','select order_return_context($1)',[after]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(44),after,ctx.revision,JSON.stringify([{item_id:item,qty:1}]),'مرتجع',true]);
 assert.deepEqual((await team('supB',after)).share_state,'partly_returned');
 await c.giveBack(before);
 assert.deepEqual((await mine('supB',before)).share_state,'returned');
 assert.equal(Number((await mine('supB',before)).credited),0);
});
