// The supervisor's cash reward and voucher are bound to the file she reviewed (review round of PR #355 at 107d290b,
// NC355-94): the team the marketer is in and the latest change of her membership. One sent on an older file is refused
// under the member's lock with no debit, hold or notice; one reviewed again works, and a committed one answers with its
// receipt.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function setup(prefix){
 const c=await company(prefix);
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 await c.marketer('m1',id(64),id(74),'Salma','0933000074',c.teams.A,'sup');
 await c.sell('m1',id(5011),2);
 const profile=()=>c.call('sup','select supervisor_member_profile($1)',[c.members.m1]);
 const balance=async()=>Number((await c.call('sup','select supervisor_reward_quote($1,0)',[c.members.m1])).available);
 const notices=()=>c.count('select count(*) n from naturecare_private.marketer_notices where member_id=$1',[c.members.m1]);
 const transfer=()=>c.call('sup','select marketer_transfer($1,$2,$3,$4)',[id(821),c.members.m1,c.teams.B,'قرب السكن']);
 return {c,profile,balance,notices,transfer};
}

test('a reward reviewed on her file in A is refused once she was moved to B: no debit or notice; one reviewed again works', async()=>{
 const {c,profile,balance,notices,transfer}=await setup('rbd');
 const seen=await profile();
 const quote=await c.call('sup','select supervisor_reward_quote($1,$2)',[c.members.m1,5.25]);
 assert.deepEqual({team:quote.team_id,revision:quote.revision},{team:seen.team_id,revision:seen.revision},'the quote names the file it was made on');
 const reward=(key,f)=>c.call('sup','select earnings_team_reward($1,$2,$3,$4,$5,$6)',[key,c.members.m1,5.25,'أحسنتِ في A',f.team_id,f.revision]);
 await transfer();
 const before={balance:await balance(),notices:await notices()};
 await assert.rejects(reward(id(921),seen),e=>/تغيّر ملفها منذ راجعتِ المكافأة/.test(e.message));
 assert.deepEqual({balance:await balance(),notices:await notices()},before,'no debit and no notice');
 assert.equal(await c.count('select count(*) n from naturecare_private.team_reward_receipts where member_id=$1',[c.members.m1]),0);
 const fresh=await profile();
 const receipt=await reward(id(922),fresh);
 assert.equal(receipt.team_id,c.teams.B,'reviewed on B, the reward is recorded on B');
 assert.deepEqual(await reward(id(922),fresh),receipt,'sent again once done, it answers with its receipt');
 assert.equal(Math.round((before.balance-await balance())*100),525,'debited once');
});

test('a voucher reviewed on her file in A is refused once she was moved to B: no hold or notice; one reviewed again works', async()=>{
 const {c,profile,balance,notices,transfer}=await setup('vbd');
 const seen=await profile();
 const send=(key,f)=>c.call('sup','select supervisor_voucher_send($1,$2,$3,$4,$5,$6,$7,$8)',[key,c.members.m1,5.25,7,null,'لطلبكِ في A',f.team_id,f.revision]);
 const vouchers=()=>c.count('select count(*) n from naturecare_private.supervisor_vouchers where member_id=$1',[c.members.m1]);
 await transfer();
 const before={balance:await balance(),notices:await notices(),vouchers:await vouchers()};
 await assert.rejects(send(id(931),seen),e=>/تغيّر ملفها منذ راجعتِ القسيمة/.test(e.message));
 assert.deepEqual({balance:await balance(),notices:await notices(),vouchers:await vouchers()},before,'no hold, notice or voucher');
 const fresh=await profile();
 const receipt=await send(id(932),fresh);
 assert.deepEqual(await send(id(932),fresh),receipt,'sent again once done, it answers with its receipt');
 assert.equal((await c.raw('select team_id from naturecare_private.supervisor_vouchers where id=$1',[id(932)]))[0].team_id,c.teams.B);
 assert.equal(Math.round((before.balance-await balance())*100),525,'held once');
});
