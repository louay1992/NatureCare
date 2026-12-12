const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('wheel product rights are consumed through exactly one route', async t => {
  const c = await company('stockwheel');
  t.after(() => c.db.close());
  const { call, raw, who } = c;
  let seq = 8800;
  const key = () => id(seq++);
  const customer = { name: 'مستلمة الجائزة', phone: '0933111111', address: 'المزة شارع الاختبار' };
  const items = [{ product_id: id(4), qty: 2, profit: 2 }];
  const packet = (selection, it = items) => JSON.stringify([...it, { reward_voucher: selection }]);
  const quote = (selection, it = items, user = 'Mira') =>
    call(user, 'select commerce_quote_order($1,$2,$3)', [c.province, c.area, packet(selection, it)]);
  const submit = (q, selection, request = key()) =>
    call('Mira', 'select commerce_submit_order($1,$2,$3,$4,$5,$6)', [request, q.revision, c.province, c.area, JSON.stringify(customer), packet(selection)]);
  const claim = v => call('Mira', 'select marketer_reward_product_claim($1,$2)', [v, JSON.stringify({ ...customer, province_id: c.province, area_id: c.area })]);
  const issue = async (extra = {}, cost = 100) => {
    const campaign = await call('admin', 'select admin_reward_wheel_create($1)', [JSON.stringify({
      operation: key(), title: 'مخزون القرص', starts_at: new Date(Date.now() - 3600000).toISOString(),
      ends_at: new Date(Date.now() + 86400000).toISOString(), condition: 'orders', threshold: 1, spins_per_member: 1,
      bloom: { max_spins: 1, grace_days: 2, budget: 110, overhead: 10 },
      prizes: [{ kind: 'product_delivery', unit_cost: cost, label: 'هدية زيت', value: 1, quantity: 1, terms: {
        valid_days: 10, channels: ['personal'], units: 2, provinces: [c.province], product_id: id(4),
        wheel_stock: true, sale_profit: 8, ...extra,
      } }],
    })]);
    await call('admin', "select admin_reward_wheel_set_state($1,'active')", [campaign]);
    await c.sell('Mira', key());
    const state = await call('Mira', 'select marketer_reward_wheel()');
    const result = await call('Mira', 'select marketer_spin_reward_wheel($1,$2)', [campaign, state.next_request]);
    await call('admin', "select admin_reward_wheel_set_state($1,'closed')", [campaign]);
    return result.draw.id;
  };
  await c.marketer('Mira', key(), key(), 'Mira', '0900000401', c.teams.A, 'sup');
  await c.marketer('Rana', key(), key(), 'Rana', '0900000402', c.teams.A, 'sup');
  await raw('insert into subscription_owners(user_id) values($1)', [who('admin').uid]);

  await t.test('ownership, expiration, configured bonus, sale quantity, modes and promotions are server checks', async () => {
    for (const sale_profit of [0, -1, 51, 1.001]) await assert.rejects(issue({ sale_profit }), /ربحاً إضافياً/);
    await assert.rejects(issue({}, 15), /تكلفة الجائزة/);
    await assert.rejects(issue({}, 101), /الميزانية/);
    const plain = await issue({ wheel_stock: false });
    await assert.rejects(quote(plain + ':sale'), /مخزون القرص/);
    const v = await issue();
    const row = (await call('Mira', 'select marketer_reward_vouchers()')).find(x => x.id === v);
    assert.equal(row.terms.wheel_stock, true);
    assert.equal(row.terms.sale_profit, 8);
    await assert.rejects(quote(v + ':sale', items, 'Rana'), /حسابك/);
    await assert.rejects(quote(v + ':sale', [{ ...items[0], qty: 1 }]), /بكمية مطابقة/);
    await assert.rejects(quote(v + ':other'), /طريقة استخدام/);
    await assert.rejects(quote(v), /قناة/);
    const offer = await call('admin', 'select admin_save_offer(null,$1)', [JSON.stringify({ title: 'عرض', kind: 'discount', scope: 'products',
      product_ids: [id(4)], discount_type: 'percent', discount_value: 20, starts_at: new Date(Date.now() - 3600000).toISOString(),
      ends_at: new Date(Date.now() + 86400000).toISOString(), active: true })]);
    for (const use of ['sale', 'gift']) await assert.rejects(quote(v + ':' + use), /عروض منتجات/);
    await raw('update product_offers set active=false where id=$1', [offer.id]);
    await raw("update naturecare_private.reward_vouchers set expires_at=now()-interval '1 second' where id=$1", [v]);
    await assert.rejects(quote(v + ':sale'), /انتهت/);
    await assert.rejects(claim(v), /منتهية/);
  });
  await t.test('sale bonus is paid with delivery only, excluded from collection, and fully reversible one unit at a time', async () => {
    const v = await issue(), selection = v + ':sale', request = key();
    const q = await quote(selection);
    const plain = await call('Mira', 'select commerce_quote_order($1,$2,$3)', [c.province, c.area, JSON.stringify(items)]);
    assert.equal(q.total, plain.total);
    assert.equal(q.reward_voucher.wheel_use, 'sale');
    await assert.rejects(submit(q, v + ':gift'), /تغيّر/);
    const before = await c.balance('Mira');
    const order = await submit(q, selection, request);
    assert.equal(await submit(q, selection, request), order);
    assert.equal(await c.balance('Mira'), before);
    await assert.rejects(claim(v), /مستخدمة/);
    await assert.rejects(quote(v + ':gift'), /استُخدم/);
    const snapshot = async () => (await raw('select naturecare_private.marketer_tracking_snapshot($1,$2) as value', [who('Mira').uid, order]))[0].value;
    assert.equal((await snapshot()).profit, 20);
    await c.deliver(order);
    assert.equal(await c.balance('Mira'), before + 2 * (2 + 8));
    const [receipt] = await raw('select order_no,owed_amount from orders where id=$1', [order]);
    assert.equal(Number(receipt.owed_amount), Number(q.items_total));
    const report = async () => call('admin', 'select admin_profitability_report($1)', [JSON.stringify({ search: String(receipt.order_no), product: id(4) })]);
    for (const retained of [2, 1]) {
      const r = await report();
      assert.equal(Number(r.totals.expenses), retained * 8);
      const ctx = await call('admin', 'select order_return_context($1)', [order]);
      const part = JSON.stringify([{ item_id: ctx.items[0].item_id, qty: 1 }]);
      await call('admin', 'select order_return_submit($1,$2,$3,$4,$5,$6)', [key(), order, ctx.revision, part, 'إرجاع قطعة من المنتج', true]);
      assert.equal(await c.balance('Mira'), before + (retained - 1) * 10);
    }
    assert.equal(Number((await report()).totals.expenses), 0);
    assert.equal((await snapshot()).profit, 0);
    const history = (await call('Mira','select marketer_order_history()')).find(o => o.id === order);
    assert.equal(history.items[0].profit, 10);
    assert.equal(history.returns.reduce((n, r) => n + r.profit, 0), 20);
    await assert.rejects(quote(selection), /استُخدم/);
  });
  await t.test('modern checkout carries the signed purpose and a company-only profit', async () => {
    const v = await issue(), selection = v + ':sale', body = packet(selection, [{...items[0], profit: 0}]);
    const q = await call('Mira','select commerce_quote_order_v2($1,$2,$3,$4)', [c.province,c.area,body,'{}']);
    assert.equal(q.reward_voucher.wheel_use, 'sale');
    const order = await call('Mira','select commerce_submit_order_v2($1,$2,$3,$4,$5,$6,$7)',[key(),q.revision,c.province,c.area,JSON.stringify(customer),body,'{}']);
    const before = await c.balance('Mira');
    await c.deliver(order);
    assert.equal(await c.balance('Mira'), before + 16);
  });
  await t.test('delivering a free wheel gift creates no profit or points and never refunds a free item alone', async () => {
    const selection = (await issue()) + ':gift';
    const q = await quote(selection);
    const order = await submit(q, selection);
    const [free] = await raw('select i.id,c.marketer_points from order_item_capital c join order_items i on i.id=c.item_id where i.order_id=$1 and i.unit_price=0', [order]);
    assert.equal(Number(free.marketer_points), 0);
    const before = await c.balance('Mira');
    await c.deliver(order);
    assert.equal(await c.balance('Mira'), before + 4);
    await assert.rejects(call('admin','select order_return_preview($1,$2)', [order,JSON.stringify([{item_id:free.id,qty:2}])]), /معاً كاملة/);
  });
  await t.test('gift has a separate zero-price line, cancellation releases the right, standalone claim prevents sale', async () => {
    const v = await issue(), selection = v + ':gift';
    const q = await quote(selection);
    assert.equal(q.items.length, 2);
    assert.equal(q.items[1].unit_price, 0);
    assert.equal(q.items[1].profit, 0);
    const order = await submit(q, selection);
    assert.equal(Number((await raw('select sum(qty) qty from stock_reservations where reward_order_id=$1', [order]))[0].qty), 4);
    await call('Mira', "select marketer_cancel_order($1,$2,'assigned','إلغاء الطلب قبل التوصيل')", [key(), order]);
    const receipt = await claim(v);
    assert.equal(Number(receipt.reward_units), 2);
    await assert.rejects(quote(v + ':sale'), /استُخدم/);
  });
});
