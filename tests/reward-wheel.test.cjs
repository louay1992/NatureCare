const assert = require('node:assert/strict');
const { test } = require('node:test');
const { seedAccount } = require('./database-fixture.cjs');
const { company, id } = require('./goals-fixture.cjs');

test('reward wheel through the isolated production migration chain', async (t) => {
  const c = await company('wheel');
  const { call, raw, count, who } = c;
  const status = (role) => call(role, 'select public.marketer_reward_wheel()');
  const spin = (role, campaign, request) => call(role, 'select public.marketer_spin_reward_wheel($1,$2)', [campaign, request]);
  const setState = (campaign, state) => call('admin', 'select public.admin_reward_wheel_set_state($1,$2)', [campaign, state]);
  const create = (role, config) => call(role, 'select public.admin_reward_wheel_create($1::jsonb)', [JSON.stringify(config)]);
  const programme = (role) => call(role, 'select public.marketer_programme()');
  const campaignConfig = (operation, title, extra) => ({
    operation,
    title,
    starts_at: new Date(Date.now() - 3_600_000).toISOString(),
    ends_at: new Date(Date.now() + 86_400_000).toISOString(),
    condition: 'orders',
    threshold: 2,
    spins_per_member: 1,
    ...extra,
  });
  let pointsCampaign;

  try {
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000301', c.teams.A, 'sup');
    await c.marketer('Rana', id(21), id(121), 'Rana', '0900000302', c.teams.A, 'sup');
    await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
    c.emails.companyAdmin = 'wheel-company-admin@test';
    await seedAccount(c.db, c.emails.companyAdmin, who('companyAdmin').uid);
    await raw('insert into public.admins(email,auth_user_id) values($1,$2)', [c.emails.companyAdmin, who('companyAdmin').uid]);

    await t.test('RPCs require the right session, and only the owner may fund and create a campaign', async () => {
      assert.equal((await status('Mira')).campaign, null);
      const [grants] = await raw(`select
        has_function_privilege('anon','public.marketer_reward_wheel()','execute') as status,
        has_function_privilege('anon','public.marketer_spin_reward_wheel(uuid,uuid)','execute') as spin`);
      assert.deepEqual(grants, { status: false, spin: false });
      await assert.rejects(status('cap1'));
      await assert.rejects(call('Mira', 'select public.admin_reward_wheels()'));
      await call('companyAdmin', 'select public.admin_reward_wheels()');
      await assert.rejects(call('Mira', 'select * from naturecare_private.reward_wheel_draws'), /permission denied/);

      const config = campaignConfig(id(700), 'طلبات ونقاط', {
        spins_per_member: 2,
        prizes: [{ kind: 'points', label: '٣٠ نقطة', value: 30, quantity: 2, points_days: 30 }],
      });
      await assert.rejects(create('companyAdmin', config), 'a full company admin is not the system owner');
      await assert.rejects(create('Mira', config));
      await assert.rejects(create('admin', campaignConfig(id(701), 'رصيد غير مموّل', {
        cash_budget: 99,
        prizes: [{ kind: 'cash', label: 'رصيد مالي', value: 100, quantity: 1 }],
      })));
      pointsCampaign = await create('admin', config);
      assert.match(pointsCampaign, /^[0-9a-f-]{36}$/i);
      assert.equal(await create('admin', config), pointsCampaign, 'a retried create keeps a single campaign');
      assert.equal((await status('Mira')).campaign, null, 'a draft is invisible');
      await assert.rejects(call('companyAdmin', 'select public.admin_reward_wheel_set_state($1,$2)', [pointsCampaign, 'active']));
      await setState(pointsCampaign, 'active');
    });

    await t.test('retained deliveries qualify and the same observed turn never spends the next spin', async () => {
      const first = await c.sell('Mira', id(710));
      await c.giveBack(first);
      const pending = await c.place('Mira', id(711), [{ product_id: id(1), qty: 1, profit: 2 }]);
      await c.sell('Rana', id(712));
      const beforeDelivery = await status('Mira');
      assert.equal(beforeDelivery.campaign, pointsCampaign);
      assert.deepEqual([Number(beforeDelivery.progress), Number(beforeDelivery.spins)], [0, 0], 'pending, returned and a colleague’s delivery do not count');
      assert.equal((await spin('Mira', pointsCampaign, id(720))).draw, null);
      assert.equal(beforeDelivery.next_request, null);

      await c.deliver(pending);
      const afterOneDelivery = await status('Mira');
      assert.deepEqual([Number(afterOneDelivery.progress), Number(afterOneDelivery.spins)], [1, 0]);
      const second = await c.sell('Mira', id(713));
      await c.sell('Rana', id(714));
      const unobservedTurn = await spin('Mira', pointsCampaign, id(724));
      assert.deepEqual([unobservedTurn.draw, Number(unobservedTurn.spins), unobservedTurn.next_request], [null, 0, null], 'attempting an unobserved turn cannot reserve stock');
      const unlocked = await status('Mira');
      assert.deepEqual([Number(unlocked.progress), Number(unlocked.spins), Number(unlocked.prizes[0].remaining)], [2, 2, 2]);
      assert.match(unlocked.next_request, /^[0-9a-f-]{36}$/i);
      const observedBySecondTab = (await status('Mira')).next_request;
      assert.equal(observedBySecondTab, unlocked.next_request, 'independent views initially see one and the same turn');
      const nextClaimant = await status('Rana');
      assert.deepEqual([Number(nextClaimant.progress), Number(nextClaimant.spins)], [2, 0], 'all remaining stock is reserved by the first grant');
      assert.equal(nextClaimant.next_request, null, 'another member cannot access a reserved request');

      await c.giveBack(second);
      assert.equal((await spin('Mira', pointsCampaign, unlocked.next_request)).draw, null, 'a return after grant invalidates the draw until eligible again');
      await c.sell('Mira', id(715));
      const ready = await status('Mira');
      assert.equal(Number(ready.spins), 2);
      assert.equal(ready.next_request, unlocked.next_request, 'a declined draw did not consume the reserved request');

      const pointsBefore = Number((await programme('Mira')).available);
      assert.equal((await spin('Mira', pointsCampaign, id(721))).draw, null, 'a locally generated request cannot spend a turn');
      const result = await spin('Mira', pointsCampaign, ready.next_request);
      assert.ok(result.draw?.id);
      assert.equal(result.draw.prize_id, unlocked.prizes[0].id);
      assert.deepEqual([result.draw.kind, Number(result.draw.value), Number(result.spins)], ['points', 30, 1]);
      assert.match(result.next_request, /^[0-9a-f-]{36}$/i);
      assert.notEqual(result.next_request, ready.next_request);
      assert.equal(Number((await programme('Mira')).available), pointsBefore + 30);
      const retry = await spin('Mira', pointsCampaign, observedBySecondTab);
      assert.deepEqual(retry.draw, result.draw, 'a second browser view cannot turn a recovery into a new draw');
      assert.deepEqual([Number(retry.spins), Number(retry.prizes[0].remaining), retry.next_request], [1, 1, result.next_request]);
      assert.equal(Number((await programme('Mira')).available), pointsBefore + 30, 'the recovery did not pay again');
      const secondPrize = await spin('Mira', pointsCampaign, retry.next_request);
      assert.notEqual(secondPrize.draw.id, result.draw.id);
      assert.equal(secondPrize.next_request, null);
      assert.deepEqual([Number(secondPrize.spins), Number(secondPrize.prizes[0].remaining)], [0, 0]);
      assert.equal((await spin('Rana', pointsCampaign, ready.next_request)).draw, null, 'the second eligible user cannot win exhausted stock');
      assert.equal((await status('Rana')).last_draw, null, 'another member’s draw is private');
      await setState(pointsCampaign, 'closed');
      assert.equal((await status('Mira')).campaign, null);
      assert.deepEqual((await spin('Mira', pointsCampaign, ready.next_request)).draw, result.draw, 'a retry survives a closed campaign');
      assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_draws where campaign_id=$1', [pointsCampaign]), 2);
      assert.equal(await count('select count(*) n from naturecare_private.marketer_point_adjustments where member_id=$1 and points=30', [c.members.Mira]), 2);
      assert.equal(Number((await programme('Mira')).available), pointsBefore + 60, 'neither retry pays another lot');
    });

    await t.test('only the configured product qualifies, and an authorised funded cash prize credits the real ledger once', async () => {
      const campaign = await create('admin', campaignConfig(id(730), 'زيت ورصيد', {
        condition: 'product',
        product_id: id(4),
        threshold: 4,
        cash_budget: 2_500,
        prizes: [{ kind: 'cash', label: '٢٥٠٠ ل.س', value: 2_500, quantity: 1 }],
      }));
      await raw("update auth.sessions set aal='aal1' where id=$1", [who('admin').uid]);
      assert.equal(await call('admin', 'select public.owner_has_strong_session()'), false, 'a strong claim alone does not upgrade the session');
      await assert.rejects(setState(campaign, 'active'), { code: 'PT403', detail: 'OWNER_MFA_REQUIRED' });
      assert.equal((await status('Mira')).campaign, null, 'the cash campaign stays a draft');
      await raw("update auth.sessions set aal='aal2' where id=$1", [who('admin').uid]);
      assert.equal(await call('admin', 'select public.owner_has_strong_session()'), true);
      await setState(campaign, 'active');
      await c.sell('Mira', id(731), 4, id(1));
      assert.equal(Number((await status('Mira')).progress), 0, 'four units of the wrong product are ineligible');
      await c.sell('Mira', id(732), 4, id(4));
      const state = await status('Mira');
      assert.deepEqual([Number(state.progress), Number(state.spins)], [4, 1]);
      const before = await c.balance('Mira');
      // Force the last write to fail: drawing, inventory consumption and the payout must all roll back.
      await c.db.exec(`reset role;
        create function public.wheel_fixture_refuse_cash() returns trigger language plpgsql as $$
        begin
          if new.dedupe_key like 'reward-wheel:%' then raise exception 'fixture payout failure'; end if;
          return new;
        end $$;
        create trigger wheel_fixture_refuse_cash before insert on naturecare_private.ledger_entries
        for each row execute function public.wheel_fixture_refuse_cash();`);
      assert.match(state.next_request, /^[0-9a-f-]{36}$/i);
      await assert.rejects(spin('Mira', campaign, state.next_request), /fixture payout failure/);
      assert.equal(await c.balance('Mira'), before);
      assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_draws where campaign_id=$1', [campaign]), 0);
      const afterFailure = await status('Mira');
      assert.deepEqual([Number(afterFailure.spins), Number(afterFailure.prizes[0].remaining)], [1, 1]);
      assert.equal(afterFailure.next_request, state.next_request, 'rollback preserves the same observed turn');
      await c.db.exec('reset role; drop trigger wheel_fixture_refuse_cash on naturecare_private.ledger_entries; drop function public.wheel_fixture_refuse_cash()');
      const { draw } = await spin('Mira', campaign, state.next_request);
      assert.deepEqual([draw.kind, Number(draw.value)], ['cash', 2_500]);
      assert.equal(await c.balance('Mira'), before + 2_500);
      assert.deepEqual((await spin('Mira', campaign, state.next_request)).draw, draw);
      assert.equal(await c.balance('Mira'), before + 2_500);
      assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where user_id=$1 and kind='admin_reward' and amount=2500", [who('Mira').uid]), 1);
      await setState(campaign, 'closed');
    });

    await t.test('sales exclude delivery and track partial refunds, and goal progress honours native team and date rules', async () => {
      const seller = await c.marketer('Lina', id(23), id(123), 'Lina', '0900000303', c.teams.A, 'sup');
      const colleague = await c.marketer('Sara', id(24), id(124), 'Sara', '0900000304', c.teams.B, 'supB');
      const when = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString();
      const starts = when(-2);
      const ends = when(2);
      const goal = id(740);
      await raw(`insert into public.marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id)
        values($1,'هدف موثق','جائزة',4,$2,$3,true,'units',$4)`, [goal, when(-1), when(1), c.teams.A]);
      await call('admin', 'select public.admin_save_offer(null,$1::jsonb)', [JSON.stringify({
        title: 'خصم الطلب', kind: 'basket', min_total: 400, channels: ['customer'], starts_at: when(-1), active: true,
        discount_type: 'percent', discount_value: 10, free_delivery: true,
      })]);
      await c.place('Lina', id(741), [{ product_id: id(1), qty: 10, profit: 2 }]);
      const delivered = await c.sell('Lina', id(742), 5);
      const progress = async (condition, { member = seller, start = starts, goalId = null } = {}) => Number((await raw(
        'select naturecare_private.reward_wheel_progress($1,$2,$3,$4,null,$5) as amount', [member, condition, start, ends, goalId],
      ))[0].amount);
      assert.equal(await progress('sales'), 510, '560 items minus 50 discount, with no pending sales or delivery fees');
      assert.equal(await progress('goal', { goalId: goal }), 1);
      assert.equal(await progress('goal', { goalId: goal, member: colleague }), 0);
      assert.equal(await progress('goal', { goalId: goal, start: when(-0.2) }), 0, 'a goal beginning before the campaign does not qualify');
      const context = await call('admin', 'select public.order_return_context($1)', [delivered]);
      const lines = JSON.stringify([{ item_id: context.items[0].item_id, qty: 2 }]);
      const result = await call('admin', 'select public.order_return_submit($1,$2,$3,$4::jsonb,$5,$6)', [id(743), delivered, context.revision, lines, 'أعاد الزبون قطعتين', true]);
      assert.equal(Number(result.refund), 204);
      assert.equal(await progress('sales'), 306, 'the return removes only the refunded part');
      assert.equal(await progress('goal', { goalId: goal }), 0, 'the return drops native goal progress below its target');
    });
  } finally {
    await c.db.close();
  }
});
