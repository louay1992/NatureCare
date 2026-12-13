// «مشرفة NatureCare», batch 4 on the real migration chain (PGlite): what the supervisor's app reads, each figure equal
// to the records it opens, and nothing from a team that is not hers.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('the supervisor reads her own team only: home figures and inbox, filtered member cards, a profile, team orders and her earnings', async()=>{
 const c=await company('rma');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 await c.marketer('b1',id(63),id(73),'Dima','0933000073',c.teams.B,'supB');
 await c.raw("insert into marketer_memberships(team_id,name,phone,province_id,status) values($1,'Huda','0933000079',$2,'pending')",[c.teams.A,c.province]);
 const o1=await c.place('m1',id(5001),[{product_id:id(1),qty:2,profit:2}]);await c.deliver(o1);
 const o2=await c.place('m1',id(5002),[{product_id:id(1),qty:1,profit:2}]);
 await c.place('b1',id(5003),[{product_id:id(1),qty:5,profit:2}]);
 const items=JSON.stringify([{product_id:id(1),qty:1,profit:5}]);
 const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
 await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(5004),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 const home=await c.call('sup','select supervisor_home($1,30)',[c.teams.A]);
 const f=home.figures;
 assert.deepEqual([f.created_count,Number(f.created_value),f.delivered_count,Number(f.delivered_value),f.open_count,Number(f.my_share),Number(f.expected)],
  [2,336,1,224,1,20,10],'team orders only, her own sale and the other team left out');
 assert.deepEqual(home.inbox.map(i=>[i.kind,i.owner,i.name]),[['join_request','supervisor','Huda']]);
 assert.equal(home.team.name,'Team A');
 const members=await c.call('sup','select supervisor_members($1,$2,null,30,30,0)',[c.teams.A,'top']);
 assert.deepEqual([members.counts.all,members.counts.pending,members.counts.top],[2,1,1]);
 assert.deepEqual(members.rows.map(r=>[r.name,r.period_count]),[['Lina',2]]);
 assert.deepEqual((await c.call('sup','select supervisor_members($1,$2,$3,30,30,0)',[c.teams.A,'all','ran'])).rows.map(r=>r.name),['Rana']);
 const profile=await c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 assert.deepEqual([profile.name,profile.orders.length,Number(profile.my_share),profile.orders[0].customer_phone,profile.move_to.length],['Lina',2,20,'0933111111',0]);
 assert.deepEqual((await c.call('sup','select supervisor_team_orders($1,$2,30,null,null,null,30)',[c.teams.A,'open'])).rows.map(o=>o.id),[o2]);
 assert.deepEqual((await c.call('sup','select supervisor_team_orders($1,$2,30,null,null,null,30)',[c.teams.A,'delivered'])).rows.map(o=>[o.id,Number(o.my_share)]),[[o1,20]]);
 const earnings=await c.call('sup','select supervisor_team_earnings($1,30)',[c.teams.A]);
 assert.deepEqual([Number(earnings.credited),Number(earnings.expected),earnings.by_marketer.map(m=>[m.name,Number(m.amount)])],[20,10,[['Lina',20]]]);
 for(const q of ['select supervisor_home($1,30)','select supervisor_members($1,null,null,30,30,0)','select supervisor_team_orders($1,null,30,null,null,null,30)','select supervisor_team_earnings($1,30)'])
  await assert.rejects(c.call('supB',q,[c.teams.A]),/غير مسموح/,q);
 await assert.rejects(c.call('supB','select supervisor_member_profile($1)',[c.members.m1]),/غير مسموح/);
 await assert.rejects(c.call('m1','select supervisor_home($1,30)',[c.teams.A]),/غير مسموح/);
});
