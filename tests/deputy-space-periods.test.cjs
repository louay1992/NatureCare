// «مساحة نائبة المشرفة» on the real migration chain (PGlite): the rate change that waits beside the post in force, each
// post as one period from its start to its end, and what each post earned her, kept after it ends.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a waiting rate change shows beside the post in force; each post is a period that keeps its earnings after it ends', async()=>{
 const c=await company('dsp');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw(`update naturecare_private.team_deputy_terms set effective_at=now()-interval '2 days' where id=$1`,[term.id]);
 const o1=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o1);
 const o2=await c.place('m1',id(5002),[{product_id:id(1),qty:2,profit:20000}]);
 await c.call('sup','select supervisor_deputy_rate($1,$2,$3)',[id(902),c.teams.A,30]);

 const waiting=await c.call('m2','select marketer_deputy_space()');
 assert.deepEqual([waiting.post.kind,Number(waiting.post.rate),waiting.post.state],['promote',20,'active']);
 assert.deepEqual([waiting.next.kind,Number(waiting.next.rate),waiting.next.state],['rate',30,'pending']);
 assert.ok(new Date(waiting.next.effective_at)>new Date(),'the new rate starts later');
 assert.deepEqual(waiting.posts.map(p=>[p.team,Number(p.rate),p.ended_at,Number(p.credited),Number(p.waiting),Number(p.returned)]),
  [[waiting.post.team,20,null,2000,4000,0]]);
 assert.equal(waiting.posts[0].started_at,waiting.post.effective_at);

 await c.call('sup','select supervisor_deputy_remove($1,$2)',[c.teams.A,'تنظيم الفريق']);
 await c.deliver(o2);
 const after=await c.call('m2','select marketer_deputy_space()');
 assert.deepEqual([after.post,after.next],[null,null]);
 assert.deepEqual(after.posts.map(p=>[Number(p.rate),Number(p.credited),Number(p.waiting),p.close_reason,p.close_note]),
  [[20,6000,0,'removed','تنظيم الفريق']],'her orders before the end are hers, delivered after it');
 assert.ok(after.posts[0].ended_at,'the period ends when the post ended');
 assert.deepEqual(after.posts[0].rates.map(r=>[r.kind,Number(r.rate),r.state]),[['promote',20,'ended'],['rate',30,'cancelled']]);
});
