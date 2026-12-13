// The supervisor's stop and restart are bound to the file she reviewed (review round of PR #355 at 66b710d9,
// NC355-89/90): its team, her appointment as deputy (or none) and the latest change of her membership. A decision opened
// on an older file is refused under the member's lock, with no event, notice or split change; one opened again works.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a stop opened before a transfer or a new appointment is refused: no event, notice or change to her post', async()=>{
 const c=await company('sma');
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const seen=await c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 const stop=(f,key)=>c.call('sup','select supervisor_member_set_active($1,false,$2,$3,$4,$5)',[c.members.m1,'غياب طويل',f.team_id,f.deputy?.id??null,f.revision]);
 await c.call('sup','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.m1,c.teams.B,'قرب السكن']);
 const post=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.B]);
 const events=()=>c.count('select count(*) n from naturecare_private.membership_events where member_id=$1',[c.members.m1]);
 const before=await events();
 await assert.rejects(stop(seen),e=>/تغيّر ملفها منذ فتحتِ القرار/.test(e.message));
 assert.equal(await events(),before,'no event');
 assert.equal((await c.raw('select status from marketer_memberships where id=$1',[c.members.m1]))[0].status,'approved');
 assert.equal((await c.call('sup','select supervisor_deputy_state($1)',[c.teams.B])).pending?.id,post.id,'her promotion in B stays');
 const fresh=await c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 assert.equal((await stop(fresh)).status,'suspended','reviewed again on her file as it is, the stop goes through');
 assert.equal((await stop(fresh)).status,'suspended','and sent again it is answered as is');
 assert.equal(await events(),before+1,'one event for the one stop');
});

test('a restart opened on her first stop is refused once she was restarted and stopped again; one opened on the new stop works', async()=>{
 const c=await company('smr');
 await c.marketer('m1',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const set=(f,active,why)=>c.call('sup','select supervisor_member_set_active($1,$2,$3,$4,$5,$6)',[c.members.m1,active,why,f.team_id,f.deputy?.id??null,f.revision]);
 const profile=()=>c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 await set(await profile(),false,'غياب أول');
 const first=await profile();
 await set(first,true,'عادت من الغياب');
 await set(await profile(),false,'غياب ثان');
 const events=()=>c.count('select count(*) n from naturecare_private.membership_events where member_id=$1',[c.members.m1]);
 const before=await events();
 await assert.rejects(set(first,true,'عادت بعد الغياب الأول'),e=>/تغيّر ملفها منذ فتحتِ القرار/.test(e.message));
 assert.equal(await events(),before,'no event');
 assert.equal((await c.raw('select status from marketer_memberships where id=$1',[c.members.m1]))[0].status,'suspended');
 assert.equal((await set(await profile(),true,'عادت بعد الغياب الثاني')).status,'approved','reviewed on the second stop, the restart goes through');
 const last=(await c.raw("select kind,reason from naturecare_private.membership_events where member_id=$1 order by at desc,id desc limit 1",[c.members.m1]))[0];
 assert.deepEqual(last,{kind:'reactivated',reason:'عادت بعد الغياب الثاني'});
});
