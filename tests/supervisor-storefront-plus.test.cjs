const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('shared supervisor storefront uses the real staff identity, sale ledger and isolated inbox', async (t) => {
  const c = await company('scp');
  t.after(() => c.db.close());
  const me = c.who('sup').uid, other = c.who('supB').uid;
  const mine = (q, args) => c.call('sup', 'select ' + q, args);
  const programme = () => mine('marketer_club_refresh()');
  const activity = () => mine('marketer_activity()');
  const messages = () => c.raw("select payload from net.calls where payload->>'supervisor_user'=$1 order by id", [me]);
  const reward = id(7400), claim = id(7401), install = id(7500), secret = 'a'.repeat(64);
  let order;

  await c.marketer('m1', id(61), id(71), 'Lina', '0933000071', c.teams.A, 'sup');
  await t.test('profile, home, live cards and preferences belong only to the active supervisor', async () => {
    assert.equal((await mine('staff_my_profile()')).membership, null);
    assert.equal((await mine('marketer_account()')).id, me);
    const changed = await mine('marketer_update_profile($1,true)', ['  هدى    أحمد ']);
    assert.deepEqual([changed.name, changed.avatar_path], ['هدى أحمد', me + '/avatar.jpg']);
    assert.equal((await mine('marketer_ambience()')).first_name, 'هدى');
    await mine('marketer_save_home_layout($1,27,false)', [['points', 'orders', 'tracking']]);
    assert.deepEqual(await mine('marketer_home_preferences()'), { cards: ['points', 'orders', 'tracking'], goal: 27, smart: false });
    await assert.rejects(mine("marketer_save_home_layout(array['points','points'],27,true)"));
    assert.equal((await c.call('supB', 'select marketer_home_preferences()')).goal, null);
    assert.equal((await c.call('m1', 'select marketer_account()')).name, 'Lina');
    await assert.rejects(c.call('manager', 'select marketer_account()'));
    await c.raw(`insert into marketer_home_cards(id,name,image_url,published,team_id)
      values ($1,'Shown','https://example.test/a.jpg',true,$2),($3,'Hidden','https://example.test/b.jpg',true,$4)`,
    [id(7330), c.teams.A, id(7331), c.teams.B]);
    assert.deepEqual(await mine('array(select id from marketer_scheduled_cards())'), [id(7330)]);
    for (const [event, card, user] of [[1, 7330, me], [1, 7330, me], [2, 7331, me], [3, 7330, other]]) {
      await mine("marketer_card_event($1,$2,'open',$3)", [id(7331 + event), id(card), user]);
    }
    assert.equal(await c.count('select count(*) n from naturecare_private.marketer_card_events where supervisor_auth_id=$1', [me]), 1);
    const prefs = await mine('marketer_club_preferences_save($1)', [{ garden: 'show', account_target: true, remind_days: 14 }]);
    assert.equal(prefs.preferences.remind_days, 14);
    await assert.rejects(mine('marketer_club_preferences_save($1)', [{ remind_days: 0 }]));
    assert.equal((await c.call('supB', 'select marketer_programme()')).preferences.garden, 'compact');
  });

  await t.test('batched analytics enforce the same card visibility, ownership, replay and prefix rules', async () => {
    const card = id(7330), m = c.who('m1').uid;
    const batch = (role, owner, events) => c.call(role, 'select marketer_card_events_batch($1,$2)', [JSON.stringify(events), owner]);
    const opened = { id: id(7380), card, kind: 'open' };
    const clicked = { id: id(7381), card, kind: 'click' };
    const events = [opened, { ...opened, kind: 'click' }, clicked,
      { ...opened, id: id(7382), card: id(7331) }, { ...opened, id: id(7383), kind: 'other' }];
    const read = () => c.raw('select id, member_id, supervisor_auth_id, kind from naturecare_private.marketer_card_events where id=any($1) order by id',
      [[7380,7381,7382,7383,7384,7385].map(n=>id(n))]);
    assert.equal(await batch('sup', other, events), 0);
    assert.equal(await batch('sup', null, events), 0);
    assert.equal(await batch('manager', c.who('manager').uid, events), events.length);
    assert.equal(await batch('manager', c.who('manager').uid, [opened, {...clicked,id:'bad'}]), 1);
    await c.raw("update auth.sessions set not_after = now() - interval '1 minute' where id=$1", [me]);
    try { assert.equal(await batch('sup', me, events), 0); }
    finally { await c.raw('update auth.sessions set not_after = null where id=$1', [me]); }
    for (const invalid of [{...opened, id: null}, {...opened, card: null}, {id: opened.id, kind: 'open'}, {card, kind: 'open'}]) {
      assert.equal(await batch('sup', me, [invalid, opened]), 0);
    }
    assert.deepEqual(await read(), []);
    assert.equal(await batch('sup', me, events), events.length);
    assert.equal(await batch('sup', me, events), events.length);
    const first = { ...opened, id: id(7384) };
    assert.equal(await batch('m1', m, [first, { ...opened, id: 'bad' }, { ...clicked, id: id(7385) }]), 1);
    assert.deepEqual(await read(), [
      { id: id(7380), member_id: null, supervisor_auth_id: me, kind: 'open' },
      { id: id(7381), member_id: null, supervisor_auth_id: me, kind: 'click' },
      { id: id(7384), member_id: c.members.m1, supervisor_auth_id: null, kind: 'open' },
    ]);
    await assert.rejects(batch('m1', m, Array(101).fill(first)), /مئة/);
    const [{ allowed }] = await c.raw("select has_function_privilege('anon','public.marketer_card_events_batch(jsonb,uuid)','EXECUTE') allowed");
    assert.equal(allowed, false);
  });

  await t.test('version reports follow the active account with no marketer stats, token or team access', async () => {
    const reportId = id(7361);
    const report = (role, version, build) => c.call(role, 'select marketer_report_installation($1,$2,$3)', [reportId, version, build]);
    await report('sup', '1.0.0', 10000);
    await report('sup', '1.1.0', 10100);
    await report('sup', '1.2.0', 10100);
    await report('manager', '1.1.0', 10100);
    await mine("marketer_report_installation($1,'2.1.0',20100,'web','abcdef1')", [reportId]);
    const read = () => c.raw('select user_id,version,build from naturecare_private.supervisor_installations where installation=$1', [reportId]);
    assert.deepEqual(await read(), [{ user_id: me, version: '1.1.0', build: 10100 }]);
    await assert.rejects(mine('* from naturecare_private.supervisor_installations'));
    assert.equal(await c.count('select count(*) n from naturecare_private.marketer_installations where installation=$1', [reportId]), 0);
    assert.equal((await c.call('admin', 'select admin_marketer_programme()')).devices.some(d => d.installation === reportId), false);
    await report('m1', '2.0.3', 20003);
    assert.deepEqual(await read(), [{ user_id: me, version: '1.1.0', build: 10100 }]);
    assert.deepEqual(await c.raw('select member_id,version from naturecare_private.marketer_installations where installation=$1', [reportId]),
      [{ member_id: c.members.m1, version: '2.0.3' }]);
  });

  await t.test('native binding, targeting, opt-in and lock-screen privacy stay isolated by app and account', async () => {
    assert.equal(await mine('supervisor_device_owner()'), me);
    assert.equal(await c.call('m1', 'select supervisor_device_owner()'), null);
    await c.raw("insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value");
    const [{ device }] = await c.raw("select native_device_action($1,'supervisor',$2,'bind',$3,$4,null,null) device",
      [install, secret, 'token'.repeat(8), me]);
    await assert.rejects(c.raw("select native_device_action($1,'marketer',$2,'sync',$3,null,null,null)", [install, secret, 'token'.repeat(8)]));
    await assert.rejects(mine('* from supervisor_tracking_push_targets($1)', [me]));
    assert.equal(await mine('marketer_enable_live_updates($1,$2,true)', [install, device.binding_id]), true);
    assert.equal(await c.call('supB', 'select marketer_enable_tracking_notes($1,$2,true)', [install, device.binding_id]), false);
    assert.equal(await mine('marketer_enable_tracking_notes($1,$2,true)', [install, id(10)]), false);
    assert.deepEqual(await c.raw('select app_scope, live_tracking, live_tracking_notes from supervisor_tracking_push_targets($1)', [me]),
      [{ app_scope: 'supervisor', live_tracking: true, live_tracking_notes: false }]);
    assert.equal(await c.count('select count(*) n from marketer_tracking_push_targets($1)', [me]), 0);
    await c.raw("select naturecare_private.leader_notify($1,'system','private title','private body',$2,null,null,null,true)", [me, c.teams.A]);
    const pushed = (await messages()).at(-1)?.payload;
    assert.equal(pushed?.supervisor_user, me);
    assert.equal(pushed.marketer_user, undefined);
    assert.doesNotMatch(JSON.stringify(pushed), /private title|private body/);
    const a = await activity();
    assert.doesNotMatch(JSON.stringify(a), /private title|private body/);
    await c.raw("select naturecare_private.storefront_product_notice(null,$1,'restocked',$2,$3,'متاح','عاد للطلب')", [me, id(1), c.province]);
    const product = (await activity()).notices[0];
    assert.deepEqual([product.kind, product.product_id, product.province_id], ['product', id(1), c.province]);
    assert.ok((await messages()).at(-1).payload.url.includes('&product=' + id(1) + '&province=' + c.province));
    await mine('marketer_read_notice($1)', [product.id]);
    assert.ok((await activity()).notices[0].read_at);
  });

  await t.test('a pending join opens only on its own team, and a decided application loses its link', async () => {
    const request = id(7370), uid = id(7371);
    const prepared = await c.call('admin', 'select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
      [request, 'marketer', 'Rana', '0933000078', c.province, c.teams.A, null, [], null, null, null, null, null, null]);
    await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',
      [uid, prepared.email, { nc_staff_request: request, sales_role: 'marketer' }]);
    const [{ id: application }] = await c.raw('select id from marketer_memberships where auth_user_id=$1', [uid]);
    const n = (await activity()).notices.find(n => n.applicant_id === application);
    assert.deepEqual([n.team_route, n.team_id, n.kind], ['requests', c.teams.A, 'system']);
    assert.doesNotMatch(JSON.stringify(n), /Rana|0933000078/);
    const lockScreen = (await messages()).at(-1).payload;
    assert.equal(lockScreen.tag, 'supervisor-' + n.id);
    assert.equal(JSON.stringify(lockScreen).includes(application), false);
    assert.equal((await c.call('supB', 'select marketer_activity()')).notices.some(x => x.id === n.id), false);
    await c.call('supB', 'select marketer_read_notice($1)', [n.id]);
    assert.equal((await activity()).notices.find(x => x.id === n.id).read_at, null);
    await mine('commerce_decide_member($1,true)', [application]);
    assert.equal((await activity()).notices.find(x => x.id === n.id).applicant_id, null);
  });

  await t.test('campaigns follow only her own sale, primary team and applicable time window', async () => {
    for (const [campaign, team, n] of [[7301, c.teams.A, 10], [7302, c.teams.B, 80], [7303, null, 5]]) {
      await c.raw(`insert into marketer_point_campaigns(id,title,product_id,team_id,extra_points,starts_at,ends_at,active)
        values($1,'Extra',$2,$3,$4,now()-interval '1 day',now()+interval '1 day',true)`, [id(campaign), id(1), team, n]);
    }
    const p = (await mine('supervisor_storefront_catalog()')).products.find(p => p.id === id(1));
    assert.deepEqual(p.point_campaigns.map(x => x.id), [id(7301), id(7303)]);
    const items = JSON.stringify([{ product_id: id(1), qty: 3, profit: 10 }]);
    const q = await mine('supervisor_quote_sale($1,$2,$3::jsonb)', [c.province, c.area, items]);
    order = await mine('supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
      [id(7304), q.revision, c.province, c.area, { name: 'Adel', phone: '0933111111', address: 'Mazza street 1' }, items]);
    assert.equal((await programme()).expected, 60);
    await c.raw('update marketer_point_campaigns set active=false');
    await c.deliver(order);
    assert.ok((await activity()).notices.some(n => n.kind === 'order' && n.order_id === order));
    assert.ok((await messages()).some(m => m.payload.order_id === order));
    await c.sell('m1', id(7305), 1);
    assert.equal((await programme()).available, 60);
    assert.equal((await c.call('m1', 'select marketer_programme()')).available, 5);
    assert.equal((await c.call('supB', 'select marketer_programme()')).available, 0);
  });

  await t.test('prizes, expiry, tier, review, redemption, refusal and issuer retries keep one ledger', async () => {
    const bonus = (user, n) => c.raw("select naturecare_private.supervisor_bonus_points($1,'wheel','draw-1',$2,now()+interval '5 days') lot", [user, n]);
    assert.deepEqual(await bonus(me, 450), await bonus(me, 450));
    await assert.rejects(bonus(other, 450));
    await assert.rejects(bonus(me, 451));
    await assert.rejects(mine("naturecare_private.supervisor_bonus_points($1,'wheel','draw-2',999)", [me]));
    const earned = await programme();
    assert.deepEqual([earned.available, earned.level_points, earned.expiring, earned.tier_up.tier_id], [510, 510, 450, 2]);
    assert.equal(earned.point_adjustments.length, 1);
    assert.ok((await messages()).some(m => m.payload.url.includes('&club=goals&celebrate=2')));
    assert.equal(earned.point_adjustments[0].remaining, 450);
    await programme();
    assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and kind='club_expiry'", [me]), 1);
    const terms = { version: 1, channels: ['customer'], valid_days: 30, max_invoice: 1000 };
    await c.raw(`insert into marketer_rewards(id,name,kind,points,cash,quantity,active,voucher_kind,voucher_value,voucher_terms)
      values($1,'خصم','voucher',475,0,2,true,'invoice_percent',10,$2)`, [reward, terms]);
    await mine("marketer_club_preference('favourite',$1,'true')", [reward]);
    const p = await mine("marketer_club_preference('target',$1)", [reward]);
    assert.deepEqual([p.target.eligible, p.target.available_now, p.favourites], [true, true, [reward]]);
    const reviewed = { expected_revision: p.target.revision, expected_voucher: { kind: p.target.voucher_kind, value: p.target.voucher_value, terms: p.target.voucher_terms } };
    const redeem = (key, receipt) => mine('marketer_club_redeem($1,$2,475,$3)', [key, reward, receipt]);
    await assert.rejects(redeem(claim, { ...reviewed, expected_revision: 'stale' }));
    await assert.rejects(redeem(claim, { ...reviewed, expected_voucher: null }));
    for (let i=0; i<2; i++) {
      const after = await redeem(claim, reviewed);
      assert.deepEqual([after.available, after.reserved, after.point_adjustments[0].remaining], [35, 475, 0]);
    }
    await c.call('admin', "select admin_marketer_reward_decision($1,false,'رفض')", [claim]);
    assert.equal((await programme()).available, 510);
    const next = id(7402);
    await redeem(next, reviewed);
    for (let i=0; i<2; i++) await c.call('admin', "select admin_marketer_reward_decision($1,true,'تم')", [next]);
    assert.deepEqual(await c.raw('select member_id,supervisor_auth_id from naturecare_private.reward_vouchers where store_claim_id=$1', [next]),
      [{ member_id: null, supervisor_auth_id: me }]);
    assert.equal((await programme()).reserved, 0);
    await c.giveBack(order);
    assert.equal((await programme()).debt, 25);
    await c.raw("select naturecare_private.supervisor_bonus_points($1,'monthly','entry-1',35,now()+interval '15 days')", [me]);
    const settled = await programme();
    assert.deepEqual([settled.debt, settled.available, settled.level_points], [0, 10, 485]);
  });

  await t.test('pickup uses her wallet, with the original debit, edit, cancel and retry guards', async () => {
    await c.raw("select naturecare_private.ledger_add($1,'supervisor','admin_reward',300,null,null,'حصّة',null,'pickup-test')", [me]);
    await c.raw('update commerce_settings set withdrawals_enabled=true, withdrawal_min=5, withdrawal_fee=1 where id');
    const before = await c.balance('sup'), key = id(7560);
    const submit = () => mine("marketer_submit_pickup($1,100,$2,1,'هدى','0911000081')", [key, c.area]);
    await submit(); await submit();
    assert.equal(await c.balance('sup'), before - 100);
    const revision = () => c.count('select revision n from naturecare_private.withdrawals where id=$1', [key]);
    const edit = [key, id(7561), await revision(), c.area];
    await mine("marketer_edit_pickup($1,$2,$3,120,$4,1,'هدى','0911000081')", edit);
    assert.equal(await c.balance('sup'), before - 120);
    const cancel = [key, id(7562), await revision()];
    await assert.rejects(c.call('supB', 'select marketer_cancel_pickup($1,$2,$3)', cancel));
    for (let i=0; i<2; i++) await mine('marketer_cancel_pickup($1,$2,$3)', cancel);
    assert.equal(await c.balance('sup'), before);
    assert.ok((await activity()).notices.some(n => n.kind === 'pickup' && n.pickup_id === key));
  });

  await t.test('cursor, read-through timestamp and role loss protect both accounts', async () => {
    await c.raw(`insert into naturecare_private.leader_notices(user_id,kind,title,body,created_at)
      select $1,'system','notice',g::text,now() from generate_series(1,111) g`, [me]);
    const page = await activity();
    assert.equal(page.notices.length, 100);
    const last = page.notices.at(-1);
    const rest = await mine('marketer_notice_history($1,$2)', [last.created_at, last.id]);
    assert.ok(rest.length >= 11);
    assert.equal(new Set([...page.notices, ...rest].map(n => n.id)).size, page.notices.length + rest.length);
    await c.raw("select naturecare_private.leader_notify($1,'system','بعد التحديث','جديد',null,null,null,null)", [me]);
    await mine('marketer_read_notice(null,$1)', [last.created_at]);
    assert.equal((await activity()).unread, 1);
    assert.equal((await c.call('supB', 'select marketer_activity()')).unread, 0);
    assert.equal(await c.count('select count(*) n from marketer_memberships where auth_user_id=$1', [me]), 0);
    const bind = async uid => (await c.raw("select native_device_action($1,'supervisor',$2,'bind',$3,$4,null,null) d",
      [install, secret, 'token'.repeat(8), uid]))[0].d.binding_id;
    const former = await bind(me);
    assert.equal(await mine('marketer_enable_tracking_notes($1,$2,true)', [install, former]), true);
    const current = await bind(other);
    assert.notEqual(current, former);
    assert.equal(await mine('marketer_enable_live_updates($1,$2,true)', [install, former]), false);
    assert.deepEqual(await c.raw('select live_tracking, live_tracking_notes from supervisor_tracking_push_targets($1)', [other]),
      [{ live_tracking: false, live_tracking_notes: false }]);
    await c.raw("select native_device_action($1,'supervisor',$2,'unbind')", [install, secret]);
    assert.equal(await c.count('select count(*) n from supervisor_tracking_push_targets($1)', [other]), 0);
    await bind(me);
    await c.raw('update sales_teams set active=false where id=$1', [c.teams.A]);
    for (const sql of ['marketer_account()', 'marketer_club_refresh()', 'marketer_activity()']) await assert.rejects(mine(sql));
    assert.equal(await mine('supervisor_device_owner()'), null);
    assert.equal(await c.count('select count(*) n from supervisor_tracking_push_targets($1)', [me]), 0);
  });
});
