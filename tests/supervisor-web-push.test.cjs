const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('web-only supervisor, owner changes, dual delivery and revocation on the migration chain', async t => {
  const c = await company('swp', null, { availability: true });
  t.after(() => c.db.close());
  const me = c.who('sup').uid, team = c.teams.A;
  await c.marketer('m', id(61), id(71), 'Lina', '0933000071', team, 'sup');
  const order = await c.place('m', id(5001), [{ product_id: id(1), qty: 2, profit: 2 }]);
  const endpoint = 'https://web.push.apple.com/QmFzZTY0VXJsU2FmZVRva2Vu', key = 'x'.repeat(87), auth = 'y'.repeat(22);
  const bind = (role, url = endpoint, proof = auth) =>
    c.call(role, 'select save_sales_web_push_subscription($1,$2,$3)', [url, key, proof]);
  const remove = (role, binding) => c.call(role, 'select remove_sales_web_push_subscription($1,$2)', [endpoint, binding]);
  const targets = (role = 'sup') => c.raw('select binding_id from supervisor_web_push_targets($1)', [c.who(role).uid]);
  const resolve = (notice, binding, role = 'sup') =>
    c.call(role, 'select supervisor_web_follow_destination($1,$2)', [notice, binding]);
  await c.raw("insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value");
  async function send(expected, sensitive = false) {
    await c.raw("select naturecare_private.leader_notify($1,'follow_up','Private title','Private body',$2,null,$3,null,$4)", [me, team, order, sensitive]);
    const [{ id: notice }] = await c.raw("select id from naturecare_private.leader_notices where user_id=$1 and kind='follow_up' order by created_at desc limit 1", [me]);
    const calls = await c.raw("select payload from net.calls where payload->>'tag'=$1", ['supervisor-' + notice]);
    assert.equal(calls.length, expected);
    if (expected) {
      const msg = calls[0].payload;
      assert.equal(msg.supervisor_user, me);
      assert.equal(msg.marketer_user, undefined);
      assert.equal(msg.url, '/marketer.html?notification=1' + (sensitive ? '' : '&team_notice=' + notice));
      assert.ok(!JSON.stringify(msg).includes(order) && !JSON.stringify(msg).includes(team));
      assert.doesNotMatch(JSON.stringify(msg), /Private|Lina|0933000071/);
    }
    return notice;
  }
  await send(0);
  await assert.rejects(c.call('sup','select save_marketer_push_subscription($1,$2,$3)',[endpoint,key,auth]), /غير مسموح/);
  for (const role of ['admin','cap1','manager','deputy']) await assert.rejects(bind(role), /غير مسموح/);
  await assert.rejects(bind('sup','https://example.invalid/'), /غير صالحة/);
  await assert.rejects(bind('sup',endpoint,''), /غير صالحة/);
  await assert.rejects(c.call('sup','select * from supervisor_web_push_targets($1)',[me]), /permission denied/);
  const initial = await bind('sup'), binding = initial.binding_id;
  assert.deepEqual(initial, { account_id: me, app_scope: 'supervisor', binding_id: binding });
  assert.deepEqual(await bind('sup'), initial);
  assert.deepEqual(await targets(), [{ binding_id: binding }]);
  assert.deepEqual(await targets('supB'), []);
  assert.deepEqual(await c.raw('select * from marketer_web_push_targets($1)',[me]), []);
  assert.deepEqual(await c.raw('select * from web_push_targets(true,null)'), []);
  const follow = await send(1);
  assert.deepEqual(await resolve(follow,binding), { team, record: order });
  assert.equal(await resolve(follow,id(967)), null);
  assert.equal(await resolve(follow,binding,'supB'), null);
  assert.equal(await resolve(await send(1,true),binding), null);
  await assert.rejects(bind('m',endpoint,'z'.repeat(22)), /مرتبط/);
  await assert.rejects(c.call('cap1','select save_push_subscription($1,$2,$3)',[endpoint,key,auth]), /مرتبط/);
  await remove('supB',binding);
  assert.deepEqual(await targets(), [{ binding_id: binding }]);
  const member = await bind('m');
  assert.equal(member.app_scope,'marketer');
  assert.notEqual(member.binding_id,binding);
  assert.deepEqual(await targets(), []);
  assert.equal(await resolve(follow,binding), null);
  await send(0);
  const next = await bind('sup');
  assert.notEqual(next.binding_id,binding);
  await remove('sup',binding);
  assert.deepEqual(await targets(), [{ binding_id: next.binding_id }]);
  await c.raw("select native_device_action($1,'supervisor',$2,'bind',$3,$4,null,null)",[id(7312),'b'.repeat(64),'token'.repeat(8),me]);
  await send(1);
  await c.raw("update owner_private.runtime_state set maintenance=true where id");
  assert.deepEqual(await targets(), []);
  await c.raw("update owner_private.runtime_state set maintenance=false where id");
  await c.raw("update sales_teams set active=false where id=$1",[team]);
  assert.deepEqual(await targets(), []);
  assert.equal(await resolve(follow,next.binding_id),null);
  await assert.rejects(bind('sup'),/غير مسموح/);
  await c.raw("update sales_teams set active=true where id=$1",[team]);
  await remove('sup',next.binding_id);
  assert.deepEqual(await targets(), []);
  await send(1); // The phone remains registered.
  await c.db.exec('reset role; set role anon');
  await assert.rejects(c.db.query('select save_sales_web_push_subscription($1,$2,$3)',[endpoint,key,auth]), /permission denied/);
});

test('only generic supervisor copy and the opaque follow-up reference reach the browser', async () => {
  const { sendMarketerWebPush } = await import('../supabase/functions/_shared/marketer-web-push.ts');
  const notice = id(1234), binding = id(3456);
  let delivered;
  const result = await sendMarketerWebPush([{ binding_id: binding, endpoint: 'https://web.push.apple.com/q' }], {
    title: 'Private title', body: 'Private note', tracking: { detail: 'Private tracking' },
    url: '/marketer.html?notification=1&team_notice=' + notice,
  }, {
    build: (_, data) => { delivered = JSON.parse(data); return { headers: {}, body: 'test' }; },
    http: async () => new Response(null, { status: 201 }),
    remove: async () => assert.fail('current subscription'),
  }, 'supervisor');
  assert.equal(result.sent, 1);
  assert.equal(delivered.app_scope, 'supervisor');
  assert.equal(delivered.binding_id, binding);
  assert.equal(delivered.url, '/?notification=1&team_notice=' + notice);
  assert.doesNotMatch(JSON.stringify(delivered), /Private/);
});
