const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('one opaque phone tap resolves only a current team follow-up on the bound supervisor device', async (t) => {
  const { notificationUrl } = await import('../supabase/functions/_shared/fcm.ts');
  const c = await company('tap');
  t.after(() => c.db.close());
  const team = c.teams.A, me = c.who('sup').uid, install = id(7312);
  await c.marketer('m1', id(61), id(71), 'Lina', '0933000071', team, 'sup');
  const order = await c.place('m1', id(5001), [{product_id:id(1), qty:2, profit:2}]);
  await c.raw("insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value");
  const [{device}] = await c.raw("select native_device_action($1,'supervisor',$2,'bind',$3,$4,null,null) device",
    [install, 'b'.repeat(64), 'token'.repeat(8), me]);
  const resolve = (notice, role='sup', phone=install, binding=device.binding_id) =>
    c.call(role, 'select supervisor_follow_destination($1,$2,$3)', [notice, phone, binding]);
  async function send(kind, sensitive=false) {
    await c.raw("select naturecare_private.leader_notify($1,$2,'Private title','Private body',$3,null,$4,null,$5)", [me,kind,team,order,sensitive]);
    const [{id:notice}] = await c.raw("select id from naturecare_private.leader_notices where user_id=$1 and kind=$2 order by created_at desc limit 1",[me,kind]);
    const calls = await c.raw("select payload from net.calls where payload->>'tag'=$1",['supervisor-'+notice]);
    assert.equal(calls.length,1);
    const msg = calls[0].payload;
    assert.equal(msg.order_id,undefined);
    assert.ok(!JSON.stringify(msg).includes(order) && !JSON.stringify(msg).includes(team));
    assert.doesNotMatch(JSON.stringify(msg),/Private|Lina|0933000071/);
    const expected = sensitive || kind === 'system' ? '' : '&team_notice='+notice;
    assert.equal(msg.url,'/marketer.html?notification=1'+expected);
    assert.equal(notificationUrl('supervisor',msg),msg.url);
    return notice;
  }
  const follow=await send('follow_up');
  assert.deepEqual(await resolve(follow),{team,record:order});
  const inbox = async () => (await c.call('sup','select marketer_activity()')).notices.filter(n => n.id === follow);
  const before = await inbox();
  assert.equal(before.length,1);
  assert.equal(before[0].read_at,null);
  assert.equal(before[0].team_order_id,order);
  assert.equal(before[0].order_id,null);
  assert.equal((await c.call('sup','select supervisor_order_detail($1,$2)',[team,order])).items[0].qty,2);
  await c.call('sup','select marketer_read_notice($1)',[follow]);
  const [opened] = await inbox();
  assert.ok(opened.read_at);
  await c.call('sup','select marketer_read_notice($1)',[follow]);
  assert.deepEqual(await inbox(),[opened]);
  assert.deepEqual(await resolve(await send('escalation_reply')),{team,record:order});
  assert.equal(await resolve(await send('follow_up',true)),null);
  assert.equal(await resolve(await send('system')),null);
  assert.equal(await resolve(follow,'supB'),null);
  assert.equal(await resolve(follow,'m1'),null);
  assert.equal(await resolve(follow,'sup',id(999)),null);
  assert.equal(await resolve(follow,'sup',install,id(997)),null);
  assert.equal(await resolve(id(998)),null);
  await c.raw("update naturecare_private.leader_notices set team_id=$1 where id=$2",[c.teams.B,follow]);
  assert.equal(await resolve(follow),null);
  await c.raw("update naturecare_private.leader_notices set team_id=$1 where id=$2",[team,follow]);
  await c.raw("update native_push_devices set enabled=false where installation_id=$1",[install]);
  assert.equal(await resolve(follow),null);
});
