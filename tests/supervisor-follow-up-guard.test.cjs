// Her follow-ups, reminders and escalations after a lost reply or a change of hands
// (supabase/migrations/20261214022300_supervisor_follow_up_guard.sql): a follow-up only ever reaches the supervisor
// who still leads the team (review NC355-77); a request key is the same request only with the same time or the same
// note (NC355-78, NC355-76).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const later=minutes=>new Date(Date.now()+minutes*60000).toISOString();
async function lateOrder(c,member,key){
 const o=await c.place(member,key,[{product_id:id(1),qty:1,profit:2}]);
 await c.raw("update orders set created_at=now()-interval '3 days' where id=$1",[o]);
 return o;
}

test('a follow-up never reaches a supervisor who no longer leads the team; an unchanged team still gets hers', async()=>{
 const c=await company('sfg');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 await c.marketer('m2',id(302),id(402),'مسوّقة 2','0933000102',c.teams.B,'supB');
 const a=await lateOrder(c,'m1',id(500)),b=await lateOrder(c,'m2',id(501)),b2=await lateOrder(c,'m2',id(502));
 const follow=(role,key,team,ref)=>c.call(role,'select supervisor_follow_up($1,$2,$3,$4,$5)',[key,team,'late_order',ref,later(60)]);
 const fired=role=>c.count("select count(*) n from naturecare_private.leader_notices where kind='follow_up' and user_id=$1",[c.who(role).uid]);
 const due=()=>c.raw("update naturecare_private.supervisor_follow_ups set due_at=now()-interval '1 minute' where cancelled_at is null and fired_at is null");
 const reason=async key=>(await c.raw('select cancel_reason from naturecare_private.supervisor_follow_ups where id=$1',[key]))[0].cancel_reason;
 const tick=async()=>(await c.raw('select naturecare_private.supervisor_follow_up_tick() n'))[0].n;
 await follow('sup',id(910),c.teams.A,a);
 await follow('supB',id(911),c.teams.B,b);
 // Team A passes to another supervisor before the time: her follow-up ends there and then.
 await c.raw('update sales_teams set supervisor_auth_id=$2 where id=$1',[c.teams.A,c.who('supB').uid]);
 assert.equal(await reason(id(910)),'obsolete');
 await due();
 assert.equal(await tick(),1,'only the unchanged team fires');
 assert.deepEqual([await fired('sup'),await fired('supB')],[0,1]);
 // A team stopped before the time: no notice either.
 await follow('supB',id(912),c.teams.B,b2);
 await c.raw('update sales_teams set active=false where id=$1',[c.teams.B]);
 assert.equal(await reason(id(912)),'obsolete');
 await due();
 assert.equal(await tick(),0);
 // The worker checks again on its own: a follow-up of someone who does not lead the team never fires.
 await c.raw(`insert into naturecare_private.supervisor_follow_ups(id,supervisor_auth_id,team_id,kind,ref_id,order_id,due_at)
  values($1,$2,$3,'late_order',$4,$4,now()-interval '1 minute')`,[id(913),c.who('sup').uid,c.teams.A,a]);
 assert.equal(await tick(),0);
 assert.deepEqual([await reason(id(913)),await fired('sup')],['obsolete',0]);
});

test('a follow-up sent again after a lost reply is the same one only at the same time; another time is a new request', async()=>{
 const c=await company('sfh');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await lateOrder(c,'m1',id(500));
 const follow=(key,at)=>c.call('sup','select supervisor_follow_up($1,$2,$3,$4,$5)',[key,c.teams.A,'late_order',o,at]);
 const hour=later(60),three=later(180);
 const first=await follow(id(910),hour);
 assert.deepEqual(await follow(id(910),hour),first,'the same time again is the same follow-up');
 await assert.rejects(follow(id(910),three),/بموعد آخر/,'never confirms a time it did not save');
 const changed=await follow(id(911),three);
 assert.equal(Date.parse(changed.due_at),Date.parse(three)-Date.parse(three)%60000,'the time saved is the one answered');
 const active=await c.raw('select id,due_at from naturecare_private.supervisor_follow_ups where cancelled_at is null');
 assert.deepEqual(active.map(f=>f.id),[id(911)]);
});

test('an escalation sent again after a lost reply is the same one only with the same note; an edited note is refused, never claimed sent', async()=>{
 const c=await company('sfi');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await lateOrder(c,'m1',id(500));
 const escalate=(key,note)=>c.call('sup','select supervisor_escalate($1,$2,$3,$4,$5)',[key,c.teams.A,'late_order',o,note]);
 const first=await escalate(id(930),'ثلاثة أيام بلا كابتن');
 assert.deepEqual(await escalate(id(930),'ثلاثة  أيام بلا كابتن '),first,'the same note again, spacing aside');
 await assert.rejects(escalate(id(930),'أربعة أيام بلا كابتن'),/ثلاثة أيام بلا كابتن/,'the note that arrived is named');
 await assert.rejects(escalate(id(931),'أربعة أيام بلا كابتن'),/ثلاثة أيام بلا كابتن/);
 assert.deepEqual((await c.raw('select note from naturecare_private.supervisor_escalations')).map(e=>e.note),['ثلاثة أيام بلا كابتن']);
});

test('a key sent again after another time replaced it is refused with the time in force, never confirmed (NC355-78 round trip)', async()=>{
 const c=await company('sfj');
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await lateOrder(c,'m1',id(500));
 const follow=(key,at)=>c.call('sup','select supervisor_follow_up($1,$2,$3,$4,$5)',[key,c.teams.A,'late_order',o,at]);
 const shown=async key=>(await c.raw("select to_char(due_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI') t from naturecare_private.supervisor_follow_ups where id=$1",[key]))[0].t;
 const hour=later(60),three=later(180);
 await follow(id(910),hour);
 await follow(id(911),three);
 const inForce=await shown(id(911));
 await assert.rejects(follow(id(910),hour),e=>/^لم تعد هذه المتابعة سارية؛ الموعد الساري الآن /.test(e.message)&&e.message.includes(inForce),
  'the replaced hour is never confirmed, and the time in force is named');
 assert.deepEqual((await c.raw('select id from naturecare_private.supervisor_follow_ups where cancelled_at is null')).map(f=>f.id),[id(911)]);
 await c.call('sup','select supervisor_follow_up_cancel($1)',[id(911)]);
 await assert.rejects(follow(id(911),three),e=>e.message==='لم تعد هذه المتابعة سارية؛ حدّثي القائمة ثم اختاري الموعد من جديد','nothing in force');
 const again=await follow(id(912),hour);
 assert.equal(again.id,id(912),'a new key is a new follow-up');
});
