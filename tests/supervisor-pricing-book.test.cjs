const test = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');
const { seedAccount, claims, userId } = require('./database-fixture.cjs');

const ROSE = id(1), OIL = id(4), NEW = id(9);
const row = (book, product) => book.products.find(p => p.id === product);
const pin = (kind, id, locked = true, mode) => ({ kind, id, locked, mode });

test('supervisor pricing book, pins and templates on the real catalogue', async t => {
  const c = await company('spb');
  t.after(() => c.db.close());
  const { A, B } = c.teams;
  const read = (team = A, role = 'sup') => c.call(role, 'select supervisor_pricing_book($1)', [team]);
  const change = (book, data, role = 'sup') => c.call(role,
    'select supervisor_pricing_preference($1,$2::jsonb,$3)', [book.team_id, JSON.stringify(data), book.revision]);
  const legacy = (products, margin) => c.call('sup', 'select commerce_set_margins($1,$2,$3)', [A, products, margin]);
  const defaults = margin => c.call('sup', 'select staff_set_default_margin($1,$2)', [A, margin]);
  const personal = () => c.call('sup', 'select supervisor_storefront_catalog()');
  const merchant = () => c.call('m1', 'select commerce_catalog()');
  await c.marketer('m1', id(61), id(71), 'Lina', '0933000071', A, 'sup');
  const category = row(await read(), ROSE).category_id;
  await c.as('admin');
  const oils = await c.save('category', null, { name: 'Oils' });
  await c.save('product', OIL, { category_id: oils, profit_cap: 20, published: true, description: 'Oil details',
    media: [{ kind: 'image', url: 'https://images.example/oil.png', alt: 'Oil' }] });
  await c.one('select admin_save_collection($1,$2::jsonb)', [id(80), JSON.stringify({
    name: 'مختارات', kind: 'curated', active: true, product_ids: [OIL, ROSE],
  })]);
  await c.one('select admin_save_offer(null,$1::jsonb)', [JSON.stringify({
    title: 'خصم موسمي', scope: 'products', product_ids: [ROSE], discount_type: 'percent', discount_value: 10, active: true,
  })]);
  const family = await c.one('select admin_save_product_options($1,$2::jsonb)', [ROSE, JSON.stringify({
    option_name: 'الحجم', options: [{ id: ROSE, value: '50 مل' }, { value: '100 مل', barcode: 'BOOK100' }],
  })]);
  const option = family.options[1].id;
  await c.raw("insert into product_relations(product_id,related_id,kind,position) values($1,$2,'alternative',0)", [OIL, ROSE]);
  await c.call('sup', 'select marketer_save_profit($1, 3)', [OIL]);

  await t.test('the actual gallery has photos, relationships, collections and all options at regular prices', async () => {
    const book = await read(), sale = await personal();
    assert.deepEqual([book.team_id, book.team, book.margin, book.min, book.max], [A, 'Team A', 10, 5, 15]);
    assert.deepEqual(book.products.map(p => [p.id, p.base, p.before, p.family, p.locked, p.custom]),
      [[OIL, 50, 55, false, false, false], [ROSE, 100, 110, true, false, false]]);
    assert.equal(book.catalog.team_id, A);
    for (const field of ['categories', 'collections', 'rankings', 'areas', 'provinces']) {
      assert.deepEqual(book.catalog[field], sale[field]);
    }
    assert.deepEqual(book.catalog.collections[0].product_ids, [OIL, ROSE]);
    assert.deepEqual(row(book.catalog, OIL).alternatives, [ROSE]);
    assert.deepEqual(row(book.catalog, OIL).media, row(sale, OIL).media);
    assert.equal(row(book.catalog, OIL).media[0].url, 'https://images.example/oil.png');
    assert.equal(row(sale, ROSE).price, 90);
    assert.equal(row(book.catalog, ROSE).price, 100);
    assert.deepEqual(row(book.catalog, ROSE).options.map(p => [p.id, p.price, p.available, p.offer]),
      [[ROSE, 100, true, undefined], [option, 100, false, undefined]]);
    await c.raw('update stock set qty=0 where product_id=$1', [OIL]);
    assert.equal((await read()).revision, book.revision, 'sold-out products stay in the price list');
    await c.raw('update products set active=false where id=$1', [ROSE]);
    const hidden = await read();
    assert.equal(hidden.products.length, 2);
    assert.equal(row(hidden.catalog, option).family.id, ROSE);
    assert.equal(row(hidden, ROSE).family, true);
    assert.notEqual(hidden.revision, book.revision);
    await c.raw('update products set active=true where id=$1', [ROSE]);
  });

  await t.test('ownership, stale revisions and private data are checked on both endpoints', async () => {
    const book = await read(), lock = pin('product', ROSE);
    for (const actor of ['supB', 'manager', 'admin', 'deputy', 'm1', 'cap1']) {
      await assert.rejects(read(A, actor), /غير مسموح/);
      await assert.rejects(change(book, lock, actor), /غير مسموح/);
    }
    await assert.rejects(read(B), /غير مسموح/);
    await assert.rejects(change({ ...book, revision: null }, lock), /تغيّر/);
    await assert.rejects(change(book, pin('product', option)), /أصل العائلة/);
    await assert.rejects(change(book, pin('category', id(991))), /تصنيف/);
    for (const mode of [null, 1, true, 'fixed', {}, []]) {
      await assert.rejects(change(book, pin('product', ROSE, true, mode)), /طريقة التثبيت/);
      await assert.rejects(change(book, pin('category', category, false, mode)), /طريقة التثبيت/);
    }
    for (const data of [null, [], {}, { ...lock, locked: 'true' }, { ...lock, amount: 5 }, { ...lock, team_id: B }]) {
      await assert.rejects(change(book, data), /راجعي/);
    }
    await c.raw('update products set price=60 where id=$1', [OIL]);
    await assert.rejects(change(book, lock), /تغيّر/);
    await c.raw('update products set price=50 where id=$1', [OIL]);
    await c.as('sup');
    for (const sql of ['select * from naturecare_private.supervisor_pricing_products',
      'select * from naturecare_private.supervisor_pricing_categories',
      'select * from naturecare_private.supervisor_category_prices',
      'select naturecare_private.supervisor_active_pin(null,null)',
      'select naturecare_private.supervisor_unit_price(100,10)',
      'select naturecare_private.supervisor_bands_valid(null,null)',
      'select * from naturecare_private.supervisor_pricing_templates',
      'select naturecare_private.supervisor_strategy_valid(null)',
      'select naturecare_private.supervisor_pricing_meta(null)',
      'select naturecare_private.supervisor_pricing_lock(null)',
      'select naturecare_private.supervisor_pricing_pins(null)']) {
      await assert.rejects(c.one(sql), /permission denied/);
    }
    await c.db.exec('reset role; set role anon');
    await assert.rejects(c.one('select supervisor_pricing_book(null)'), /permission denied/);
    await assert.rejects(c.one('select supervisor_pricing_preference(null,null,null)'), /permission denied/);
  });

  await t.test('templates are typed, revisioned and independently named per category and team', async () => {
    const save = { kind: 'save', category, name: '  Spring  ', rule: { kind: 'percent', rate: 11.25 } };
    const before = await read(), first = await change(before, save);
    const template = first.templates[0];
    assert.deepEqual(template, { id: template.id, category, name: 'Spring', rule: save.rule });
    assert.notEqual(first.revision, before.revision);
    assert.deepEqual(first.products, before.products, 'saving a template never applies it');
    await assert.rejects(change(before, save), /تغيّر/);
    for (const name of ['', ' \t ', 22, 'س'.repeat(61)]) await assert.rejects(change(first, { ...save, name }), /اسم/);
    for (const rate of [4, 15.01, 11.111]) await assert.rejects(change(first, { ...save, rule: { kind: 'percent', rate } }), /الهامش/);
    const boost = { kind: 'strategy', strategy: 'boost' };
    for (const rule of [null, { kind: 'amount', amount: 8, product: ROSE }, { kind: 'percent', rate: '10' },
      { ...save.rule, product: OIL }, { kind: 'strategy', strategy: 'margin' }, { kind: 'strategy' }, { strategy: 'boost' },
      { ...boost, amount: 12 }, { ...boost, category: oils }, { ...boost, core_only: true },
      { ...save.rule, coreOnly: true }, { ...save.rule, lowerOnly: true }]) {
      await assert.rejects(change(first, { ...save, rule }), /قالب/);
    }
    for (const flag of ['coreOnly', 'lowerOnly']) {
      for (const value of ['false', null, 0, 1, [], {}]) {
        await assert.rejects(change(first, { ...save, rule: { ...boost, [flag]: value } }), /قالب/);
      }
    }
    let book = first;
    for (const strategy of ['balanced', 'boost', 'fast']) {
      for (const flags of [{}, { coreOnly: true }, { lowerOnly: true }, { coreOnly: true, lowerOnly: true },
        { coreOnly: false, lowerOnly: false }]) {
        const rule = { kind: 'strategy', strategy, ...flags };
        const previous = book.revision;
        book = await change(book, { ...save, name: 'spring', rule });
        assert.notEqual(book.revision, previous);
        assert.deepEqual(book.templates, [{ id: template.id, category, name: 'spring', rule }]);
      }
    }
    assert.deepEqual((await read()).templates, book.templates);
    assert.deepEqual(book.products, before.products);
    book = await change(book, { ...save, category: oils });
    assert.equal(book.templates.length, 2);
    const other = await read(B, 'supB');
    assert.deepEqual(other.templates, []);
    const remove = { kind: 'delete', id: template.id };
    await assert.rejects(change(other, remove, 'supB'), /غير موجود/);
    book = await change(book, remove);
    assert.deepEqual(book.templates.map(v => v.category), [oils]);
    assert.deepEqual((await read()).templates, book.templates);
  });

  await t.test('six-rate templates require exact scopes, real preset labels and six bounded numeric entries', async () => {
    const defaults = { high: [14,12,11,10,9,8], balanced: [12,10,9,8,7,6], smart: [10,8,7,6.5,6,5] };
    const first = await read();
    assert.deepEqual(first.presets, defaults);
    const save = { kind: 'save', name: 'Spring', category: null,
      rule: { kind: 'bands', preset: 'high', rates: defaults.high, lowerOnly: true, coreOnly: false } };
    const general = b => b.templates.find(x => x.category === null);
    const template = rule => change(first, { ...save, rule });
    for (const bad of [undefined, '', {}, false]) await assert.rejects(change(first, { ...save, category: bad }), /تصنيف/);
    for (const extra of [{ lowerOnly: 0 }, { coreOnly: null }, { product: ROSE }, { category: null },
      { preset: 'margin' }, { preset: 'smart' }, { preset: undefined }, { rates: defaults.balanced }]) {
      await assert.rejects(template({ ...save.rule, ...extra }), /الشرائح/);
    }
    for (const rates of [null, {}, [], [10,10,10,10,10], [...defaults.high, 9], ...['9', null, [], {}, 4.99, 15.01, 7.111]
      .map(value => [9,9,9,9,9,value])]) {
      await assert.rejects(template({ kind: 'bands', preset: 'custom', rates }), /الشرائح/);
    }
    let b = await template(save.rule);
    const key = general(b).id;
    for (const rule of [{ kind: 'percent', rate: 10 }, { kind: 'strategy', strategy: 'boost', lowerOnly: true },
      { kind: 'bands', preset: 'custom', rates: [5,7.25,8,9,10,15] }, save.rule]) {
      b = await change(b, { ...save, rule, name: 'spring' });
      assert.deepEqual(general(b), { id: key, category: null, name: 'spring', rule });
      assert.equal(b.templates.length, 2, 'the same name in another category stays independent');
    }
    assert.deepEqual(b.products, first.products);
    const data = (presets, min=5, max=15) => ({ min, max, supervisor_price_presets: presets });
    const adminRead = async () => (await c.call('admin', 'select commerce_admin_data()')).settings;
    const settings = (packet, role='admin') => c.call(role, "select commerce_save('limits',null,$1)", [packet]);
    assert.deepEqual((await adminRead()).supervisor_price_presets, defaults);
    const updated = { ...defaults, high: [15,14,12.25,11,10,9] };
    for (const role of ['sup', 'manager', 'deputy', 'm1']) await assert.rejects(settings(data(updated), role), { code: 'PT403' });
    for (const malformed of [null, {}, { ...updated, other: updated.high }, { ...updated, smart: undefined },
      { ...updated, high: [5,5,5,5,5,15.01] }, { ...updated, smart: [6,7,8,9,10,'9'] },
      { ...updated, balanced: [7,7,8,8,9,7.125] }]) {
      await assert.rejects(settings(data(malformed)), /ست نسب/);
    }
    assert.equal((await read()).revision, b.revision);
    const preview = await c.call('sup', 'select supervisor_price_plan($1,$2,$3)',
      [A, { ...save.rule, category: null }, b.revision]);
    // The existing settings section, including the scoped grants, owns both
    // bounds and presets. A pricing user has no independent settings path.
    const editor = 'pricing-settings@test';
    await c.db.exec('reset role');
    await seedAccount(c.db, editor);
    await c.raw('insert into admins(email,auth_user_id,perms) values ($1,$2,$3)',
      [editor, userId(editor), ['console:settings:read']]);
    const asEditor = async route => {
      await c.db.exec('reset role; set role authenticated');
      await c.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",
        [claims(editor), '/rpc/' + route]);
    };
    await asEditor('console_section_data');
    const restricted = await c.one("select console_section_data('settings')");
    assert.deepEqual(restricted.settings.supervisor_price_presets, defaults);
    await asEditor('commerce_save');
    const write = () => c.one("select commerce_save('limits',null,$1)", [data(updated)]);
    await assert.rejects(write(), { code: 'PT403' });
    await c.raw('update admins set perms=$1 where auth_user_id=$2', [['console:settings:write'], userId(editor)]);
    await asEditor('commerce_save');
    await write();
    await c.db.exec("reset role; select set_config('request.path','',false),set_config('request.method','',false)");
    assert.deepEqual((await adminRead()).supervisor_price_presets, updated);
    await assert.rejects(change(b, save), /تغيّر/);
    await assert.rejects(c.call('sup', 'select supervisor_price_apply($1,$2,$3)',
      [A, { ...save.rule, category: null }, preview.revision]), /الشرائح|المعاينة/);
    const revised = await read();
    assert.deepEqual(revised.presets, updated);
    assert.deepEqual(general(revised).rule, { ...save.rule, preset: 'custom' }, 'frozen rates lose the old preset label');
    await assert.rejects(change(revised, save), /الشرائح/);
    await settings({ min: 7, max: 10 });
    const clamped = await read();
    assert.deepEqual(clamped.presets.high, [10,10,10,10,10,9]);
    assert.deepEqual(clamped.presets.smart, [10,8,7,7,7,7]);
    assert.deepEqual(general(clamped).rule.rates, defaults.high);
    assert.deepEqual((await adminRead()).supervisor_price_presets, updated);
    await settings(data(defaults));
    await change(await read(), { kind: 'delete', id: key });
  });

  await t.test('independent pins cover options and stop legacy override, reset and inheritance bypasses', async () => {
    const original = await read(), sale = await personal();
    const pinned = await change(original, pin('product', ROSE));
    assert.deepEqual([row(pinned, ROSE).margin, row(pinned, ROSE).locked, row(pinned, ROSE).custom], [10, true, true]);
    assert.deepEqual([row(pinned, ROSE).pin_mode, row(pinned, ROSE).pinned_amount], ['rate', null]);
    assert.deepEqual(pinned.locked_categories, []);
    assert.deepEqual((await read(B, 'supB')).products, original.products);
    await assert.rejects(change(original, pin('category', category)), /تغيّر/);
    const categoryToo = await change(pinned, pin('category', category));
    assert.deepEqual(categoryToo.locked_categories, [category]);
    assert.deepEqual(categoryToo.category_modes, { [category]: 'rate' });
    const onlyProduct = await change(categoryToo, pin('category', category, false));
    assert.equal(row(onlyProduct, ROSE).locked, true);
    for (const ids of [[option], [OIL, ROSE]]) await assert.rejects(legacy(ids, 12), /تثبيت/);
    await assert.rejects(legacy([OIL], 12.345), /منزلتين/);
    for (const [scope, margin] of [['selected', 11], ['inherit', null]]) {
      const review = await c.call('sup', 'select supervisor_team_pricing($1,$2,$3,$4)', [A, scope, [ROSE], margin]);
      await assert.rejects(c.call('sup', 'select supervisor_apply_pricing($1,$2,$3,$4,$5)',
        [A, scope, [ROSE], margin, review.revision]), /تثبيت/);
    }
    await legacy([OIL], 12);
    await legacy(null, 14);
    const updated = await read();
    assert.deepEqual(updated.products.map(p => [p.id, p.margin, p.custom]), [[OIL, 14, false], [ROSE, 10, true]]);
    assert.equal(await c.count('select count(*) n from team_product_margins where team_id=$1 and margin=10', [A]), 2);
    assert.deepEqual(row(await merchant(), ROSE).options.map(p => p.regular_price), [110, 110]);
    assert.deepEqual(await personal(), sale);
    assert.deepEqual(await c.call('sup', 'select marketer_profit_preferences()'), { [OIL]: 3 });
    const overlap = await change(updated, pin('category', category));
    const categoryOnly = await change(overlap, pin('product', ROSE, false));
    assert.equal(row(categoryOnly, ROSE).locked, false);
    assert.deepEqual(categoryOnly.locked_categories, [category]);
    await assert.rejects(legacy([option], 12), /تثبيت/);
  });

  await t.test('new arrivals in a pinned category retain their effective price on an old default change', async () => {
    await c.raw('insert into products(id,name,price,cost) values($1,$2,200,30)', [NEW, 'Serum']);
    await c.as('admin');
    await c.save('product', NEW, { category_id: category, profit_cap: 20, published: true, description: 'Serum', media: [] });
    assert.equal(row(await read(), NEW).before, 228);
    await defaults(8);
    const book = await read();
    assert.deepEqual([row(book, OIL).before, row(book, ROSE).before, row(book, NEW).before], [54, 110, 228]);
    assert.equal(row(book, NEW).custom, true);
    await legacy(null, 9);
    assert.equal(row(await read(), NEW).before, 228);
    await change(await read(), pin('category', category, false));
    await legacy([option], 11);
    assert.equal(row(await read(), ROSE).before, 111);
    await legacy(null, 10);
    assert.ok((await read()).products.every(p => p.margin === 10 && !p.custom));
  });

  await t.test('a category holds the original regular cash profit per family, underneath a separate rate pin', async () => {
    const changePrice = (product, price) => c.raw('update products set price=$2 where id=$1', [product, price]);
    const amounts = pin('category', category, true, 'amount');
    let book = await change(await read(), amounts);
    assert.deepEqual(book.category_modes, { [category]: 'amount' });
    assert.deepEqual([row(book, ROSE).pin_mode, row(book, ROSE).pinned_amount, row(book, ROSE).locked], ['amount', 10, false]);
    assert.equal(row(book, NEW).pinned_amount, 20);
    assert.deepEqual((await read(B, 'supB')).category_modes, {});
    await assert.rejects(change(book, pin('category', category, true, 'rate')), /ألغِي/);
    book = await change(book, pin('product', ROSE, true, 'rate'));
    assert.deepEqual([row(book, ROSE).pin_mode, row(book, ROSE).pinned_amount, row(book, ROSE).locked], ['rate', null, true]);
    await changePrice(ROSE, 125);
    await changePrice(NEW, 250);
    const repriced = await read();
    assert.deepEqual([row(repriced, ROSE).before, row(repriced, NEW).before], [138, 270]);
    assert.equal((await change(repriced, amounts)).revision, repriced.revision, 'retrying must never resnapshot');
    await assert.rejects(change(book, pin('product', ROSE, false)), /تغيّر/);
    const reverted = await change(repriced, pin('product', ROSE, false));
    const rose = row(reverted, ROSE);
    assert.deepEqual([rose.pin_mode, rose.pinned_amount, rose.before, rose.locked], ['amount', 10, 135, false]);
    assert.deepEqual(row(await merchant(), ROSE).options.map(p => p.regular_price), [135, 135]);
    const ownPin = await change(reverted, pin('product', ROSE, true, 'amount'));
    const released = await change(ownPin, pin('category', category, false));
    assert.equal(row(released, NEW).pin_mode, null);
    assert.equal(row(released, ROSE).pinned_amount, 10);
    assert.deepEqual(released.category_modes, {});
    assert.equal(await c.count('select count(*) n from naturecare_private.supervisor_category_prices where team_id=$1', [A]), 0);
    await changePrice(ROSE, 300);
    const outside = await read();
    assert.deepEqual([row(outside, ROSE).before, row(outside, ROSE).pinned_amount], [null, 10]);
    assert.equal(row(await merchant(), ROSE), undefined);
    assert.equal(row(await personal(), ROSE).regular_price, 300);
    await assert.rejects(change(outside, pin('category', category, true, 'rate')), /حدود الإدارة/);
    await change(outside, pin('product', ROSE, false));
    await legacy([ROSE], 10);
    assert.equal(row(await read(), ROSE).before, 330);
    await changePrice(ROSE, 100);
    await changePrice(NEW, 200);
    await legacy(null, 10);
  });

  await t.test('a rounded amount outside the actual floor cannot be pinned, and an empty category cannot snapshot', async () => {
    await c.as('admin');
    const empty = await c.save('category', null, { name: 'Empty' });
    await assert.rejects(change(await read(), pin('category', empty, true, 'amount')), /لا توجد منتجات/);
    await legacy([OIL], 5);
    await c.raw('update products set price=333.77 where id=$1', [OIL]);
    const book = await read();
    assert.equal(row(book, OIL).before, 350);
    await assert.rejects(change(book, pin('product', OIL, true, 'amount')), /حدود الإدارة/);
    await assert.rejects(change(book, pin('category', oils, true, 'amount')), /حدود الإدارة/);
    const rate = await change(book, pin('category', oils, true, 'rate'));
    assert.equal(row(rate, OIL).pin_mode, 'rate');
    await change(rate, pin('category', oils, false));
    await c.raw('update products set price=50 where id=$1', [OIL]);
    await legacy(null, 10);
  });

  await t.test('prices round once to whole SYP and a pinned amount is never rewritten to absorb fractional changes', async () => {
    const [{ prices }] = await c.raw(`select jsonb_agg(naturecare_private.supervisor_unit_price(base,rate) order by n) prices
      from (values (1,100,10.499),(2,100,10.50),(3,1750,6.50),(4,0.2,0),(5,9999999999.99,10)) x(n,base,rate)`);
    assert.deepEqual(prices, [110,111,1864,null,null]);
    const price = async base => {
      await c.raw('update products set price=$2 where id=$1', [OIL,base]);
      return read();
    };
    const book = await price(333.77);
    assert.equal(row(book, OIL).before, 367);
    const locked = await change(book, pin('product', OIL, true, 'amount'));
    assert.equal(row(locked, OIL).pinned_amount, 33.23);
    const whole = row(await price(334.77), OIL);
    assert.deepEqual([whole.before, whole.pinned_amount], [368,33.23]);
    const half = row(await price(335.27), OIL);
    assert.deepEqual([half.before, half.pinned_amount], [null,33.23]);
    assert.equal(row(await merchant(), OIL), undefined);
    const restored = await price(334.77);
    assert.equal(row(restored, OIL).before, 368);
    await change(restored, pin('product', OIL, false));
    await legacy(null, 10);
    const tiny = await price(0.2);
    assert.equal(row(tiny, OIL).before, null);
    await assert.rejects(change(tiny, pin('product', OIL)), /حدود الإدارة/);
    await price(50);
  });

  await t.test('a changed administration limit invalidates the book, never authorizes an out-of-range pin', async () => {
    const old = await read();
    await c.as('admin');
    await c.save('limits', null, { min: 11, max: 14 });
    await assert.rejects(change(old, pin('product', ROSE)), /تغيّر/);
    const revised = await read();
    assert.ok(revised.products.every(p => p.before === null));
    await assert.rejects(change(revised, pin('product', ROSE)), /حدود الإدارة/);
    await assert.rejects(change(revised, pin('category', category)), /حدود الإدارة/);
    await defaults(12);
    const restored = await change(await read(), pin('product', ROSE));
    assert.equal(row(restored, ROSE).before, 112);
    await c.raw('update sales_teams set active=false where id=$1', [A]);
    await assert.rejects(change(restored, pin('product', ROSE, false)), /غير مسموح/);
    await assert.rejects(read(), /غير مسموح/);
  });
});
