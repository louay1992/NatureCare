// «نائبة المشرفة», the rest of the flow (brief §6) on the real migration chain (PGlite): removal while a change waits, its
// reason, each party's own notice, the rate-change preview on the gross supervision, and the notice when a change takes effect.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('removing the deputy while a rate change waits ends both, keeps her reason and tells each party its own news', async()=>{
 const c=await company('sdf');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 await c.call('sup','select supervisor_deputy_rate($1,$2,$3)',[id(902),c.teams.A,25]);
 const state=await c.call('sup','select supervisor_deputy_remove($1,$2)',[c.teams.A,'تنظيم الفريق']);
 assert.deepEqual([state.current,state.pending],[null,null]);
 assert.deepEqual(state.history.map(h=>[h.kind,h.state,h.close_note]),[['rate','cancelled','تنظيم الفريق'],['promote','ended','تنظيم الفريق']]);
});

test('each party reads its own notice: the deputy keeps her earlier orders, the supervisor reads what she ended and why', async()=>{
 const c=await company('sdg');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 await c.call('sup','select supervisor_deputy_remove($1,$2)',[c.teams.A,'تنظيم الفريق']);
 const hers=await c.raw("select body from naturecare_private.marketer_notices where member_id=$1 and title='انتهاء منصب نائبة المشرفة'",[c.members.m2]);
 const mine=await c.raw("select body from naturecare_private.leader_notices where user_id=$1 and title='انتهاء منصب نائبة المشرفة'",[c.who('sup').uid]);
 assert.equal(hers.length,1);assert.equal(mine.length,1);
 assert.match(hers[0].body,/تبقى لكِ أرباح الطلبات/);
 assert.doesNotMatch(mine[0].body,/تبقى لكِ/);
 assert.match(mine[0].body,/انتهى منصب Rana نائبةً لفريق .+ بقراركِ.+السبب: تنظيم الفريق/);
});

test('the rate preview estimates on the gross supervision and keeps the orders before at the current rate', async()=>{
 const c=await company('sdh');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const o=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o);
 const p=await c.call('sup','select supervisor_deputy_rate_preview($1,$2)',[c.teams.A,25]);
 assert.deepEqual([Number(p.last_30_days),Number(p.last_30_days_share),Number(p.last_30_days_current_share),Number(p.current_rate)],[10000,2500,2000,20],
  'on the 10,000 of supervision, not on her 8,000 net');
 assert.match(p.message,/النسبة الجديدة 25% تسري من .+ الطلبات قبله تبقى على 20(\.00)?%/);
 assert.equal(Number((await c.call('sup','select supervisor_deputy_preview($1,$2)',[c.members.m1,20])).last_30_days),10000);
 await assert.rejects(c.call('sup','select supervisor_deputy_rate_preview($1,$2)',[c.teams.A,20]),/النسبة السارية/);
 await assert.rejects(c.call('supB','select supervisor_deputy_rate_preview($1,$2)',[c.teams.A,25]),/غير مسموح/);
});

test('when a promotion or a new rate takes effect both parties are told once', async()=>{
 const c=await company('sdi');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 const tick=async()=>Number((await c.raw('select naturecare_private.deputy_effect_tick() n'))[0].n);
 assert.equal(await tick(),0,'nothing before it takes effect');
 await c.raw("update naturecare_private.team_deputy_terms set effective_at=now()-interval '1 minute' where id=$1",[term.id]);
 assert.equal(await tick(),1);
 assert.equal(await tick(),0,'told once');
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='سرى منصب نائبة المشرفة'",[c.members.m2]),1);
 assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and title='سرى منصب نائبة المشرفة'",[c.who('sup').uid]),1);
});
