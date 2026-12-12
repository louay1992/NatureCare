// Run all migrations against an empty, isolated PGlite instance. These are real delivery,
// return, grant, draw, point, voucher and wallet transactions, with no mocked draw function.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('repeatable NatureCare wheel: allocation, draw, choice and accounting', async (t) => {
  const c = await company('bloom');
  t.after(() => c.db.close());
  const { call, raw, count } = c;
  let sequence = 7200;
  const key = () => id(sequence++);
  const status = (name = 'Mira') => call(name, 'select public.marketer_reward_wheel()');
  const standing = async campaign => (await call('Mira', 'select public.marketer_wheel_leaderboard($1,0)',[campaign])).me;
  const spin = (state, name = 'Mira') =>
    call(name, 'select public.marketer_spin_reward_wheel($1,$2)', [state.campaign, state.next_request]);
  const choose = (draw, prize, name = 'Mira') =>
    call(name, 'select public.marketer_wheel_choose($1,$2)', [draw, prize]);
  const create = (config, name = 'admin') =>
    call(name, 'select public.admin_reward_wheel_create($1::jsonb)', [JSON.stringify(config)]);
  const toggle = (campaign, state) => call('admin', 'select public.admin_reward_wheel_set_state($1,$2)', [campaign, state]);
  const report = async (campaign) => (await call('admin', 'select public.admin_reward_wheels()')).find(x => x.id === campaign);
  const regular = { role: 'regular', kind: 'points', value: 30, label: 'ثلاثون نقطة', quantity: 2, points_days: 30, unit_cost: 10 };
  const grand = { role: 'grand', kind: 'cash', value: 100, label: 'الجائزة الكبرى', quantity: 1, unit_cost: 100 };
  const credit = { role: 'choice', kind: 'product_credit', value: 150, label: 'قسيمة رصيد لمنتج', quantity: 1,
    terms: { valid_days: 10, channels: ['personal'] }, unit_cost: 150 };
  const config = (bloom = {}, extra = {}) => ({
    operation: key(), title: 'زهرة العيد', condition: 'orders', threshold: 1, spins_per_member: 1,
    starts_at: new Date(Date.now() - 3600_000).toISOString(),
    ends_at: new Date(Date.now() + 86400_000).toISOString(),
    bloom: { season: 'eid', max_spins: 3, guarantee_at: 3, grace_days: 2,
      early_from: 2, early_percent: 5, budget: 127, overhead: 7, ...bloom },
    cash_budget: 100, prizes: [regular, grand], ...extra,
  });
  const choiceConfig = () => config({ budget: 177 }, { prizes: [regular, { ...grand, role: 'choice' }, credit] });
  const noCosts = (data) => assert.doesNotMatch(JSON.stringify(data), /"(?:unit_cost|budget|cash_budget|budget_total|spent_total|overhead)":/);
  const chance = (prizes, role) => {
    const total = prizes.reduce((n, p) => n + Number(p.weight), 0);
    assert.ok(total > 0 && prizes.every(p => Number(p.weight) >= 0), 'next turn has nonnegative, finite sector weights');
    return Math.round(10000 * prizes.reduce((n, p) => n + (p.role === role ? Number(p.weight) : 0), 0) / total) / 100;
  };
  const start = async (sub, data, deliveries = {}) => {
    const campaign = await create(data);
    await toggle(campaign, 'active');
    sub.after(() => toggle(campaign, 'closed'));
    // Every campaign is earned separately, even when configured with a past start.
    for (const [name, quantity] of Object.entries(deliveries)) {
      for (let n = 0; n < quantity; n++) await c.sell(name, key());
    }
    return campaign;
  };

  for (const [name, phone] of [['Mira', '0900000301'], ['Rana', '0900000302']]) {
    await c.marketer(name, key(), key(), name, phone, c.teams.A, 'sup');
  }
  await raw('insert into public.subscription_owners(user_id) values ($1)', [c.who('admin').uid]);

  await t.test('only the owner can fund a valid and fully covered pool', async () => {
    const [acl] = await raw("select has_function_privilege('anon','public.marketer_wheel_choose(uuid,uuid)','execute') as allowed");
    assert.equal(acl.allowed, false);
    assert.equal(await call('Mira', "select has_function_privilege('anon','public.marketer_wheel_summary()','execute')"), false);
    await assert.rejects(call('cap1', 'select public.marketer_wheel_summary()'));
    await assert.rejects(call('cap1', 'select public.marketer_wheel_choose($1,$2)', [key(), key()]));
    await assert.rejects(create(config(), 'Mira'));
    for (const invalid of [
      { season: 'unrecognised' }, { max_spins: 21 }, { max_spins: 2 }, { grace_days: 0 },
      { grace_days: 31 }, { guarantee_at: 1 }, { early_percent: 26 }, { budget: 126.99 }, { overhead: -1 },
    ]) await assert.rejects(create(config(invalid)), JSON.stringify(invalid));
    await assert.rejects(create(config({}, { prizes: [regular, { ...grand, unit_cost: 99 }] })));
    await assert.rejects(create(config({}, { prizes: [{ ...regular, unit_cost: 0 }, grand] })));
    await assert.rejects(create(config({}, { prizes: [regular, { ...grand, role: 'choice' }] })));
    await assert.rejects(create(config({ budget: 500 }, {
      prizes: [regular, { ...grand, role: 'choice' }, { ...credit, quantity: 2 }],
    })));
    await assert.rejects(create(config({ budget: 500 }, {
      prizes: [regular, { ...grand, role: 'choice' }, { ...credit, unit_cost: 149 }],
    })));
    await assert.rejects(create(config({ budget: 176.99 }, { prizes: choiceConfig().prizes })));
    const data = config();
    const campaign = await create(data);
    assert.equal(await create(data), campaign, 'replaying a save is idempotent');
    await assert.rejects(create({ ...data, bloom: { ...data.bloom, budget: 128 } }));
    await raw("update auth.sessions set aal='aal1' where id=$1", [c.who('admin').uid]);
    try {
      await assert.rejects(toggle(campaign, 'active'), { code: 'PT403', detail: 'OWNER_MFA_REQUIRED' });
    } finally {
      await raw("update auth.sessions set aal='aal2' where id=$1", [c.who('admin').uid]);
    }
    assert.equal((await status()).campaign, null);
  });

  await t.test('first opening reserves the last guarantee, returns suspend unspent turns, retries retain their original result', async (sub) => {
    const campaign = await start(sub, config());
    await c.sell('Rana', key());
    const peek = await call('Rana', 'select public.marketer_wheel_summary()');
    noCosts(peek);
    assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_grants where campaign_id=$1', [campaign]), 0,
      'opening Plus alone must never reserve a place');
    const pending = await c.place('Mira', key(), [{ product_id: id(1), qty: 1, profit: 2 }]);
    assert.equal((await status()).spins, 0);
    await c.deliver(pending);
    const first = await status();
    assert.deepEqual([first.granted, first.used, first.spins, first.bloom.season], [1, 0, 1, 'eid']);
    assert.equal(first.guarantee_reserved, true);
    const held = await report(campaign);
    assert.deepEqual([held.reserved_spins, held.regular_held, held.special_held], [1, 2, 1]);
    noCosts(first);
    await assert.rejects(toggle(campaign, 'closed'), /محفوظة|مهلة/);
    assert.equal(chance(first.prizes, 'regular'), 100);
    const later = await status('Rana');
    assert.deepEqual([later.spins, later.next_request], [0, null], 'earlier sale, later opening');
    assert.deepEqual([later.sold_out, later.guarantee_reserved], [true, false]);
    assert.equal((await spin(first, 'Rana')).draw, null);
    const initial = await spin(first);
    assert.deepEqual([initial.draw.role, initial.used, initial.spins], ['regular', 1, 0]);
    assert.equal((await report(campaign)).spent_total, 17);
    await assert.rejects(toggle(campaign, 'closed'), /محفوظة|مهلة|ضمان/, 'an upcoming guaranteed slot is protected too');
    const delivered = await c.sell('Mira', key());
    const second = await status();
    assert.deepEqual([second.granted, second.used, second.spins], [2, 1, 1]);
    assert.equal(chance(second.prizes, 'grand'), 0, 'reserved grand prize is unavailable for early draws');
    assert.equal((await standing(campaign)).opportunities,2);
    await c.giveBack(delivered);
    assert.equal((await standing(campaign)).opportunities,1,'suspended turns do not increase the grade');
    assert.equal((await spin(second)).draw, null);
    assert.equal((await status()).spins, 0);
    await c.sell('Mira', key());
    assert.equal((await status()).next_request, second.next_request);
    const next = await spin(second);
    assert.equal(next.draw.role, 'regular');
    assert.deepEqual((await spin(first)).draw, initial.draw);
    await c.sell('Mira', key());
    await c.sell('Mira', key());
    const third = await status();
    assert.deepEqual([third.granted, third.used, third.spins], [3, 2, 1]);
    assert.equal(chance(third.prizes, 'grand'), 100);
    const before = await c.balance('Mira');
    const final = await spin(third);
    noCosts(final);
    assert.deepEqual([final.draw.role, final.draw.kind, final.spins, final.used], ['grand', 'cash', 0, 3]);
    assert.equal(chance(final.draw_prizes, 'grand'), 100);
    assert.deepEqual((await spin(third)).draw, final.draw);
    assert.equal(await c.balance('Mira'), before + 100);
    assert.equal((await status('Rana')).history.length, 0);
    assert.deepEqual((await status()).history.map(d => d.id).sort(), [initial.draw.id, next.draw.id, final.draw.id].sort());
    const summary = await report(campaign);
    assert.deepEqual([summary.budget_total, summary.spent_total, summary.draws_count], [127, 127, 3]);
    assert.deepEqual([summary.reserved_spins, summary.regular_held, summary.special_held], [0, 0, 0]);
    assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_draws where campaign_id=$1', [campaign]), 3);
  });

  await t.test('spare grand prizes can appear early, and cannot replace or consume a later guarantee', async (sub) => {
    const campaign = await start(sub, config({ max_spins: 4, budget: 237 }, {
      prizes: [{ ...regular, quantity: 3 }, { ...grand, quantity: 2 }], cash_budget: 200,
    }), { Mira: 4 });
    const all = await status();
    assert.deepEqual([all.spins, all.used, all.granted], [4, 0, 4], 'four completed thresholds accumulate together');
    assert.equal(chance(all.prizes, 'grand'), 0);
    const first = await spin(all);
    assert.equal(chance(first.prizes, 'grand'), 5);
    const second = await spin(first);
    assert.equal(chance(second.draw_prizes, 'grand'), 5);
    assert.equal(chance(second.prizes, 'grand'), 100);
    const third = await spin(second);
    assert.equal(third.draw.role, 'grand');
    assert.equal(chance(third.prizes, 'regular'), 100);
    const fourth = await spin(third);
    assert.deepEqual([fourth.draw.role, fourth.spins, fourth.used], ['regular', 0, 4]);
    const cost = second.draw.role === 'grand' ? 227 : 137;
    assert.equal((await report(campaign)).spent_total, cost);
    assert.equal((await status()).spins, 0);
  });

  await t.test('a new reservation removes the early choice from stale previews and protects both guarantees', async (sub) => {
    const campaign = await start(sub, config({ budget: 347 }, {
      prizes: [{ ...regular, quantity: 4 }, { ...grand, role: 'choice', quantity: 2 }, { ...credit, quantity: 2 }],
      cash_budget: 200,
    }), { Mira: 3, Rana: 1 });
    const preview = await spin(await status());
    assert.equal(chance(preview.prizes, 'choice'), 5);
    const entrant = await status('Rana');
    assert.equal(entrant.guarantee_reserved, true);
    const second = await spin(preview);
    assert.equal(chance(second.draw_prizes, 'choice'), 0);
    assert.equal(chance(second.prizes, 'choice'), 100);
    const last = await spin(second);
    const choice = last.pending_choice;
    await choose(choice.draw_id, choice.options.find(p => p.kind === 'cash').id);
    await c.sell('Rana', key());
    await c.sell('Rana', key());
    const first = await spin(await status('Rana'), 'Rana');
    assert.equal(chance(first.prizes, 'choice'), 0);
    const guaranteed = await spin(first, 'Rana');
    assert.equal(chance(guaranteed.prizes, 'choice'), 100);
    const remaining = (await spin(guaranteed, 'Rana')).pending_choice;
    await choose(remaining.draw_id, remaining.options.find(p => p.kind === 'cash').id, 'Rana');
    const spent = await report(campaign);
    assert.deepEqual([spent.spent_total, spent.pending_count, spent.special_held, spent.regular_held], [247, 0, 0, 0]);
  });

  for (const kind of ['cash', 'product_credit']) await t.test('guaranteed choice pays exactly once: ' + kind, async (sub) => {
    const campaign = await start(sub, choiceConfig(), { Mira: 3 });
    const first = await spin(await status());
    const second = await spin(first);
    assert.equal(chance(second.prizes, 'choice'), 100);
    assert.equal(second.prizes.filter(p => p.role === 'choice').length, 1);
    const before = await c.balance('Mira');
    const prizesBefore = await count('select count(*) n from naturecare_private.reward_vouchers where member_id=$1', [c.members.Mira]);
    const pending = await spin(second);
    noCosts(pending);
    const { draw_id: draw, options } = pending.pending_choice;
    assert.equal((await standing(campaign)).paid,2,'pending choice is not paid');
    const awaiting = await report(campaign);
    assert.deepEqual([awaiting.pending_count, awaiting.spent_total], [1, 27]);
    assert.equal(pending.next_request, null);
    assert.equal(pending.draw.id, draw);
    assert.equal(options.length, 2);
    assert.deepEqual((await status()).pending_choice, pending.pending_choice);
    assert.deepEqual((await spin(second)).pending_choice, pending.pending_choice);
    assert.equal(await c.balance('Mira'), before);
    assert.equal(await count('select count(*) n from naturecare_private.reward_vouchers where member_id=$1', [c.members.Mira]), prizesBefore);
    const selected = options.find(x => x.kind === kind);
    const alternative = options.find(x => x.kind !== kind);
    await assert.rejects(choose(draw, selected.id, 'Rana'));
    await assert.rejects(choose(draw, first.draw.prize_id));
    await assert.rejects(choose(draw, key()));
    await assert.rejects(choose(first.draw.id, selected.id));
    if (kind === 'cash') {
      // A failed financial write must leave the choice recoverable.
      await raw(`alter table naturecare_private.ledger_entries add constraint bloom_refuse_cash
        check (kind <> 'admin_reward') not valid`);
      try {
        await assert.rejects(choose(draw, selected.id), /bloom_refuse_cash/);
        assert.deepEqual((await status()).pending_choice, pending.pending_choice);
        assert.equal(await c.balance('Mira'), before);
      } finally {
        await raw('alter table naturecare_private.ledger_entries drop constraint bloom_refuse_cash');
      }
    }
    const result = await choose(draw, selected.id);
    noCosts(result);
    assert.deepEqual([result.draw.id, result.draw.kind, result.draw.prize_id], [draw, kind, selected.id]);
    assert.ok(!result.pending_choice);
    assert.deepEqual((await choose(draw, selected.id)).draw, result.draw);
    await assert.rejects(choose(draw, alternative.id));
    assert.equal((await standing(campaign)).paid,kind==='cash'?3:2,'a credit voucher needs actual redemption');
    assert.equal(await c.balance('Mira'), before + (kind === 'cash' ? 100 : 0));
    const vouchers = await call('Mira', 'select public.marketer_reward_vouchers()');
    assert.equal(vouchers.length, prizesBefore + (kind === 'cash' ? 0 : 1));
    if (kind === 'product_credit') {
      const voucher = vouchers.find(v => v.id === draw);
      assert.deepEqual([voucher.kind, voucher.value, voucher.state], ['product_credit', 150, 'active']);
    }
    const summary = await report(campaign);
    assert.deepEqual([summary.budget_total, summary.spent_total, summary.draws_count], [177, kind === 'cash' ? 127 : 177, 3]);
    assert.equal(summary.pending_count, 0);
    assert.equal(summary.prizes.filter(p => p.role === 'choice' && p.remaining === 0).length, 2);
    assert.equal((await status()).history.filter(x => x.id === draw && x.kind === kind).length, 1);
  });

  await t.test('a fourth-turn guarantee remains claimable after the draw deadline, with no duplicate choice', async (sub) => {
    const campaign = await start(sub, config({ max_spins: 4, guarantee_at: 4, budget: 207, early_percent: 0 }, {
      prizes: [regular, { ...regular, quantity: 1, value: 50, unit_cost: 30, label: 'خمسون نقطة' },
        { ...grand, role: 'choice' }, credit],
    }), { Mira: 4 });
    let state = await status();
    assert.deepEqual([state.granted, state.spins, state.bloom.guarantee_at], [4, 4, 4]);
    for (let i = 1; i <= 3; i++) {
      assert.equal(chance(state.prizes, 'choice'), 0);
      const result = await spin(state);
      assert.deepEqual(result.draw_prizes, state.prizes);
      assert.equal(result.draw.ordinal, i);
      state = result;
    }
    assert.equal(chance(state.prizes, 'choice'), 100);
    const last = await spin(state);
    const { draw_id, options } = last.pending_choice;
    await raw(`update naturecare_private.reward_wheel_campaigns
      set starts_at=now()-interval '7 days',ends_at=now()-interval '3 days' where id=$1`, [campaign]);
    await toggle(campaign, 'closed');
    assert.deepEqual((await status()).pending_choice, last.pending_choice);
    assert.deepEqual((await spin(state)).pending_choice, last.pending_choice);
    assert.equal((await status('Rana')).campaign, null);
    const award = options.find(p => p.kind === 'cash');
    const before = await c.balance('Mira');
    await choose(draw_id, award.id);
    await choose(draw_id, award.id);
    assert.equal(await c.balance('Mira'), before + 100);
    assert.equal((await status()).campaign, null);
    assert.equal((await report(campaign)).spent_total, 157);
  });

  await t.test('legacy campaigns preserve batches and proportional stock, without reserving from Plus summary', async (sub) => {
    const campaign = await start(sub, config({}, {
      bloom: undefined, spins_per_member: 2, cash_budget: 0,
      prizes: [
        { kind: 'points', label: 'فردي', value: 11, quantity: 1, points_days: 30 },
        { kind: 'points', label: 'مضاعف', value: 22, quantity: 3, points_days: 30 },
      ],
    }), { Mira: 1, Rana: 1 });
    const peek = await call('Rana', 'select public.marketer_wheel_summary()');
    assert.equal(peek.next_request, null);
    assert.equal((await report(campaign)).reserved_spins, 0);
    const batch = await status();
    assert.deepEqual([batch.granted, batch.spins], [2, 2]);
    const ratio = batch.prizes.map(p => p.weight / batch.prizes[0].weight);
    assert.deepEqual(ratio, [1, 3]);
    const first = await spin(batch);
    assert.deepEqual(first.draw_prizes, batch.prizes);
    assert.equal(first.prizes.find(p => p.id === first.draw.prize_id).remaining,
      batch.prizes.find(p => p.id === first.draw.prize_id).remaining - 1);
    assert.equal((await spin(first)).spins, 0);
    assert.equal((await status()).spins, 0, 'old campaigns still grant only one batch');
  });

  await t.test('regular-only configuration accumulates by sales threshold and freezes earning before grace expires', async (sub) => {
    const campaign = await start(sub, config({
      guarantee_at: 0, early_percent: 0, max_spins: 5, budget: 107,
    }, {
      cash_budget: 0, condition: 'sales', threshold: 100, prizes: [{ ...regular, quantity: 10 }],
    }), { Mira: 4 });
    const all = await status();
    assert.deepEqual([all.granted, all.used, all.spins], [4, 0, 4]);
    assert.equal(Date.parse(all.expires_at) - Date.parse(all.ends_at), 2 * 86_400_000);
    await raw('update naturecare_private.reward_wheel_campaigns set ends_at=clock_timestamp() where id=$1', [campaign]);
    await c.sell('Mira', key());
    const grace = await status();
    assert.deepEqual([grace.granted, grace.used, grace.spins], [4, 0, 4]);
    const paid = await spin(grace);
    assert.deepEqual([paid.used, paid.spins, paid.draw.kind], [1, 3, 'points']);
    await raw(`update naturecare_private.reward_wheel_campaigns
      set starts_at=now()-interval '7 days',ends_at=now()-interval '3 days' where id=$1`, [campaign]);
    assert.equal((await status()).campaign, null);
    assert.equal((await spin(paid)).draw, null);
    assert.deepEqual((await spin(grace)).draw, paid.draw, 'expired grants do not hide a previously committed result');
    assert.equal((await report(campaign)).draws_count, 1);
  });
  const scheduled = (rates) => config({
    max_spins: rates.length, guarantee_at: 0, early_percent: 0, budget: 1047,
    turn_odds: rates.map(([grand,choice])=>({grand,choice})),
  }, { cash_budget: 800, prizes: [{...regular,quantity:4}, {...grand,quantity:4},
    {...grand,role:'choice',quantity:4}, {...credit,quantity:4}] });
  const sequenceOdds = [[0,0],[2.5,2.5],[25,25],[40,40],[50,50]];
  await t.test('rejects invalid rows, unbacked stock and budgets that count only one special pool', async ()=>{
    for(const rates of [[[1,0],[1,1]],[[0,0],[40,60.01]],[[0,0],[-1,1]],[[0,0],[1.001,2]],[[0,0],[0,0]]]){
      await assert.rejects(create(scheduled(rates)));
    }
    for(const patch of [{max_spins:4},{budget:1046.99},{guarantee_at:4},{early_percent:1}]) {
      const bad=scheduled(sequenceOdds); Object.assign(bad.bloom,patch);
      await assert.rejects(create(bad));
    }
    const short=scheduled(sequenceOdds); short.prizes[1].quantity=3;short.cash_budget=700;
    await assert.rejects(create(short));
    const extra=scheduled(sequenceOdds);extra.bloom.turn_odds[1].regular=95;
    await assert.rejects(create(extra));
  });
  await t.test('two special lanes retain exact odds, replay and reservations through the last guaranteed row',async sub=>{
    const campaign=await start(sub,scheduled(sequenceOdds),{Mira:1,Rana:1});
    let state=await status();
    noCosts(state);
    assert.equal(state.spins,1);
    const held=async()=>{const r=await report(campaign);return [r.regular_held,r.special_held,r.choice_held];};
    assert.deepEqual(await held(),[4,4,4]);
    assert.equal((await status('Rana')).spins,0);
    for(let i=0;i<sequenceOdds.length;i++){
      if(i){await c.sell('Mira',key());state=await status();}
      const [g,h]=sequenceOdds[i];
      assert.deepEqual(['grand','choice','regular'].map(role=>chance(state.prizes,role)),[g,h,100-g-h]);
      const next=await spin(state);
      assert.equal(next.draw.ordinal,i+1);
      assert.ok(chance(state.prizes,next.draw.role)>0);
      assert.equal((await spin(state)).draw.id,next.draw.id);
      if(next.pending_choice) {
        const {draw_id,options}=next.pending_choice;
        assert.equal(options.length,2);
        await choose(draw_id,options[0].id);
      }
    }
    assert.deepEqual(await held(),[0,0,0]);
    assert.equal((await status()).used,5);
    assert.equal(Number((await report(campaign)).budget_total),1047);
  });
  await t.test('editable final turn, no automatic guarantee and fractional percentages as low as 0.01',async sub=>{
    const data=scheduled([[0,0],[0.01,99.98]]);
    const campaign=await start(sub,data,{Mira:2});
    const first=await spin(await status());
    assert.deepEqual(['grand','choice','regular'].map(role=>chance(first.prizes,role)),[.01,99.98,.01]);
    const second=await spin(first);
    if(second.pending_choice)await choose(second.draw.id,second.pending_choice.options[0].id);
    assert.equal((await report(campaign)).reserved_spins,0);
  });

});
