// Run on the full migration chain. The requested direction can be absent from an
// entire unfiltered page; the cursor and before/after balances must still be exact.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('statement filters before pagination, preserving authoritative balances and the existing caller scope', async t=>{
  const c=await company('ssf');
  t.after(()=>c.db.close());
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  const credit=(n,key)=>c.raw("select naturecare_private.ledger_add($1,'supervisor','admin_reward',$2,null,null,'منحة',null,$3)",
    [c.who('sup').uid,n,key]);
  const send=(n,key)=>c.call('sup','select supervisor_voucher_send($1,$2,$3,7,null,null)',[id(key),c.members.m1,n]);
  const page=(direction,limit=30,before=null,role='sup')=>c.call(role,
    'select supervisor_statement_page(p_direction=>$1,p_limit=>$2,p_before=>$3)',[direction,limit,before]);

  await credit(100,'ssf-start');
  await send(30,901);
  await credit(7,'ssf-middle');
  await send(10,902);
  for(let i=0;i<31;i++) await credit(1,'ssf-'+i);
  const original=await c.call('sup','select supervisor_statement()');
  assert.deepEqual(original,await page('all',null));
  assert.ok(original.entries.slice(0,30).every(e=>e.direction==='in'));
  const out=await page('out',1);
  assert.deepEqual(out.entries.map(e=>[e.amount,e.balance_before,e.balance_after,e.reference]),
    [[-10,77,67,'قسيمة إلى Lina']]);
  assert.equal(out.next_before,out.entries[0].id);
  assert.deepEqual([out.balance,out.held,out.withdrawals],[original.balance,original.held,original.withdrawals]);

  // A new posting cannot shift the next page, duplicate a row or alter historical balances.
  await credit(2,'ssf-later');
  const older=await page('out',1,out.next_before);
  assert.deepEqual(older.entries.map(e=>[e.amount,e.balance_before,e.balance_after]),[[-30,100,70]]);
  assert.equal(older.next_before,null,'older credits alone must not offer another page');
  assert.deepEqual([...out.entries,...older.entries],original.entries.filter(e=>e.direction==='out'));
  const all=await page('all',200);
  const incoming=await page('in');
  const tail=await page('in',30,incoming.next_before);
  assert.deepEqual([...incoming.entries,...tail.entries],all.entries.filter(e=>e.direction==='in'));
  assert.equal(tail.next_before,null);
  assert.equal((await page('out',0)).entries.length,1);
  const none=await page('out',30,older.entries[0].id);
  assert.deepEqual([none.entries,none.next_before,none.balance],[[],null,all.balance]);
  for(const direction of [null,'','other']) await assert.rejects(page(direction),/اختاري/);
  await assert.rejects(page('out',30,null,'m1'),/غير مسموح/);
  await assert.rejects(page('in',30,null,'deputy'),/غير مسموح/);
  const other=await page('in',30,incoming.next_before,'supB');
  assert.deepEqual([other.entries,other.balance,other.next_before],[[],0,null]);
  assert.equal(await c.one("select has_function_privilege('anon','public.supervisor_statement_page(text,integer,bigint)','execute')"),false);
});
