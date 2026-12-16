// A new customer who joins a seller's store from her link is announced to the seller and to her team's supervisor
// (owner, 16 December 2026: «لازم يصل إشعار للمشرفة وللمسوقة بأنه زبون جديد من الرابط»).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer link notices | the marketer and her supervisor hear of a new customer once',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await c.db.exec('reset role');
 const marketer=await c.raw("select kind,title,body from naturecare_private.marketer_notices where member_id=$1 and title like '%زبون جديد%'",[c.members.Sara]);
 assert.equal(marketer.length,1);
 assert.match(marketer[0].body,/أحمد/);
 assert.match(marketer[0].body,/رابط/);
 const leader=await c.raw(`select n.title,n.body,n.team_id from naturecare_private.leader_notices n
  join sales_teams t on t.supervisor_auth_id=n.user_id where t.id=$1 and n.kind='customer_joined'`,[c.teams.A]);
 assert.equal(leader.length,1);
 assert.equal(leader[0].team_id,c.teams.A);
 assert.match(leader[0].body,/أحمد/);
 assert.match(leader[0].body,/Sara/);
});

test('customer link notices | each store hears of her once, even when she switches away and back',async t=>{
 const {c,codes,publish,customer,call}=await shop(t);
 await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
 const lina=await publish('Lina','معرض لينا');
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await call(ahmad,'select customer_link($1,true)',[lina]);
 await call(ahmad,'select customer_link($1,true)',[codes.sara]);
 await c.db.exec('reset role');
 const count=async member=>(await c.raw("select count(*)::int n from naturecare_private.marketer_notices where member_id=$1 and title like '%زبون جديد%'",[member]))[0].n;
 assert.equal(await count(c.members.Sara),1);
 assert.equal(await count(c.members.Lina),1);
 assert.equal((await c.raw("select count(*)::int n from naturecare_private.leader_notices where kind='customer_joined'"))[0].n,2);
});
