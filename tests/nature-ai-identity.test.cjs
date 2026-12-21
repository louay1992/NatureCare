// Exercise authenticated PostgREST calls against the real schema, including session and role changes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');
const { claims, seedAccount } = require('./database-fixture.cjs');

test('NatureCare AI | identity always follows the signed-in account and current personal storefront', async t => {
  const c = await company('ncaid');
  t.after(() => c.db.close());
  const owner = id(201);
  const email = 'ai-owner@example.test';
  await seedAccount(c.db, email, owner);
  await c.raw('insert into subscription_owners(user_id) values ($1)', [owner]);
  await c.marketer('member', id(202), id(203), 'زهرة', '0900000612', c.teams.A, 'sup');
  const rpc = 'select public.nature_ai_identity($1::uuid, $2::jsonb)';
  const own = async (options = {}, user = owner, scope = {}) => {
    await c.db.exec('reset role; set role authenticated');
    await c.one("select set_config('request.jwt.claims',$1,false)", [claims(email, owner, options)]);
    return c.one(rpc, [user, scope]);
  };
  const check = (who, scope, uid = c.who(who).uid) => c.call(who, rpc, [uid, JSON.stringify(scope)]);
  const scope = async (who, role) => {
    const start = await c.call(who, 'select showcase_open()');
    const value = { role, teamId: c.teams.A, storeId: start.store.id, platform: 'android', appVersion: '1.0.0' };
    assert.equal(await check(who, value), null, 'a draft is not an active store');
    await c.call(who, 'select showcase_publish($1)', [start.draft_revision]);
    return value;
  };
  const m = await scope('member', 'marketer');
  const s = await scope('sup', 'supervisor');
  const expected = (who, input) => ({
    account: c.who(who).uid, role: input.role, team: input.teamId, store: input.storeId,
  });

  await t.test('owner access needs the actual owner and a strong session', async () => {
    assert.deepEqual(await own(), { account: owner, role: 'owner', team: 'lab', store: 'lab' });
    assert.equal(await own({ aal: 'aal1' }), null);
    assert.equal(await own({}, c.who('admin').uid), null);
    assert.equal(await own({}, owner, m), null);
    for (const who of ['admin', 'manager', 'cap1', 'sup', 'member']) {
      assert.equal(await check(who, {}), null);
      assert.equal(await check(who, {}, owner), null);
    }
    for (const role of ['anon', 'service_role']) {
      await c.db.exec('reset role; set role ' + role);
      await assert.rejects(c.one(rpc, [owner, {}]), /permission denied/);
    }
  });

  await t.test('same team, different role and store, no view-as or extra fields', async () => {
    assert.deepEqual(await check('member', m), expected('member', m));
    assert.deepEqual(await check('sup', s), expected('sup', s));
    assert.equal(await check('sup', m, c.who('member').uid), null);
    for (const [who, mine, other] of [['member', m, s], ['sup', s, m]]) {
      for (const bad of [other, { ...mine, teamId: c.teams.B }, { ...mine, storeId: other.storeId },
        { ...mine, role: other.role }, { ...mine, storeId: null }, { ...mine, teamId: 'unknown' },
        { ...mine, mode: 'team' }, { ...mine, role: 'owner' }, { ...mine, platform: 'tv' },
        { ...mine, appVersion: 1 }, [], 'bad', null]) {
        assert.equal(await check(who, bad), null);
      }
    }
  });

  await t.test('the signed token alone cannot bypass OTP, user suspension, or a disabled team', async () => {
    const uid = c.who('member').uid;
    await c.raw('delete from naturecare_private.otp_verified_sessions where user_id=$1', [uid]);
    assert.equal(await check('member', m), null);
    await c.raw('insert into naturecare_private.otp_verified_sessions(session_id,user_id) values ($1,$1)', [uid]);
    await c.raw("update auth.users set banned_until=now()+interval '1 hour' where id=$1", [uid]);
    assert.equal(await check('member', m), null);
    await c.raw('update auth.users set banned_until=null where id=$1', [uid]);
    await c.raw('update sales_teams set active=false where id=$1', [m.teamId]);
    assert.equal(await check('member', m), null);
    assert.equal(await check('sup', s), null);
    await c.raw('update sales_teams set active=true where id=$1', [m.teamId]);
    assert.deepEqual(await check('member', m), expected('member', m));
  });

  await t.test('a second read after withdrawal must not deliver the pending reply', async () => {
    await c.raw("update seller_stores set status='paused' where id=$1", [s.storeId]);
    assert.equal(await check('sup', s), null);
    assert.deepEqual(await check('member', m), expected('member', m));
    await c.raw("update marketer_memberships set status='suspended' where id=$1", [c.members.member]);
    assert.equal(await check('member', m), null);
    await c.raw("update auth.sessions set not_after=now()-interval '1 minute' where user_id=$1", [owner]);
    assert.equal(await own(), null);
  });
});
