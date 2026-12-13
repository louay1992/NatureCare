// «كشفي» for the supervisor on the real migration chain (PGlite): one statement of what came in and went out, each entry
// with its section, reference, reason, time and her balance before and after it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('her statement gives each entry its section, reference and balance before and after, newest first', async()=>{
 const c=await company('ssa');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.raw("select naturecare_private.ledger_add($1,'supervisor','admin_reward',100,null,null,'منحة',null,'test-reward')",[c.who('sup').uid]);
 await c.sell('m1',id(5001),2);
 await c.call('sup','select supervisor_voucher_send($1,$2,30,7,null,null)',[id(901),c.members.m1]);
 const s=await c.call('sup','select supervisor_statement($1,$2)',[50,null]);
 assert.deepEqual(s.entries.map(e=>[e.section,Number(e.amount),Number(e.balance_before),Number(e.balance_after)]),
  [['voucher',-30,120,90],['supervision',20,100,120],['admin',100,0,100]]);
});

test('her statement names each reference, shows what is held, pages by entry and is hers alone', async()=>{
 const c=await company('ssb');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.raw("select naturecare_private.ledger_add($1,'supervisor','admin_reward',100,null,null,'منحة',null,'test-reward')",[c.who('sup').uid]);
 const o=await c.sell('m1',id(5001),2);
 await c.call('sup','select supervisor_voucher_send($1,$2,30,7,null,null)',[id(901),c.members.m1]);
 const no=(await c.raw('select order_no from orders where id=$1',[o]))[0].order_no;
 const s=await c.call('sup','select supervisor_statement($1,$2)',[50,null]);
 assert.deepEqual(s.entries.map(e=>[e.direction,e.reference]),[['out','قسيمة إلى Lina'],['in','#'+no],['in',null]]);
 assert.equal(s.entries[2].reason,'منحة');
 assert.deepEqual([Number(s.balance),Number(s.held.vouchers),Number(s.held.total)],[90,30,30],'the voucher stays held until she uses it');
 assert.equal(Number(s.entries[0].balance_after),Number(s.balance));
 const first=await c.call('sup','select supervisor_statement($1,$2)',[2,null]);
 assert.equal(first.entries.length,2);
 const next=await c.call('sup','select supervisor_statement($1,$2)',[2,first.next_before]);
 assert.deepEqual([next.entries.length,next.entries[0].section,next.next_before],[1,'admin',null]);
 await assert.rejects(c.call('m1','select supervisor_statement($1,$2)',[50,null]),/غير مسموح/);
 assert.deepEqual((await c.call('supB','select supervisor_statement($1,$2)',[50,null])).entries,[],'another supervisor sees none of it');
});
