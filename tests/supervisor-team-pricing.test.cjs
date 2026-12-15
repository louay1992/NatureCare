const test = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('team pricing is scoped, previewed, preserves exceptions and never reprices earlier orders', async t => {
  const c = await company('stp');
  t.after(() => c.db.close());
  const team = c.teams.A;
  const read = (scope, ids = null, margin = null, role = 'sup') =>
    c.call(role, 'select supervisor_team_pricing($1,$2,$3,$4)', [team, scope, ids, margin]);
  const apply = (scope, ids, margin, review, role = 'sup') =>
    c.call(role, 'select supervisor_apply_pricing($1,$2,$3,$4,$5)', [team, scope, ids, margin, review.revision]);
  const snapshot = order => c.raw('select to_jsonb(s) from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1', [order]);

  const member = await c.marketer('m1', id(63), id(73), 'Huda', '0933000073', team, 'sup');
  const order = await c.place('m1', id(661), [{ product_id: id(1), qty: 1, profit: 2 }]);
  const old = await snapshot(order);
  assert.equal(old.length, 1);
  const limits = await read('limits');
  assert.deepEqual([limits.team_id, limits.min, limits.max, limits.margin], [team, 5, 15, 10]);
  assert.equal(limits.products, undefined);
  const catalog = await read('catalog');
  assert.deepEqual(catalog.products.map(p => [p.name, p.base, p.before, p.custom]), [['Oil', 50, 55, false], ['Rose', 100, 110, false]]);
  for (const role of ['supB', 'manager', 'deputy', 'm1']) await assert.rejects(read('catalog', null, null, role), /غير مسموح/);
  await assert.rejects(read('selected', null, 12), /اختاري/);
  await assert.rejects(read('selected', [id(1), id(1)], 12), /تغيّرت/);
  await assert.rejects(read('selected', [id(999)], 12), /تغيّرت/);
  await assert.rejects(read('inherit', [id(1)]), /تغيّرت/);
  await assert.rejects(read('default', [id(1)], 12), /راجعي/);
  for (const margin of [null, 4, 12.345, 16]) await assert.rejects(read('default', null, margin), /الهامش/);
  const review = await read('selected', [id(1)], 12.25);
  assert.deepEqual(review.products.map(p => [p.name, p.before, p.after]), [['Rose', 110, 112]]);
  await assert.rejects(apply('selected', [id(1)], 12.25, review, 'supB'), /غير مسموح/);
  await assert.rejects(apply('selected', [id(4)], 12.25, review), /المعاينة/);
  await assert.rejects(apply('selected', [id(1)], 12, review), /المعاينة/);
  await assert.rejects(apply('default', null, 12.25, review), /المعاينة/);
  const outdated = await read('default', null, 8);
  const saved = await apply('selected', [id(1)], 12.25, review);
  assert.deepEqual(saved, { team_id: team, scope: review.scope, revision: review.revision, margin: 12.25 });
  await assert.rejects(apply('default', null, 8, outdated), /المعاينة/);
  const def = await read('default', null, 8);
  assert.deepEqual(def.products.map(p => [p.name, p.before, p.after]), [['Oil', 55, 54]]);
  await apply('default', null, 8, def);
  assert.deepEqual((await read('catalog')).products.map(p => [p.margin, p.before, p.custom]), [[8, 54, false], [12.25, 112, true]]);
  const group = [id(1), id(4)];
  await apply('selected', group, 15, await read('selected', group, 15));
  assert.deepEqual((await read('catalog')).products.map(p => p.before), [58, 115]);
  const reset = await read('inherit', group);
  assert.deepEqual(reset.products.map(p => p.after), [54, 108]);
  await apply('inherit', group, null, reset);
  assert.deepEqual((await read('catalog')).products.map(p => [p.before, p.custom]), [[54, false], [108, false]]);
  assert.deepEqual(await snapshot(order), old);
  assert.equal((await c.call('supB', 'select supervisor_team_pricing($1,$2,null,null)', [c.teams.B, 'limits'])).margin, 10);

  const blocker = (role, m = member) => c.call(role, 'select supervisor_transfer_order($1,$2)', [m, order]);
  const detail = await blocker('sup');
  assert.deepEqual(detail.items, [{ name: 'Rose', qty: 1 }]);
  assert.equal(detail.team, 'Team A');
  assert.equal(detail.waiting, false);
  assert.equal(detail.customer_phone, undefined);
  await assert.rejects(blocker('supB'), /غير مسموح/);
  await assert.rejects(blocker('sup', id(999)), /غير مسموح/);
  await c.deliver(order);
  await assert.rejects(blocker('sup'), /أُغلق/);
  // A product family is priced once, including all its options. Child IDs
  // never create a second exception just for one size.
  const family = await c.call('admin', 'select admin_save_product_options($1,$2::jsonb)', [id(4), JSON.stringify({
    option_name: 'الحجم', options: [{ id: id(4), value: '50 مل' }, { value: '100 مل', barcode: 'TEAM100' }],
  })]);
  const option = family.options[1].id;
  const families = await read('catalog');
  assert.equal(families.products.length, 2);
  assert.equal(families.products.find(p => p.id === id(4)).family, true);
  await assert.rejects(read('selected', [option], 12), /تغيّرت/);
  const selection = await read('selected', group, 12);
  const familyRow = selection.products.find(p => p.id === id(4));
  assert.ok(familyRow.category_id);
  assert.deepEqual(familyRow.members.slice().sort(), [id(4), option].sort());
  await c.raw('update products set active=false where id=$1', [id(4)]);
  const hidden = await read('selected', group, 12);
  assert.deepEqual(hidden.products.find(p => p.id === id(4)).members, [option]);
  await assert.rejects(apply('selected', group, 12, selection), /المعاينة/);
  await c.raw('update products set active=true where id=$1', [id(4)]);
  const variants = () => c.count('select count(*) n from team_product_margins where team_id=$1 and product_id=any($2::uuid[]) and margin=12',
    [team, [option, id(4)]]);
  await apply('selected', [id(4)], 12, await read('selected', [id(4)], 12));
  assert.equal(await variants(), 2);
  await apply('inherit', [id(4)], null, await read('inherit', [id(4)]));
  assert.equal(await variants(), 0);
  const stalePrice = await read('selected', [id(1)], 12);
  await c.raw('update products set price=105 where id=$1', [id(1)]);
  await assert.rejects(apply('selected', [id(1)], 12, stalePrice), /المعاينة/);
  assert.deepEqual(await snapshot(order), old);
  await c.raw('update products set price=0.1 where id=$1', [id(1)]);
  const blocked = await read('selected', group, 12);
  assert.equal(blocked.products.find(p => p.id === id(1)).after, null);
  await assert.rejects(apply('selected', group, 12, blocked), /التقريب/);
  assert.equal(await variants(), 0, 'a blocked row prevents a partial group write');
  await c.raw('update products set price=105 where id=$1', [id(1)]);
  const request = () => c.call('sup', 'select supervisor_team_request($1,$2,$3,$4)', [id(900), 'فريق ثالث', '001234', 9]);
  const session = await request();
  assert.equal(session.teams.length, 1);
  assert.deepEqual(session.pending_team_requests.map(r => [r.id, r.join_code, r.status]), [[id(900), '001234', 'pending']]);
  assert.equal((await request()).pending_team_requests.length, 1);
  await c.db.exec('reset role;set role anon');
  await assert.rejects(c.one("select supervisor_team_pricing($1,'catalog',null,null)", [team]), /permission denied/);
  await assert.rejects(c.one("select supervisor_apply_pricing($1,'default',null,8,null)", [team]), /permission denied/);
  await assert.rejects(c.one('select supervisor_transfer_order($1,$2)', [member, order]), /permission denied/);
});
