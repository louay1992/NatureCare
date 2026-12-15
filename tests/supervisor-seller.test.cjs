// «مشرفة NatureCare», batch 2 on the real migration chain (PGlite): the seller and the origin team on every order and
// line, transfers refused while any order of the account is open, and no reopening of a cancelled order after one.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a marketer order carries its seller, her role and the origin team, on the order and on every line', async()=>{
 const c=await company('ssa');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const order=await c.place('m1',id(5001),[{product_id:id(1),qty:2,profit:2},{product_id:id(4),qty:1,profit:1}]);
 const o=(await c.raw('select seller_auth_id,seller_role,origin_team_id from orders where id=$1',[order]))[0];
 assert.deepEqual([o.seller_auth_id,o.seller_role,o.origin_team_id],[id(71),'marketer',c.teams.A]);
 const lines=await c.raw('select s.seller_auth_id,s.seller_role from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1',[order]);
 assert.deepEqual(lines.map(l=>[l.seller_auth_id,l.seller_role]),[[id(71),'marketer'],[id(71),'marketer']]);
});

test('a transfer is refused while any order of the account is open, and goes through once it is settled; the order keeps its origin team', async()=>{
 const c=await company('ssb');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const order=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:2}]);
 const check=await c.call('admin','select marketer_transfer_check($1,$2)',[c.members.m1,c.teams.B]);
 assert.deepEqual([check.open_count,check.open_orders[0].id,check.open_orders[0].reason],[1,order,'مسند للكابتن']);
 const move=key=>c.call('admin','select marketer_transfer($1,$2,$3,$4)',[key,c.members.m1,c.teams.B,'طلب المسوّقة']);
 await assert.rejects(move(id(801)),/لا يمكن النقل: لدى المسوّقة 1 طلبات مفتوحة/);
 await c.deliver(order);
 assert.equal((await move(id(802))).status,'transferred');
 assert.equal((await move(id(802))).status,'transferred','the same transfer sent again is answered');
 await assert.rejects(c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(802),c.members.m1,c.teams.A,'رجوع']),/استُخدم لعملية أخرى/);
 assert.equal((await c.raw('select origin_team_id from orders where id=$1',[order]))[0].origin_team_id,c.teams.A);
 assert.equal((await c.raw('select team_id from marketer_memberships where id=$1',[c.members.m1]))[0].team_id,c.teams.B);
});

test('a cancelled order is reopened before a transfer, never after one: a confirmed replacement takes its place, once', async()=>{
 const c=await company('ssc');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const first=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:2}]);
 await c.call('admin','select cancel_order($1,$2)',[first,'الزبون اعتذر']);
 await c.call('admin','select restore_order($1,$2)',[first,'عاد الزبون']);
 assert.equal((await c.raw('select status from orders where id=$1',[first]))[0].status,'assigned','reopened: no transfer happened');
 await c.call('admin','select cancel_order($1,$2)',[first,'الزبون اعتذر']);
 await c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.m1,c.teams.B,'طلب المسوّقة']);
 await assert.rejects(c.call('admin','select restore_order($1,$2)',[first,'عاد الزبون']),/نُقلت المسوّقة إلى فريق آخر/);
 const draft=await c.call('m1','select marketer_replacement_draft($1)',[first]);
 assert.deepEqual(draft.items,[{product_id:id(1),qty:1}]);
 const second=await c.place('m1',id(5002),draft.items.map(i=>({...i,profit:2})));
 await assert.rejects(c.call('m1','select marketer_link_replacement($1,$2,false)',[first,second]),/موافقة الزبون/);
 const link=await c.call('m1','select marketer_link_replacement($1,$2,true)',[first,second]);
 assert.equal(link.replacement,second);
 assert.equal((await c.call('m1','select marketer_link_replacement($1,$2,true)',[first,second])).replacement,second,'a lost reply returns the same replacement');
 await assert.rejects(c.call('admin','select restore_order($1,$2)',[first,'عاد الزبون']),/بديل نشط|نُقلت/);
 assert.equal((await c.raw('select origin_team_id from orders where id=$1',[second]))[0].origin_team_id,c.teams.B);
});

test('a supervisor moves a marketer only between her own teams, and both teams are told', async()=>{
 const c=await company('ssd');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const move=(role,key)=>c.call(role,'select marketer_transfer($1,$2,$3,$4)',[key,c.members.m1,c.teams.B,'قرب السكن']);
 await assert.rejects(move('sup',id(801)),/بين فرقكِ فقط/);
 await assert.rejects(move('supB',id(801)),/بين فرقكِ فقط/);
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 assert.equal((await move('sup',id(802))).status,'transferred');
 const notes=(await c.call('sup','select supervisor_notices()')).items.filter(n=>n.kind==='member_transferred');
 assert.equal(notes.length,2,'one notice for the team she left, one for the team she joined');
 const event=(await c.raw("select source,reason from naturecare_private.membership_events where member_id=$1 and kind='transferred'",[c.members.m1]))[0];
 assert.deepEqual([event.source,event.reason],['supervisor','قرب السكن']);
});
