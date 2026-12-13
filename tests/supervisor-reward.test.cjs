// «مشرفة NatureCare», the cash reward (owner's brief, section 7.1) on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function team(prefix){
 const c=await company(prefix);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.sell('m1',id(5001),2);
 return c;
}

test('a reward answers with its receipt, under the fixed reason «مكافأة من مشرفتكِ»', async()=>{
 const c=await team('rwa');
 const receipt=await c.call('sup','select earnings_team_reward($1,$2,8,$3)',[id(901),c.members.m1,'أحسنتِ']);
 assert.equal(receipt.reason,'مكافأة من مشرفتكِ');
});

test('the same operation again answers with the same receipt', async()=>{
 const c=await team('rwb');
 const first=await c.call('sup','select earnings_team_reward($1,$2,8,$3)',[id(901),c.members.m1,'أحسنتِ']);
 assert.deepEqual(await c.call('sup','select earnings_team_reward($1,$2,8,$3)',[id(901),c.members.m1,'أحسنتِ']),first);
});

test('an operation id never carries another reward', async()=>{
 const c=await team('rwc');
 await c.call('sup','select earnings_team_reward($1,$2,8,$3)',[id(901),c.members.m1,'أحسنتِ']);
 await assert.rejects(c.call('sup','select earnings_team_reward($1,$2,9,$3)',[id(901),c.members.m1,'أحسنتِ']),/رقم العملية/);
});
