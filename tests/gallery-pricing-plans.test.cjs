const test = require('node:test');
const assert = require('node:assert/strict');
const {company, id} = require('./goals-fixture.cjs');

test('six gallery plans, revisions, cap, protected zero and personal seller isolation', async t => {
  const c = await company('gpp');
  t.after(() => c.db.close());
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  const read = who => c.call(who,'select seller_pricing_plans()');
  const save = (doc,role='admin') => c.call(role,'select admin_save_pricing_plan($1::jsonb)',[JSON.stringify(doc)]);
  const prefs = who => c.call(who,'select marketer_profit_preferences()');
  const before = await read('admin');
  assert.equal(before.percent.length,3);
  assert.equal(before.amount.length,3);
  assert.deepEqual(await read('m1'),before);
  assert.deepEqual(await read('sup'),before);
  await assert.rejects(read('cap1'));
  const catalog = async who => (await c.call(who,who==='sup'?'select supervisor_storefront_catalog()':'select commerce_catalog()')).products
    .map(p=>({id:p.id,price:p.price,cap:p.max_profit,previous:null}));
  const [first, second] = await catalog('m1');
  const [personal] = await catalog('sup');
  const commit = (who, rows, revision=1,kind='percent',slot=1,replace=false,reduce=false) =>
    c.call(who,'select seller_apply_pricing_plan($1::jsonb,$2,$3,$4,$5,$6)',[JSON.stringify(rows),replace,revision,kind,slot,reduce]);
  const put = async (...args) => (await commit(...args)).saved;
  const doc = {revision:1, kind:'amount',slot:1,name:'الربيع',limits:[first.price,first.price+1],values:[3,4,5]};
  for (const who of ['m1','sup','cap1']) await assert.rejects(save(doc,who),/صلاحية/);
  for (const invalid of [{slot:3},{slot:-1},{kind:'flat'},{name:before.amount[0].name},{name:'   '},{name:null},
    {limits:[1,1]},{limits:[2,1]},{limits:[-1,2]},{limits:[]},{values:[2]},{values:[1,1,1]},
    {values:[1,null,3]},{values:[1,2,-3]},{values:[1,2,3.001]},{values:['1',2,3]}])
    await assert.rejects(save({...doc,...invalid}));
  const expected = p=>Math.min(Math.round(p.price*0.12),Math.floor(p.cap));
  await assert.rejects(put('m1',[{...first,amount:expected(first)},{...second,amount:999}]),/قيمة الربح/);
  assert.deepEqual(await prefs('m1'),{});
  assert.deepEqual(await put('sup',[{...personal,amount:expected(personal)}]),{[personal.id]:expected(personal)});
  const next = await save(doc);
  assert.equal(next.revision,2);
  assert.deepEqual(await read('m1'),next);
  assert.deepEqual(next.percent,before.percent);
  await assert.rejects(save(doc),/تغيّرت/);
  await assert.rejects(put('m1',[{...first,amount:expected(first)}]),/تغيّرت/);
  await c.call('m1','select marketer_save_profit($1,0)',[first.id]);
  const row={...first,amount:3,previous:0};
  await assert.rejects(put('m1',[row],2,'amount'),/المحفوظ/);
  assert.deepEqual(await put('m1',[row],2,'amount',1,true),{[first.id]:3});
  assert.deepEqual(await prefs('sup'),{[personal.id]:expected(personal)});
  const last = await save({...doc,revision:2,kind:'percent',slot:0,values:[500,400,300]});
  const cap=Math.floor(first.cap);
  assert.deepEqual(await put('m1',[{...row,previous:3,amount:cap}],last.revision,'percent',0,true),{[first.id]:cap});
  await assert.rejects(put('m1',[{...row,amount:cap,previous:3}],last.revision,'percent',0,true),/المحفوظ/);
  await assert.rejects(c.call('m1','select * from naturecare_private.gallery_plans'));
  await assert.rejects(c.call('m1','select * from naturecare_private.gallery_receipt'));
  const undo=(who,ticket)=>c.call(who,'select seller_undo_pricing_plan($1)',[ticket]);
  const rollback = await commit('m1',[{...first,previous:cap,amount:0},{...second,amount:2}],3,'custom',null,true);
  await assert.rejects(undo('sup',rollback.ticket));
  assert.deepEqual(await undo('m1',rollback.ticket),{[first.id]:cap});
  await assert.rejects(undo('m1',rollback.ticket));
  const zero = await commit('m1',[{...first,previous:cap,amount:0}],3,'custom',null,true);
  const help = await commit('m1',[{...first,previous:0,amount:3}],3,'amount',1,true);
  await assert.rejects(undo('m1',zero.ticket));
  assert.deepEqual(await undo('m1',help.ticket),{[first.id]:0});
  const later=await commit('m1',[{...first,previous:0,amount:3},{...second,amount:2}],3,'custom',null,true);
  await c.call('m1','select marketer_save_profit($1,3)',[first.id]);
  await assert.rejects(undo('m1',later.ticket),/تغيّرت/);
  assert.deepEqual(await prefs('m1'),{[first.id]:3,[second.id]:2});
  const sup=await commit('sup',[{...personal,previous:expected(personal),amount:1}],3,'custom',null,true);
  assert.deepEqual(await undo('sup',sup.ticket),{[personal.id]:expected(personal)});
});
