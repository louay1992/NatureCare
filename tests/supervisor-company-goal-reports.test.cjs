// Exercise the real admin RPCs, including a supervisor with a second team.
// Her personal order and the team members' orders deliberately differ.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('company goal reports use one audience, one budget and one winner pool across both roles', async t => {
  const c = await company('grs');
  t.after(() => c.db.close());
  const supervisor = c.who('sup').uid;
  const member = await c.marketer('m1', id(61), id(71), 'ليلى', '0933000071', c.teams.A, 'sup');
  await c.as('admin');
  const secondTeam = await c.save('team', null, { name: 'Team C', join_code: 'GC20261', supervisor_email: c.emails.sup, default_margin: 10 });
  const primary = (await c.raw('select (naturecare_private.my_primary_team($1)).id', [supervisor]))[0].id;
  assert.equal(primary, c.teams.A);
  const simulate = (changes = {}, role = 'admin') => c.call(role, 'select admin_goal_simulation($1::jsonb)', [{
    metric: 'units', target: 2, starts_at: '2026-03-01T10:00:00Z', ends_at: '2026-03-08T10:00:00Z',
    voucher_kind: 'percent', voucher_value: 10, voucher_cap: 500, reward_id: id(310), ...changes,
  }]);
  const report = () => c.call('admin', 'select admin_marketer_programme()');
  await c.raw("insert into marketer_rewards(id,name,kind,points,quantity,active,company_cost) values ($1,'هدية','gift',5,4,true,42)", [id(310)]);
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id,reward_id,voucher_kind,voucher_value,voucher_days,max_winners)
    values ($1,'هدف الشركة','هدية وقسيمة',2,now()-interval '2 days',now()+interval '1 day',true,'units',$2,$3,'fixed',100,7,1)`, [id(311), primary, id(310)]);
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id,minimum_contribution)
    values ($1,'طلبات فريق','هدية',2,now()-interval '2 days',now()+interval '1 day',true,'team_orders',$2,2),
           ($3,'فريق ثان','هدية',2,now()-interval '2 days',now()+interval '1 day',true,'units',$4,1),
           ($5,'كل الفرق','هدية',2,now()-interval '2 days',now()+interval '1 day',true,'units',null,1)`,
    [id(312), primary, id(313), secondTeam, id(314)]);
  const items = JSON.stringify([{ product_id: id(1), qty: 3, profit: 10 }]);
  const quote = await c.call('sup', 'select supervisor_quote_sale($1,$2,$3::jsonb)', [c.province, c.area, items]);
  const personal = await c.call('sup', 'select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
    [id(315), quote.revision, c.province, c.area, { name: 'Adel', phone: '0933111111', address: 'Mazza street 1' }, items]);
  await c.deliver(personal);
  await c.sell('m1', id(316));
  await c.sell('m1', id(317));
  await t.test('both roles simulated once, primary targeting, personal price and one cap', async () => {
    const s = await simulate();
    assert.deepEqual([s.audience, s.marketers, s.supervisors, s.reached, s.winners], [3, 1, 2, 2, 2]);
    assert.deepEqual(s.leaders.map(r => [r.role, r.name, r.progress]), [
      ['supervisor', 'هدى المشرفة', 3], ['marketer', 'ليلى', 2],
    ]);
    assert.equal(s.distribution.reduce((n, r) => n + r.count, 0), 3);
    const limited = await simulate({ max_winners: 1, team_id: primary });
    assert.deepEqual([limited.audience, limited.reached, limited.winners, limited.capped], [2, 2, 1, true]);
    assert.equal(Number(limited.voucher_cost), 30, '3 personal units at 100 before profit');
    assert.equal(Number(limited.prize_cost), 42);
    assert.equal(Number(limited.total_cost), 72);
    assert.equal((await simulate({ team_id: secondTeam })).audience, 0);
    assert.equal((await simulate({ team_id: c.teams.B })).supervisors, 1);
    const team = await simulate({ team_id: primary, metric: 'team_orders', minimum_contribution: 2 });
    assert.equal(team.winners, 1);
    assert.deepEqual(team.leaders.map(r => [r.role, r.progress, r.reached]), [['marketer', 2, true], ['supervisor', 1, false]]);
  });
  await t.test('real progress, voucher and gift track one supervisor without a membership or duplicate seat', async () => {
    const claim = id(318);
    await c.call('sup', 'select marketer_claim_goal($1,$2,$3::jsonb)', [claim, id(311),
      { name: 'هدى', phone: '0933000000', address: 'Damascus Mazza street 1' }]);
    const d = await report();
    const progress = d.goal_results.filter(x => x.goal_id === id(311));
    assert.equal(progress.length, 2);
    const hers = progress.find(x => x.supervisor_auth_id === supervisor);
    const marketer = progress.find(x => x.member_id === member);
    assert.deepEqual([hers.role, hers.marketer, hers.member_id, hers.progress, hers.claim_id, hers.prize_stage, hers.voucher_status],
      ['supervisor', 'هدى المشرفة', null, 3, claim, 'pending', 'active']);
    assert.deepEqual([marketer.role, marketer.progress, marketer.voucher_status, marketer.claim_id], ['marketer', 2, null, null]);
    assert.equal(d.goal_winner_counts[id(311)], 1);
    const team = d.goal_results.find(x => x.goal_id === id(312) && x.role === 'supervisor');
    assert.deepEqual([team.progress, team.contribution, team.eligible], [1, 1, false]);
    assert.equal(d.goal_results.some(x => x.goal_id === id(313)), false);
    assert.equal(d.goal_results.filter(x => x.goal_id === id(314)).length, 3);
    const award = d.claims.find(x => x.id === claim);
    assert.equal(award.goal_id, id(311));
    const voucher = d.vouchers.find(x => x.goal_id === id(311));
    for (const row of [award, voucher]) {
      assert.deepEqual([row.role, row.marketer, row.supervisor_auth_id, row.member_id], ['supervisor', 'هدى المشرفة', supervisor, null]);
    }
    assert.equal(await c.count('select count(*) n from marketer_memberships where auth_user_id=$1', [supervisor]), 0);
  });
  await t.test('returns lower the supervisor progress, without reassigning the winner to a teammate', async () => {
    await c.giveBack(personal);
    const d = await report();
    assert.equal(d.goal_results.find(x => x.goal_id === id(311) && x.role === 'supervisor').progress, 0);
    assert.equal(d.goal_results.find(x => x.goal_id === id(311) && x.member_id === member).progress, 2);
    assert.equal(d.goal_winner_counts[id(311)], 1);
    assert.equal((await simulate()).reached, 1);
  });
  await t.test('the grace period of a competition already closed at rollout remains marketer-only', async () => {
    await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric)
      select $1,'هدف سابق','جائزة',2,activated_at-interval '2 days',activated_at,true,'units'
      from naturecare_private.supervisor_goal_rollout`, [id(319)]);
    const d = await report();
    const ended = d.goal_results.filter(x => x.goal_id === id(319));
    assert.deepEqual(ended.map(x => [x.role, x.member_id]), [['marketer', member]]);
    assert.equal(d.goal_results.some(x => x.goal_id === id(311) && x.role === 'supervisor'), true);
  });
  await t.test('non-admin users cannot read the report or the private audience', async () => {
    for (const role of ['sup', 'm1', 'manager']) {
      await assert.rejects(simulate({}, role), /غير مسموح/);
      await assert.rejects(c.call(role, 'select admin_marketer_programme()'), /غير مسموح/);
      await assert.rejects(c.call(role, 'select * from naturecare_private.company_goal_audience(null)'), /permission denied/);
    }
  });
});
