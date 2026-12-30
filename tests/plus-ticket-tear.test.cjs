// Full seller journeys. Only clocks and delivery addresses are synthetic. net.calls is the fixture's local queue.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('A tear, an inbox tap and an explicit deposit share one sales ticket', async t => {
  const c = await company('tear', undefined, { availability: true });
  t.after(() => c.db.close());
  const { call, raw, who } = c;
  let seq = 1000;
  const key = () => id(++seq);
  const when = h => new Date(Date.now() + h * 3600000).toISOString();
  const tear = (role = 'Mira', action = 'next', campaign = null, ticket = null) =>
    call(role, 'select marketer_plus_tear($1,$2,$3)', [action, campaign, ticket]);
  const draw = (role, campaign, uid) => call(role, 'select marketer_plus_draw($1,$2,$3)',
    [uid ? 'deposit' : 'view', campaign, JSON.stringify(uid ? { uid } : {})]);
  const manage = (action, campaign = null, data = {}) =>
    call('admin', 'select admin_plus_draw($1,$2,$3)', [action, campaign, JSON.stringify(data)]);
  const notices = async (role, campaign) => (await call(role, 'select marketer_activity()')).notices
    .filter(n => n.plus_activity === 'draw' && n.plus_campaign === campaign && n.plus_ticket);
  const pending = async role => (await call(role, 'select marketer_activity()')).plus_ticket_pending;
  const history = role => call(role, 'select marketer_notice_history($1,$2)', [when(1), key()]);
  const made = async (extra = {}) => {
    const cfg = {
      name: 'قرعة المبيعات', start: when(0), end: when(1), close: when(2), draw: when(3), show: when(4),
      rule: 'order', min: 100, repeat: 'none', reminder: false, double: false,
      prizes: [{ type: 'cash', name: 'هدية', amount: 40, count: 1, cost: 40, grand: true, image: '' }],
      ...extra,
    };
    if (cfg.double) cfg.doubleStart = cfg.start;
    const { id: campaign } = await manage('create', null, { request: key(), cfg });
    await manage('publish', campaign);
    return campaign;
  };
  const close = campaign => raw(`update naturecare_private.plus_draws set ends_at=statement_timestamp(),
      closes_at=statement_timestamp(),draws_at=statement_timestamp(),shows_at=statement_timestamp() where id=$1`, [campaign]);
  const tick = () => raw('select naturecare_private.plus_draw_tick()');
  const push = async (role, ticket) => (await raw(`select payload from net.calls
    where payload->>'url'=$1 and payload->>$2=$3`, [
    '/marketer.html?notification=1&plus_campaign=' + ticket.id + '&plus_ticket=' + ticket.uid,
    role === 'sup' ? 'supervisor_user' : 'marketer_user', who(role).uid,
  ])).map(r => r.payload);
  const saleBySupervisor = async () => {
    const items = JSON.stringify([{ product_id: id(1), qty: 1, profit: 2 }]);
    const q = await call('sup', 'select supervisor_quote_sale($1,$2,$3)', [c.province, c.area, items]);
    const buyer = { name: 'هدى محمود', phone: '0933111111', address: 'المزة شارع الاختبار' };
    const order = await call('sup', 'select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
      [key(), q.revision, c.province, c.area, JSON.stringify(buyer), items]);
    await c.deliver(order);
  };
  await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
  await c.marketer('Mira', key(), key(), 'ميرا أحمد عباس', '0900000109', c.teams.A, 'sup');
  await c.marketer('Leen', key(), key(), 'لين إبراهيم', '0900000110', c.teams.A, 'sup');
  await raw("insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value");
  await raw("select native_device_action($1::uuid,'marketer',$2,'bind',$4,$3)", [key(), 'a'.repeat(64), who('Mira').uid, 'fcm-token-mira']);
  await call('sup', 'select save_sales_web_push_subscription($1,$2,$3)',
    ['https://web.push.apple.com/QmFzZTY0VXJsU2FmZVRva2Vu', 'x'.repeat(87), 'y'.repeat(22)]);

  // Verify this contract before opening a campaign or charging any test wallet.
  assert.equal(await tear(), null);
  assert.equal(await pending('Mira'), false);
  await t.test('server authority and no target guessing', async () => {
    const [grants] = await raw(`select has_function_privilege('anon',oid,'execute') anon,
      has_function_privilege('service_role',oid,'execute') service,has_function_privilege('authenticated',oid,'execute') signed
      from pg_proc where oid='public.marketer_plus_tear(text,uuid,uuid)'::regprocedure`);
    assert.deepEqual(grants, { anon: false, service: false, signed: true });
    for (const role of ['cap1', 'admin', 'manager', 'deputy']) await assert.rejects(tear(role), { code: '42501' });
    for (const args of [['deposit', key(), key()], ['next', key()], ['open', key()], ['tear'], [null]])
      await assert.rejects(tear('Mira', ...args));
  });

  await t.test('direct notification, no repeat on launch, safe replay after regular deposit', async () => {
    const campaign = await made();
    const draft = await c.place('Mira', key(), [{ product_id: id(1), qty: 1, profit: 2 }]);
    await c.sell('Mira', key(), 1, id(4)); // 50 is under the threshold.
    assert.equal(await tear(), null);
    assert.deepEqual(await notices('Mira', campaign), []);
    await c.deliver(draft);
    await tick();
    await tick();
    const inbox = await notices('Mira', campaign);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].kind, 'points');
    const uid = inbox[0].plus_ticket;
    assert.ok((await history('Mira')).some(n => n.plus_ticket === uid));
    assert.equal(await pending('Mira'), true);
    assert.equal(await pending('Leen'), false);
    assert.equal(await pending('sup'), false);
    const [order] = await raw('select order_no::text as no, delivered_at from orders where id=$1', [draft]);
    const open = () => tear('Mira', 'open', campaign, uid);
    const split = () => tear('Mira', 'tear', campaign, uid);
    const a = await open();
    assert.equal(await pending('Mira'), false);
    assert.equal(a.uid, uid);
    assert.equal(a.id, campaign);
    assert.equal(a.firstName, 'ميرا');
    assert.equal(a.status, 'attached');
    assert.equal(a.orderNo, order.no);
    assert.equal(Date.parse(a.deliveredAt), +new Date(order.delivered_at));
    assert.deepEqual([a.rule, a.amount, a.min, a.count, a.waiting, a.unseen], ['order', 100, 100, 0, 1, 0]);
    assert.ok(Date.parse(a.close) > Date.now());
    const [message, ...others] = await push('Mira', a);
    assert.ok(message);
    assert.equal(others.length, 0);
    assert.equal(message.order_id, undefined);
    assert.doesNotMatch(message.title + message.body, /[0-9٠-٩]|ميرا/);
    assert.equal(await tear(), null);
    assert.equal(await tear('Leen', 'open', campaign, uid), null);
    assert.equal(await tear('sup', 'tear', campaign, uid), null);
    assert.equal(await tear('Mira', 'tear', key(), uid), null);
    assert.equal((await open()).status, 'attached');
    for (let i = 0; i < 2; i++) assert.equal((await split()).status, 'saved');
    assert.equal((await open()).status, 'saved');
    assert.equal(await tear(), null);
    const current = await draw('Mira', campaign);
    assert.equal(current.count, 0);
    assert.deepEqual(current.tickets.map(t => [t.code, t.uid, t.deposited]), [[a.code, uid, false]]);
    for (let i = 0; i < 2; i++) assert.equal((await draw('Mira', campaign, uid)).count, 1);
    for (const replay of [await open(), await split()]) {
      assert.deepEqual([replay.uid, replay.code, replay.status, replay.count, replay.waiting], [uid, a.code, 'deposited', 1, 0]);
    }
    assert.equal((await manage('view', campaign)).events.filter(e => e.action === 'deposit').length, 1);
    assert.equal((await notices('Mira', campaign)).length, 1);
    assert.equal((await push('Mira', a)).length, 1);
    await close(campaign);
    assert.equal((await open()).status, 'deposited');
  });

  await t.test('a multiplied sale has one targeted notification, distinct presentations and no resurrection after a return', async () => {
    const campaign = await made({ double: true, doubleProduct: id(1), doubleName: 'Rose', doubleEnd: when(.5) });
    const order = await c.sell('Mira', key());
    const a = await tear();
    assert.equal(await pending('Mira'), true);
    const b = await tear();
    assert.equal(await pending('Mira'), false);
    assert.deepEqual([a.unseen, b.unseen, a.waiting, b.waiting], [1, 0, 2, 2]);
    assert.equal(a.orderNo, b.orderNo);
    assert.notEqual(a.uid, b.uid);
    assert.notEqual(a.seq, b.seq);
    assert.equal(await tear(), null);
    const inbox = await notices('Mira', campaign);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].plus_ticket, a.uid);
    assert.equal((await push('Mira', a)).length, 1);
    await manage('pause', campaign);
    assert.equal(await tear('Mira', 'tear', campaign, a.uid), null);
    await manage('resume', campaign);
    assert.equal((await tear('Mira', 'tear', campaign, a.uid)).status, 'saved');
    await c.giveBack(order);
    assert.equal(await tear('Mira', 'open', campaign, a.uid), null);
    assert.equal(await tear('Mira', 'tear', campaign, b.uid), null);
    await assert.rejects(draw('Mira', campaign, a.uid));
    await close(campaign);
  });

  await t.test('supervisor personal sale, aggregate threshold and the actual web notification', async () => {
    const campaign = await made({ rule: 'sum', min: 75 });
    await saleBySupervisor();
    await tick();
    const [notice] = await notices('sup', campaign);
    assert.ok(notice);
    assert.ok((await history('sup')).some(n => n.plus_ticket === notice.plus_ticket));
    assert.equal(await pending('sup'), true);
    assert.equal(await pending('Mira'), false);
    const a = await tear('sup', 'open', campaign, notice.plus_ticket);
    assert.deepEqual([a.firstName, a.rule, a.amount, a.orderNo, a.deliveredAt], ['هدى', 'sum', 75, null, null]);
    assert.equal((await push('sup', a)).length, 1);
    assert.equal(await pending('sup'), false);
    assert.equal(await tear('Mira', 'open', campaign, a.uid), null);
    assert.equal(await tear('sup'), null);
    await close(campaign);
    assert.equal(await tear('sup', 'open', campaign, a.uid), null);
    assert.equal(await tear('sup', 'tear', campaign, a.uid), null);
    await assert.rejects(draw('sup', campaign, a.uid));
  });
});
