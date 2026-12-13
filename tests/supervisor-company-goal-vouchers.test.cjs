const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

test('company voucher awards use a real seller, a common winners pool and one ledger', async t => {
  const c = await company('sgv');
  t.after(() => c.db.close());
  const me = c.who('sup').uid;
  await c.marketer('m', id(41), id(42), 'Mira', '0933000042', c.teams.A, 'sup');
  const goal = (n, opts={}) => c.raw(`insert into marketer_sales_goals(
    id,title,reward,target,starts_at,ends_at,active,metric,team_id,product_id,voucher_kind,voucher_value,voucher_cap,voucher_days,max_winners)
    values ($1,$2,'قسيمة',$3,now()+$4::interval,now()+$5::interval,$6,'orders',$7,$8,$9,$10,$11,7,$12)`,
    [id(n), 'هدف ' + n, opts.target ?? 1, opts.start ?? '-2 days', opts.end ?? '10 days', opts.active ?? true,
      opts.team ?? null, opts.product ?? null, opts.cap ? 'percent' : 'fixed', opts.value ?? 400, opts.cap ?? null, opts.max ?? null]);
  const place = async (n, qty=1, product=id(1)) => {
    const items = JSON.stringify([{ product_id: product, qty, profit: 3 }]);
    const q = await c.call('sup', 'select supervisor_quote_sale($1,$2,$3::jsonb)', [c.province, c.area, items]);
    return c.call('sup', 'select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
      [id(n), q.revision, c.province, c.area, { name: 'Customer', phone: '0933333344', address: 'Mazza street 1' }, items]);
  };
  const read = (role='sup') => c.call(role, 'select marketer_programme()');
  const sweep = (role='sup') => c.call(role, 'select marketer_club_refresh()');
  const find = (p, n) => p.vouchers.find(v => v.goal_id === id(n));
  const redeem = (voucher, order=null, role='sup') => c.call(role, 'select marketer_redeem_goal_voucher($1,$2)', [voucher, order]);
  const action = (voucher, op, kind) => c.call('admin',
    "select admin_club_voucher_action($1,$2,now()+interval '30 days','مراجعة الإدارة',$3)", [voucher, kind, id(op)]);
  const issued = n => c.raw('select member_id,supervisor_auth_id from naturecare_private.marketer_goal_vouchers where goal_id=$1', [id(n)]);
  const credits = voucher => c.count('select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1', ['goal-voucher:' + voucher]);
  let first, other, percentOrder;

  await t.test('both roles compete under the same cap and neither inherits the other’s deliveries', async () => {
    await goal(110, { max: 1 });
    other = await c.sell('m', id(501));
    assert.deepEqual(await issued(110), [{ member_id: c.members.m, supervisor_auth_id: null }]);
    assert.deepEqual((await sweep()).vouchers, []);
    await goal(111, { max: 1, team: c.teams.A });
    await goal(112, { team: c.teams.B });
    first = await place(502);
    assert.deepEqual(await issued(111), []);
    await c.deliver(first);
    assert.deepEqual(await issued(111), [{ member_id: null, supervisor_auth_id: me }]);
    assert.equal(find(await sweep('m'), 111), undefined);
    assert.equal(find(await sweep(), 110), undefined);
    assert.equal(find(await sweep(), 112), undefined);
    const v = find(await read(), 111);
    assert.equal(v.seller_role, 'supervisor');
    for (const hidden of ['member_id','supervisor_auth_id','issued_by','operation_id']) assert.equal(hidden in v, false);
    await assert.rejects(redeem(v.id, null, 'm'), /غير موجودة/);
    await assert.rejects(redeem(v.id, null, 'supB'), /غير موجودة/);
    await assert.rejects(redeem(find(await read('m'), 110).id), /غير موجودة/);
    await assert.rejects(redeem(v.id, first), /دون طلب/);
    await assert.rejects(c.call('sup', 'select naturecare_private.issue_company_goal_voucher($1,null,$2)', [id(111), me]), /permission denied/);
    await assert.rejects(c.call('sup', 'select count(*) from naturecare_private.marketer_goal_vouchers'), /permission denied/);
    assert.equal(await c.count('select count(*) n from marketer_memberships where auth_user_id=$1', [me]), 0);
  });

  await t.test('fixed credits, replay, history, financial classification, notice and privacy', async () => {
    const v = find(await read(), 111), before = await c.balance('sup');
    for (let i=0; i<2; i++) assert.equal(find(await redeem(v.id), 111).status, 'used');
    assert.equal(await c.balance('sup'), before+400);
    assert.equal(await credits(v.id), 1);
    assert.equal(await c.count("select count(*) n from naturecare_private.financial_rows($1,null,null,'SYP') where role='supervisor' and kind='voucher_cash' and amount=400 and ref_id=$2", [me,v.id]), 1);
    await assert.rejects(redeem(v.id, first), /استُخدمت/);
    await assert.rejects(action(v.id, 620, 'cancel'), /استُخدمت/);
    const notes = (await c.call('sup', 'select marketer_activity()')).notices.filter(n => n.body.includes(v.code));
    assert.deepEqual(notes.map(n => n.kind), ['points', 'points']);
    const list = await c.call('admin', "select admin_club_vouchers($1,'used','goal')", [v.code]);
    assert.equal(list.total, 1);
    assert.equal(list.rows[0].supervisor_auth_id, me);
    assert.equal(list.rows[0].role, 'supervisor');
    assert.equal(list.rows[0].member_id, null);
    assert.equal(list.rows[0].marketer, (await c.call('sup', 'select marketer_account()')).name);
    assert.equal(await c.count("select count(*) n from commerce_audit_log where entity_kind='marketer_goal_vouchers' and action='UPDATE'"), 1);
  });

  await t.test('retroactive issue, time bounds, admin extension and cancellation', async () => {
    await goal(113, { end: '0 seconds', start: '-1 day' });
    await goal(114, { end: '-15 days', start: '-16 days' });
    await goal(115, { active: false });
    await goal(116, { start: '1 day' });
    await goal(117);
    assert.equal(find(await read(), 117), undefined);
    const p = await sweep();
    assert.equal(find(p,113).status, 'active', 'a recently closed goal can issue retroactively');
    assert.equal(find(await redeem(find(p,113).id),113).status, 'used', 'the voucher has its own validity period');
    for (const n of [114,115,116]) assert.equal(find(p,n), undefined);
    const v = find(p,117);
    assert.equal(find(await sweep(),117).id, v.id);
    assert.equal((await issued(117)).length, 1);
    await c.raw("update naturecare_private.marketer_goal_vouchers set issued_at=now()-interval '10 days',expires_at=now()-interval '1 day' where id=$1", [v.id]);
    assert.equal(find(await read(),117).status, 'expired');
    await assert.rejects(redeem(v.id), /انتهت/);
    assert.equal((await action(v.id, 621, 'extend')).voucher.status, 'active');
    assert.equal((await action(v.id, 621, 'extend')).replayed, true);
    assert.equal((await action(v.id, 622, 'cancel')).voucher.status, 'cancelled');
    await assert.rejects(redeem(v.id), /أُلغيت/);
    assert.equal((await issued(117)).length, 1);
    assert.equal(find(await sweep(),117).status, 'cancelled');
    assert.equal(await credits(v.id), 0);
    assert.equal(await c.count('select count(*) n from naturecare_private.club_admin_operations where target=$1 and member_id is null', [v.id]), 2);
  });

  await t.test('percent on her retained order lines only, same preview, price cap, replay and one per order', async () => {
    await goal(118, { value: 10, cap: 15 });
    await goal(119, { value: 12.5, cap: 1000 });
    const p = await sweep(), a = find(p,118), b = find(p,119);
    await assert.rejects(redeem(a.id), /اختاري الطلب/);
    await assert.rejects(redeem(a.id, other), /الطلب غير متاح/);
    await assert.rejects(redeem(a.id, first), /طلب مسلَّم/);
    percentOrder = await place(503, 3);
    await assert.rejects(redeem(a.id, percentOrder), /طلب مسلَّم/);
    await c.deliver(percentOrder);
    const offered = (await read()).voucher_orders;
    assert.deepEqual(offered.map(x => x.id), [percentOrder]);
    const app = await import('../apps/marketer/src/live/storefront/vouchers.ts');
    assert.equal(app.voucherCredit(a,offered[0]), 15);
    assert.equal(find(await redeem(a.id,percentOrder),118).amount, 15);
    assert.equal(find(await redeem(a.id,percentOrder),118).amount, 15);
    assert.equal(await credits(a.id), 1);
    assert.equal((await read()).voucher_orders.some(x => x.id===percentOrder), false);
    await assert.rejects(redeem(b.id,percentOrder), /قسيمة أخرى/);
    const next = await place(504, 2);
    await c.deliver(next);
    const ctx = await c.call('admin', 'select order_return_context($1)', [next]);
    await c.call('admin', 'select order_return_submit($1,$2,$3,$4,$5,$6)',
      [id(630), next, ctx.revision, JSON.stringify([{ item_id:ctx.items[0].item_id, qty:1 }]), 'رد قطعة', true]);
    const one = (await read()).voucher_orders.find(x => x.id===next);
    assert.equal(one.base, 100);
    assert.equal(find(await redeem(b.id,next),119).amount, app.voucherCredit(b,one));
    assert.ok((await c.call('sup','select marketer_activity()')).notices
      .some(n => n.body.includes(b.code) && n.body.includes('12.5 ل.س')));
  });

  await t.test('lost qualification after a return blocks a credit, repair retains existing history', async () => {
    await goal(120, { product: id(4) });
    const last = await place(505, 1, id(4));
    await c.deliver(last);
    const v = find(await read(),120);
    await c.giveBack(last);
    await assert.rejects(redeem(v.id), /تغيّر استحقاق القسيمة/);
    assert.equal(await credits(v.id), 0);
    const paid = find(await read(),118);
    await c.giveBack(percentOrder);
    assert.equal(find(await redeem(paid.id,percentOrder),118).status, 'used');
    assert.equal(await credits(paid.id), 1, 'a completed credit cannot be replayed after the sale is returned');
    await c.raw('select naturecare_private.goal_voucher_restore_repair()');
    assert.equal(find(await read(),118).order_id, percentOrder);
    assert.equal(find(await read(),120).id,v.id);
    await c.raw('update sales_teams set active=false where id=$1', [c.teams.A]);
    await assert.rejects(redeem(v.id), /يتطلب/);
    await assert.rejects(c.call('sup','select marketer_club_refresh()'));
  });
});
