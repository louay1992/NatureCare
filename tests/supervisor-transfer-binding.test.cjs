// The supervisor's move of a marketer is bound to the file she reviewed (review round of PR #355 at ff2fc270, NC355-91):
// the team the marketer was in, her appointment as deputy (or none) and the latest change of her membership. A move opened
// on an older file is refused under the member's lock: no transfer, notice, end of an appointment or split change. A move
// reviewed again works, and the same move sent again once it is done is answered as is.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function setup(prefix){
 const c=await company(prefix);
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 const C=await c.save('team',null,{name:'Team C',join_code:prefix.toUpperCase()+'C2026',supervisor_email:c.emails.sup,default_margin:10});
 await c.marketer('m1',id(63),id(73),'Huda','0933000073',c.teams.A,'sup');
 const profile=()=>c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 const move=(key,f,team,why)=>c.call('sup','select marketer_transfer($1,$2,$3,$4,$5,$6,$7)',
  [key,c.members.m1,team,why,f.team_id,f.deputy?.id??null,f.revision]);
 const transfers=()=>c.count('select count(*) n from naturecare_private.membership_transfers where member_id=$1',[c.members.m1]);
 const notices=()=>c.count("select count(*) n from naturecare_private.leader_notices where kind='member_transferred'");
 const team=async()=>(await c.raw('select team_id from marketer_memberships where id=$1',[c.members.m1]))[0].team_id;
 return {c,C,profile,move,transfers,notices,team};
}

test('a move opened before she was moved elsewhere and promoted there is refused; one reviewed again works', async()=>{
 const {c,C,profile,move,transfers,notices,team}=await setup('stb');
 const seen=await profile();
 await c.call('sup','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.m1,c.teams.B,'قرب السكن']);
 const post=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.B]);
 const before={transfers:await transfers(),notices:await notices()};
 await assert.rejects(move(id(802),seen,C,'فريق أقرب'),e=>/تغيّر ملفها منذ فتحتِ النقل/.test(e.message));
 assert.deepEqual({transfers:await transfers(),notices:await notices()},before,'no transfer and no notice');
 assert.equal(await team(),c.teams.B,'she stays in B');
 assert.equal((await c.call('sup','select supervisor_deputy_state($1)',[c.teams.B])).pending?.id,post.id,'her promotion in B stays');
 const fresh=await profile();
 const done=await move(id(803),fresh,C,'فريق أقرب');
 assert.equal(done.from_team_id,c.teams.B,'reviewed on B, the move goes from B');
 assert.equal(await team(),C);
 assert.deepEqual(await move(id(803),fresh,C,'فريق أقرب'),done,'sent again once done, it is answered as is');
 assert.equal(await transfers(),before.transfers+1,'one transfer for the one move');
});

test('a move opened before an appointment on the same team is refused and leaves the appointment in place', async()=>{
 const {c,profile,move,transfers,team}=await setup('stc');
 const seen=await profile();
 const post=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(902),c.members.m1,20,c.teams.A]);
 const before=await transfers();
 await assert.rejects(move(id(804),seen,c.teams.B,'قرب السكن'),e=>/تغيّر ملفها منذ فتحتِ النقل/.test(e.message));
 assert.equal(await transfers(),before,'no transfer');
 assert.equal(await team(),c.teams.A);
 const live=(await c.raw('select cancelled_at,ended_at from naturecare_private.team_deputy_terms where id=$1',[post.id]))[0];
 assert.deepEqual(live,{cancelled_at:null,ended_at:null},'the appointment made after the move was opened is not ended');
 const fresh=await profile();
 assert.equal(fresh.deputy?.id,post.id,'her file now shows the appointment');
 assert.equal((await move(id(805),fresh,c.teams.B,'قرب السكن')).from_team_id,c.teams.A,'reviewed with it, the move goes through');
});

// NC355-93 (review of 107d290b): an operation id answers only for the file its move was reviewed on.
test('a committed move under one key is never answered for a move reviewed later; a newly reviewed move with its own key goes through', async()=>{
 const {c,C,profile,move,transfers,team}=await setup('std');
 const reasons=async()=>(await c.raw("select reason from naturecare_private.membership_events where member_id=$1 and kind='transferred' order by at,id",[c.members.m1])).map(r=>r.reason);
 // A to C committed under k1 (its answer lost), then she is brought back to A in another session.
 await move(id(811),await profile(),C,'فريق أقرب');
 await move(id(812),await profile(),c.teams.A,'رجوع');
 const back=await profile();
 await assert.rejects(move(id(811),back,C,'سبب جديد'),e=>/معرّف النقل استُخدم لعملية أخرى/.test(e.message),'k1 again on a newer file is not answered as done');
 assert.equal(await team(),c.teams.A);
 assert.equal(await transfers(),2);
 await move(id(813),back,C,'سبب جديد');
 assert.equal(await team(),C,'the move reviewed on the newer file, under its own key, goes through');
 assert.deepEqual(await reasons(),['فريق أقرب','رجوع','سبب جديد']);
 // Without the return: a fresh move from C under its own key goes through; k1 again is refused.
 await assert.rejects(move(id(811),await profile(),c.teams.B,'قرب السكن'),/معرّف النقل استُخدم لعملية أخرى/);
 await move(id(814),await profile(),c.teams.B,'قرب السكن');
 assert.equal(await team(),c.teams.B);
 assert.equal(await transfers(),4);
 assert.deepEqual((await reasons()).at(-1),'قرب السكن');
});
