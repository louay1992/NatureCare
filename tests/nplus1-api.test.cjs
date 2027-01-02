const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { company, id } = require('./goals-fixture.cjs');
const { seedAccount, userId, claims } = require('./database-fixture.cjs');

test('saving a training team locks all matching active role assignments in one read', async t => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { handlePractice } = await import('../netlify/training/accounts.mjs');
  const db = new PGlite();
  t.after(() => db.close());
  for (const migration of ['20261128190500_training_accounts', '20261128195900_practice_teams']) {
    await db.exec(fs.readFileSync('netlify/database/migrations/' + migration + '.sql', 'utf8'));
  }
  for (const [i, role] of ['supervisor', 'manager', 'deputy'].entries()) {
    await db.query('insert into practice_accounts(id,role,phone,name,password_hash,approved) values ($1,$2,$3,$2,$4,true)',
      [id(i + 1), role, '000000000' + i, 'test']);
  }
  const statements = [];
  const save = extra => db.transaction(tx => handlePractice({
    query(sql, params) { statements.push(sql); return tx.query(sql, params); },
  }, { action: 'save-team', id: id(10), name: 'Team', join_code: 'TEST2026',
    supervisor_id: id(1), manager_id: id(2), ...extra }, { admin: true }));
  for (const deputy_id of [null, id(3)]) {
    statements.length = 0;
    await save({ deputy_id });
    assert.equal(statements.length, 3);
    assert.match(statements[0], /for share/i);
    assert.equal((await db.query('select deputy_id from practice_teams')).rows[0].deputy_id, deputy_id);
  }
  await db.query('update practice_accounts set active=false where id=$1', [id(3)]);
  for (const bad of [{ deputy_id: id(3) }, { supervisor_id: id(2), manager_id: id(1) },
    { manager_id: id(1) }, { manager_id: id(999) }, { manager_id: null }, { deputy_id: 'invalid' }]) {
    statements.length = 0;
    await assert.rejects(save(bad), /الدور/);
    assert.ok(statements.every(s => /^select/i.test(s)));
  }
});

test('one owner read preserves comparison order, unavailable slots, facts and account boundaries', async t => {
  const { consultOwner } = await import('../supabase/functions/admin-ai/consultation.js');
  const { explainOrder } = await import('../supabase/functions/admin-ai/logic.js');
  const c = await company('batchapi');
  t.after(() => c.db.close());
  const owner = 'batch-owner@example.test';
  await seedAccount(c.db, owner);
  await c.raw('insert into public.subscription_owners(user_id) values($1)', [userId(owner)]);
  const [first, second] = await c.raw(`insert into public.orders(id,customer_name,customer_phone,captain_id,status,note)
    values ($1,'PRIVATE','0944999902',$3,'assigned','PRIVATE'), ($2,'PRIVATE','0944999903',$3,'assigned','PRIVATE')
    returning id,order_no::text as number`, [id(201), id(202), id(2)]);
  await c.raw(`insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note)
    values($1,$2,$3,'address','PRIVATE')`, [id(204), first.id, id(2)]);
  await c.raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to,confirmed,note)
    values($1,$2,'postpone',now(),now()+interval '1 day',now()+interval '2 days',false,'PRIVATE')`, [first.id, id(2)]);
  await c.raw(`insert into order_stock_holds(order_id,warehouse_id,product_id,needed,short,state,eta,eta_basis)
    values($1,$2,$3,3,3,'out',now(),'lead')`, [second.id, id(3), id(1)]);
  await c.raw('insert into stock_reservations(order_id,warehouse_id,product_id,qty) values($1,$2,$3,4)', [first.id,id(3),id(4)]);
  const compare = refs => c.one('select admin_ai_compare_orders($1::text[])', [refs]);
  const pair = [second.number, first.id];
  for (const role of ['admin', 'sup', 'cap1']) {
    await c.as(role);
    await assert.rejects(compare(pair), { code: '42501' });
  }
  for (const role of ['anon', 'service_role']) {
    await c.db.exec('reset role; set role ' + role);
    await assert.rejects(compare(pair), { code: '42501' });
  }
  await c.db.exec('reset role; set role authenticated');
  await c.db.query("select set_config('request.jwt.claims',$1,false)", [claims(owner)]);
  for (const bad of [null, [], [first.id], [...pair, ...pair]]) {
    await assert.rejects(compare(bad), { code: '22023' });
  }
  const titles = view => view.evidence.filter(x => !x.title.includes('التحصيل')).map(x => x.title);
  for (const refs of [pair, [first.number, '9999999999999999999', second.id], [first.id, 'x', '00' + first.number]]) {
    const expected = [];
    for (const ref of refs) {
      const row = await c.one('select admin_ai_order_snapshot($1,false)', [ref]);
      expected.push(row && explainOrder(row));
    }
    const calls = [];
    let records, modelFacts;
    const { response } = await consultOwner({
      refs, input: { question: 'مقارنة' },
      async rpc(name, args) {
        calls.push([name, args]);
        records = await compare(args.p_refs);
        return records;
      },
      modelRpc: async name => name === 'admin_ai_begin_model_call' ? { id: id(207), model: 'test' } : true,
      consultant: { async answer(_model, _question, facts) {
        modelFacts = facts;
        return { usage: { input: 5, cached: 0, output: 4 }, reply: 'نتيجة المقارنة' };
      } },
    });
    assert.deepEqual(calls, [['admin_ai_compare_orders', { p_refs: refs }]]);
    assert.doesNotMatch(JSON.stringify(records), /PRIVATE|09449999|payment/);
    assert.deepEqual(records.map(x => x && x.id), expected.map(x => x && x.order.id));
    assert.deepEqual(response.evidence.map(x => x.detail), expected.filter(Boolean).map(x => x.lead));
    assert.deepEqual(modelFacts.sources.map(x => x.facts), expected.filter(Boolean).map(titles));
    assert.equal(response.unavailable.length, refs.length === 2 ? 0 : 1);
    if (refs.length === 3) assert.match(response.evidence[1].title, /الثالث/);
  }

  await t.test('one service-only read returns the selected Meta assets in request order and rechecks eligibility', async () => {
    await c.marketer('Mira', id(4700), id(4701), 'Mira', '0900000470', c.teams.A, 'sup');
    await c.raw('update naturecare_private.ads_settings set enabled = true where id');
    const mira = c.who('Mira').uid;
    const page = { key: 'facebook:223456789', platform: 'facebook', metaId: '223456789', name: 'Test Page',
      url: 'https://www.facebook.com/test.example' };
    const linked = { key: 'instagram:17841400000000001', platform: 'instagram', metaId: '17841400000000001',
      name: '@test', url: 'https://www.instagram.com/test/', pageKey: page.key };
    const service = () => c.db.exec('reset role; set role service_role');
    await service();
    const { attemptId } = await c.one('select ads_meta_app_begin($1,$2,null)', [mira, 'a'.repeat(64)]);
    await c.one('select ads_meta_app_claim($1,$2)', [mira, attemptId]);
    await c.one('select ads_meta_finish($1,$2,$3::jsonb)', [attemptId, 'ready', JSON.stringify([linked, page])]);
    const keys = [page.key, linked.key];
    const read = (user = mira, list = keys) => c.one('select ads_meta_candidates($1,$2,$3)', [user, attemptId, list]);
    const selected = await read();
    assert.deepEqual(selected.map(x => x.key), keys);
    assert.equal(selected[1].pageKey, page.key);
    assert.ok(selected.every(x => !('url' in x)));
    assert.deepEqual(await read(id(999)), []);
    assert.deepEqual(await read(mira, [...keys, page.key]), []);
    await c.as('Mira');
    await assert.rejects(read(), { code: '42501' });
    await c.db.exec('reset role; set role anon');
    await assert.rejects(read(), { code: '42501' });
    await c.raw('update naturecare_private.ads_settings set enabled=false where id');
    await service();
    assert.deepEqual(await read(), []);
    await c.raw('update naturecare_private.ads_settings set enabled=true where id');
    await c.raw("update naturecare_private.ads_meta_attempts set expires_at=now()-interval '1 second' where id=$1", [attemptId]);
    await service();
    assert.deepEqual(await read(), []);
  });
});
