const test = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('personal bulk profits are atomic and independent of team pricing', async t => {
  const c = await company('pbp');
  t.after(() => c.db.close());
  const { A } = c.teams;
  await c.marketer('m1', id(61), id(71), 'Lina', '0933000071', A, 'sup');
  const read = role => c.call(role, 'select marketer_profit_preferences()');
  const save = (role, rows, replace = false) => c.call(role, 'select marketer_save_profits_bulk($1::jsonb,$2)', [JSON.stringify(rows), replace]);
  const book = () => c.call('sup', 'select supervisor_pricing_book($1)', [A]);
  const before = await book();
  const plan = products => products.map(({ id, price, max_profit }) => ({ id, price, cap: max_profit, amount: 3, previous: null }));
  const [a, b] = plan((await c.call('m1', 'select commerce_catalog()')).products);
  const personal = plan((await c.call('sup', 'select supervisor_storefront_catalog()')).products);
  for (const rows of [[], [a,a], [a,{...b,amount:b.cap+1}], [a,{...b, price:0}], [a,{...b, cap:b.cap+1}],
      [a,{...b,amount:-1}], [a,{...b,amount:1.005}], [a,{...b,id:id(987)}]]) await assert.rejects(save('m1',rows));
  assert.deepEqual(await read('m1'), {});
  await c.call('m1','select marketer_save_profit($1,0)',[a.id]);
  await assert.rejects(save('m1',[b,a]), /المحفوظ/);
  await assert.rejects(save('m1',[b,{...a,previous:0}]), /المحفوظ/);
  await assert.rejects(save('m1',[b,{...a,previous:1}],true), /المحفوظ/);
  assert.deepEqual(await read('m1'), {[a.id]:0});
  assert.deepEqual(await save('sup',personal), {[a.id]:3,[b.id]:3});
  assert.deepEqual(await read('m1'), {[a.id]:0});
  assert.deepEqual(await save('m1',[b,{...a,amount:4,previous:0}],true),{[a.id]:4,[b.id]:3});
  assert.deepEqual(await read('sup'),{[a.id]:3,[b.id]:3});
  assert.deepEqual((await book()).products,before.products);
  await c.as('admin');
  await c.one('select admin_save_offer(null,$1::jsonb)', [JSON.stringify({
    title:'خصم',scope:'products',product_ids:[a.id],discount_type:'percent',discount_value:10,active:true,
  })]);
  const offer = plan((await c.call('m1','select commerce_catalog()')).products).find(r=>r.id===a.id);
  await assert.rejects(save('m1',[{...offer,previous:4}],true), /الأسعار/);
});
