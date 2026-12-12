// Real orders through the isolated migration chain. Keep an order open across activation:
// changing its delivery date alone would not exercise the creation-time rule.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('wheel credits only orders created from the later of activation and the published start', async t => {
  const c = await company('wtime');
  t.after(() => c.db.close());
  const { raw, call, count } = c;
  let sequence = 11300;
  const next = () => id(sequence++);
  const when = hours => new Date(Date.now() + hours * 3600000).toISOString();
  const place = (name = 'Mira', product = id(1)) =>
    c.place(name, next(), [{ product_id: product, qty: 1, profit: 2 }]);
  const read = (name = 'Mira') => call(name, 'select public.marketer_reward_wheel()');
  const peek = (name = 'Mira') => call(name, 'select public.marketer_wheel_summary()');
  const spin = state => call('Mira', 'select public.marketer_spin_reward_wheel($1,$2)', [state.campaign, state.next_request]);
  const toggle = (campaign, state) => call('admin', 'select public.admin_reward_wheel_set_state($1,$2)', [campaign, state]);
  const report = async campaign => (await call('admin', 'select public.admin_reward_wheels()')).find(r => r.id === campaign);
  const start = async (sub, extra = {}) => {
    const config = {
      title: 'بداية الإنجاز', operation: next(), starts_at: when(-24), ends_at: when(120),
      condition: 'orders', threshold: 1, spins_per_member: 1, bloom: { max_spins: 1, grace_days: 1, budget: 50 },
      prizes: [{ kind: 'points', label: 'نقاط', value: 10, quantity: 5, points_days: 10, unit_cost: 10 }],
      ...extra,
    };
    const campaign = await call('admin', 'select public.admin_reward_wheel_create($1)', [JSON.stringify(config)]);
    assert.equal((await report(campaign)).eligible_from, null, 'draft has no eligibility promise yet');
    await toggle(campaign, 'active');
    sub.after(() => toggle(campaign, 'closed'));
    return campaign;
  };
  const goal = async (metric, target) => {
    const key = next();
    await raw(`insert into public.marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id)
      values($1,'هدف الفريق','جائزة',$2,$3,$4,true,$5,$6)`, [key, target, when(-2), when(2), metric, c.teams.A]);
    return key;
  };
  const nativeGoal = async goalId => (await raw(`select naturecare_private.goal_metric_progress(g,$2) as native
    from public.marketer_sales_goals g where g.id=$1`, [goalId, c.members.Mira]))[0].native;
  for (const [name, team, phone] of [['Mira', 'A', '0900000301'], ['Rana', 'A', '0900000302'], ['Lina', 'B', '0900000303']]) {
    await c.marketer(name, next(), next(), name, phone, c.teams[team], team === 'A' ? 'sup' : 'supB');
  }
  await raw('insert into public.subscription_owners(user_id) values($1)', [c.who('admin').uid]);

  await t.test('visibility is private and usable outside an active campaign', async () => {
    assert.equal((await read()).share_first_name, true);
    await call('Mira', 'select public.marketer_wheel_visibility(false)');
    assert.equal((await peek()).share_first_name, false);
    assert.equal((await peek('Rana')).share_first_name, true);
    await assert.rejects(call('Mira', 'select naturecare_private.wheel_progress(null,$1)', [c.members.Rana]));
  });

  for (const condition of ['orders', 'product', 'sales']) await t.test(condition + ' uses creation, delivery and retained lines', async sub => {
    const old = await place();
    const campaign = await start(sub, {
      condition, threshold: condition === 'sales' ? 112 : 1,
      product_id: condition === 'product' ? id(1) : null,
    });
    await c.deliver(old);
    const status = await read();
    assert.equal(status.share_first_name, false);
    assert.equal(status.eligible_from, (await report(campaign)).eligible_from);
    assert.equal(status.eligible_from, (await peek()).eligible_from);
    assert.ok(Date.parse(status.eligible_from) > Date.parse(status.starts_at));
    assert.deepEqual([status.progress, status.granted, status.spins], [0, 0, 0]);
    assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_grants where campaign_id=$1', [campaign]), 0);
    if (condition === 'product') await c.sell('Mira', next(), 1, id(4));
    const eligible = await place();
    assert.equal((await peek()).progress, 0);
    await c.deliver(eligible);
    const unlocked = await read();
    assert.deepEqual([unlocked.progress, unlocked.spins], [condition === 'sales' ? 112 : 1, 1]);
    await c.giveBack(eligible);
    assert.equal((await spin(unlocked)).draw, null, 'the older order cannot backfill a returned eligible sale');
    assert.equal((await peek()).progress, 0);
    await c.sell('Mira', next());
    assert.equal((await read()).next_request, unlocked.next_request);
    assert.equal((await spin(unlocked)).used, 1);
  });

  await t.test('a scheduled start takes precedence and the exact creation boundary is inclusive', async sub => {
    const campaign = await start(sub, { starts_at: when(1), bloom: null });
    assert.equal((await read()).campaign, null);
    const sale = await c.sell('Mira', next());
    // Move only the isolated campaign clock, with database microsecond precision.
    const setBoundary = delta => raw(`update naturecare_private.reward_wheel_campaigns c
      set starts_at=o.created_at+($3::int*interval '1 microsecond')
      from public.orders o where c.id=$1 and o.id=$2`, [campaign, sale, delta]);
    await setBoundary(1);
    const before = await read();
    assert.equal(before.eligible_from, before.starts_at);
    assert.equal(before.progress, 0);
    await setBoundary(0);
    const exact = await read();
    assert.equal(exact.progress, 1);
    assert.equal(exact.eligible_from, exact.starts_at);
    await setBoundary(1);
    assert.equal((await spin(exact)).draw, null);
    await setBoundary(0);
    assert.equal((await spin(exact)).draw.kind, 'points');
  });

  await t.test('team target and minimum personal contribution use only eligible sales, including reminder and draw', async sub => {
    const key = await goal('team_orders', 2);
    const oldA = await place();
    const oldB = await place('Rana');
    const campaign = await start(sub, { condition: 'goal', goal_id: key });
    await c.deliver(oldA);
    await c.deliver(oldB);
    const original = await nativeGoal(key);
    assert.ok(original.progress >= 2 && original.eligible);
    assert.equal((await read()).progress, 0);
    assert.deepEqual(await nativeGoal(key), original, 'shared goal metrics are unchanged');
    await c.sell('Lina', next());
    assert.equal((await peek('Lina')).progress, 0, 'not a participant in team A');
    const own = await c.sell('Mira', next());
    assert.equal((await peek()).progress, 0, 'pre-activation teammate sale does not count');
    const other = await c.sell('Rana', next());
    assert.equal((await peek('Rana')).progress, 1);
    await c.giveBack(own);
    const teammate = await c.sell('Rana', next());
    assert.equal((await peek()).progress, 0, 'the old personal contribution cannot qualify this member');
    await raw(`select naturecare_private.wheel_reminder_tick(
      (date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day 12 hours') at time zone 'Asia/Damascus')`);
    const reminders = await raw('select member_id from naturecare_private.wheel_reminders where subject_id=$1', [campaign]);
    assert.deepEqual(reminders.map(r => r.member_id), [c.members.Rana]);
    await c.giveBack(other);
    const replacement = await c.sell('Mira', next());
    const ready = await read();
    assert.equal(ready.spins, 1);
    await c.giveBack(teammate);
    assert.equal((await spin(ready)).draw, null, 'teammate return also suspends the reserved team draw');
    await c.sell('Rana', next());
    assert.equal((await peek()).spins, 1);
    await c.giveBack(replacement);
    assert.equal((await spin(ready)).draw, null);
    await c.sell('Mira', next());
    assert.equal((await spin(ready)).used, 1);
  });

  for (const [metric, target] of [['units', 1], ['orders', 1], ['points', 5], ['repeat', 1], ['improvement', 1], ['variety', 1]]) {
    await t.test('standalone goal metric ' + metric + ' retains the native goal but narrows the wheel', async sub => {
      const key = await goal(metric, target);
      const old = await place();
      await start(sub, { condition: 'goal', goal_id: key });
      await c.deliver(old);
      const before = await nativeGoal(key);
      assert.ok(before.eligible && before.progress >= target);
      assert.equal((await read()).progress, 0);
      assert.deepEqual(await nativeGoal(key), before);
      await c.sell('Mira', next());
      const ready = await read();
      assert.equal(ready.progress, 1);
      assert.equal((await spin(ready)).used, 1);
    });
  }
});
