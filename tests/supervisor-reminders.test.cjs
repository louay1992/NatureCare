// «تذكير» on the supervisor's inbox (supabase/migrations/20261214002100_supervisor_reminders.sql): she reminds the seller
// of a pending price or a late order, at most once every two hours per item, and sets a follow-up at a time she
// chooses for herself; both end once the item no longer waits (brief §8: «ألغ التذكير عند زوال السبب»).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const unread=(c,member)=>c.count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title like 'تذكير من مشرفتكِ%' and read_at is null",[member]);

test('the supervisor reminds the seller of a pending price at most once every two hours, and the reminder is read once the price is decided', async()=>{
 const c=await company('srm');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await c.place('m1',id(500),[{product_id:id(1),qty:1,profit:2}]);
 await c.raw('insert into naturecare_private.order_edit_requests(id,order_id,captain_id,membership_id,items) values($1,$2,$3,$4,$5::jsonb)',
  [id(600),o,id(2),c.members.m1,JSON.stringify([{product_id:id(4),qty:1,name:'Oil'}])]);
 const remind=(key,{role='sup',team=c.teams.A,kind='pricing',ref=id(600)}={})=>c.call(role,'select supervisor_remind($1,$2,$3,$4)',[key,team,kind,ref]);
 await assert.rejects(remind(id(901),{kind:'join_request'}),/قرارُكِ/);
 await assert.rejects(remind(id(901),{role:'supB'}),/غير مسموح/);
 const first=await remind(id(901));
 assert.deepEqual([first.kind,first.ref_id,first.count],['pricing',id(600),1]);
 assert.deepEqual(await remind(id(901)),first,'the same reminder sent again');
 await assert.rejects(remind(id(902)),/ذكّرتِها قبل قليل/);
 const notices=await c.raw("select body,order_id from naturecare_private.marketer_notices where member_id=$1 and title like 'تذكير من مشرفتكِ%'",[c.members.m1]);
 assert.deepEqual([notices.length,notices[0].order_id],[1,o]);
 assert.match(notices[0].body,/تسعير/);
 const item=(await c.call('sup','select supervisor_home($1,30)',[c.teams.A])).inbox.find(i=>i.kind==='pricing');
 assert.deepEqual([item.reminder.count,item.reminder.at,item.reminder.next_at>item.reminder.at],[1,first.at,true]);
 await c.raw("update naturecare_private.supervisor_reminders set created_at=created_at-interval '2 hours 1 minute'");
 assert.equal((await remind(id(902))).count,2);
 assert.equal(await unread(c,c.members.m1),2);
 await c.raw("update naturecare_private.order_edit_requests set status='rejected',decided_at=now() where id=$1",[id(600)]);
 assert.equal(await unread(c,c.members.m1),0);
 await assert.rejects(remind(id(903)),/لم يعد ينتظر/);
});

test('a follow-up she sets fires once when due, a new time replaces it, and it ends without firing once the order no longer waits', async()=>{
 const c=await company('srn');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await c.place('m1',id(500),[{product_id:id(1),qty:1,profit:2}]);
 await c.raw("update orders set created_at=now()-interval '3 days' where id=$1",[o]);
 const later=minutes=>new Date(Date.now()+minutes*60000).toISOString();
 const follow=(key,at,{role='sup'}={})=>c.call(role,'select supervisor_follow_up($1,$2,$3,$4,$5)',[key,c.teams.A,'late_order',o,at]);
 const item=async()=>(await c.call('sup','select supervisor_home($1,30)',[c.teams.A])).inbox.find(i=>i.kind==='late_order');
 const fired=()=>c.count("select count(*) n from naturecare_private.leader_notices where kind='follow_up' and user_id=$1",[c.who('sup').uid]);
 const tick=()=>c.raw('select naturecare_private.supervisor_follow_up_tick()');
 await assert.rejects(follow(id(910),later(-1)),/موعداً قادماً/);
 await assert.rejects(follow(id(910),later(8*24*60)),/سبعة أيام/);
 await assert.rejects(follow(id(910),later(60),{role:'supB'}),/غير مسموح/);
 const first=await follow(id(910),later(60));
 assert.deepEqual(await follow(id(910),later(60)),first,'the same follow-up sent again');
 await follow(id(911),later(120));
 assert.deepEqual([(await item()).follow_up.id,(await item()).follow_up.state],[id(911),'waiting']);
 assert.equal(await c.count('select count(*) n from naturecare_private.supervisor_follow_ups where cancelled_at is null'),1);
 await c.raw("update naturecare_private.supervisor_follow_ups set due_at=now()-interval '1 minute' where id=$1",[id(911)]);
 await tick();await tick();
 assert.equal(await fired(),1);
 assert.equal((await item()).follow_up.state,'due');
 await c.call('sup','select supervisor_follow_up_cancel($1)',[id(911)]);
 assert.equal((await item()).follow_up,null);
 await follow(id(912),later(30));
 await c.call('sup','select supervisor_remind($1,$2,$3,$4)',[id(920),c.teams.A,'late_order',o]);
 assert.equal(await unread(c,c.members.m1),1);
 await c.deliver(o);
 await c.raw("update naturecare_private.supervisor_follow_ups set due_at=now()-interval '1 minute' where id=$1",[id(912)]);
 await tick();
 assert.equal(await fired(),1,'no follow-up fires for an order that no longer waits');
 assert.deepEqual((await c.raw('select cancel_reason from naturecare_private.supervisor_follow_ups where id=$1',[id(912)]))[0],{cancel_reason:'resolved'});
 assert.equal(await unread(c,c.members.m1),0);
});
