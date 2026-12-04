const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { company, id } = require('./goals-fixture.cjs');

const state = label => createHash('sha256').update(label).digest('hex');
const page = {
  key: 'facebook:123456789',
  platform: 'facebook',
  metaId: '123456789',
  name: 'صفحة ميرا',
  url: 'https://www.facebook.com/naturecare.mira',
  pictureUrl: 'https://scontent.xx.fbcdn.net/example.jpg',
};
const sql = {
  eligible: 'select ads_meta_eligible($1)',
  begin: 'select ads_meta_begin($1,$2,$3)',
  claim: 'select ads_meta_claim($1)',
  finish: 'select ads_meta_finish($1,$2,$3::jsonb)',
  status: 'select ads_meta_status($1,$2)',
  cancel: 'select ads_meta_cancel($1,$2)',
  candidate: 'select ads_meta_candidate($1,$2,$3)',
  attach: 'select ads_meta_attach($1,$2,$3,$4)',
  target: 'select ads_meta_recheck_target($1,$2)',
  verify: 'select ads_meta_apply_verification($1,$2)',
};

test('Meta discovery and page verification share the real Ads authorization boundary', async t => {
  const c = await company('adsmeta');
  const { db, one, call, raw, count, who } = c;
  const service = async (name, ...args) => {
    await db.exec('reset role; set role service_role');
    return one(sql[name], args);
  };
  const connectIntent = async (owner, label, assets = [page]) => {
    const hash = state(label);
    const { attemptId } = await service('begin', owner, hash, 'native');
    assert.deepEqual(await service('claim', hash), { attemptId, surface: 'native' });
    assert.equal(await service('finish', attemptId, 'ready', JSON.stringify(assets)), true);
    return attemptId;
  };
  try {
    await c.marketer('Mira', id(4500), id(4501), 'Mira', '0900000450', c.teams.A, 'sup');
    await c.marketer('Rana', id(4510), id(4511), 'Rana', '0900000451', c.teams.A, 'sup');
    const mira = who('Mira').uid;
    const rana = who('Rana').uid;
    await t.test('only the Edge service may access linking RPCs and only eligible members may start', async () => {
      assert.equal(await service('eligible', mira), false);
      await assert.rejects(service('begin', mira, state('off'), 'web'), /غير متاح/);
      await raw('update naturecare_private.ads_settings set enabled = true where id');
      assert.equal(await service('eligible', mira), true);
      assert.equal(await service('eligible', who('sup').uid), true);
      assert.equal(await service('eligible', who('manager').uid), false);
      await assert.rejects(service('begin', mira, 'not-a-hash', 'web'), /غير صالحة/);
      await assert.rejects(call('Mira', sql.begin, [mira, state('direct-user'), 'web']), /permission denied/);
      await assert.rejects(call('Mira', sql.attach, [mira, id(4512), page.key, true]), /permission denied/);
      await assert.rejects(call('Mira', 'select * from naturecare_private.ads_meta_attempts'), /permission denied/);
      await assert.rejects(call('Mira', sql.verify, [mira, id(4513)]), /permission denied/);
      await db.exec('reset role; set role anon');
      await assert.rejects(one(sql.claim, [state('anon')]), /permission denied/);
    });

    await t.test('callback state is single use and status assets never expose private provider data', async () => {
      const { attemptId } = await service('begin', mira, state('single-use'), 'web');
      assert.equal(await service('finish', attemptId, 'ready', JSON.stringify([page])), false);
      assert.equal(await service('claim', state('wrong')), null);
      await db.exec('reset role; set role service_role');
      const claims = await Promise.all([one(sql.claim, [state('single-use')]), one(sql.claim, [state('single-use')])]);
      assert.deepEqual(claims.filter(Boolean), [{ attemptId, surface: 'web' }]);
      assert.deepEqual(await service('status', mira, attemptId), { status: 'pending', assets: [] });
      assert.deepEqual(await service('status', rana, attemptId), { status: 'expired', assets: [] });
      const malicious = {
        ...page, key: 'facebook:987654321', metaId: '987654321',
        url: 'https://facebook.com.attacker.test/987654321',
      };
      assert.equal(await service('finish', attemptId, 'ready', JSON.stringify([
        { ...page, access_token: 'discard-the-token', page_access_token: 'discard-this-too' },
        malicious,
      ])), true);
      assert.equal(await service('finish', attemptId, 'cancelled', '[]'), false);
      assert.deepEqual(await service('status', mira, attemptId), {
        status: 'ready', assets: [{ key: page.key, platform: page.platform, name: page.name, pictureUrl: page.pictureUrl }],
      });
      assert.deepEqual(await service('candidate', mira, attemptId, page.key), page);
      assert.equal(await service('candidate', rana, attemptId, page.key), null);
      const [{ assets }] = await raw('select assets from naturecare_private.ads_meta_attempts where id=$1', [attemptId]);
      assert.deepEqual(assets, [page]);
      assert.equal(await service('cancel', rana, attemptId), false);
      assert.equal(await service('cancel', mira, attemptId), true);
      assert.equal(await service('candidate', mira, attemptId, page.key), null);
      assert.deepEqual(await service('status', mira, attemptId), { status: 'cancelled', assets: [] });
    });

    await t.test('new login displaces stale attempts, and expiry rejects replay and scrubs data', async () => {
      const { attemptId: old } = await service('begin', mira, state('displaced'), 'web');
      const attemptId = await connectIntent(mira, 'expires');
      assert.deepEqual(await service('status', mira, old), { status: 'expired', assets: [] });
      assert.equal(await service('claim', state('displaced')), null);
      await raw("update naturecare_private.ads_meta_attempts set expires_at=now()-interval '1 minute' where id=$1", [attemptId]);
      await assert.rejects(service('attach', mira, attemptId, page.key, true), /انتهت جلسة الربط/);
      assert.deepEqual(await service('status', mira, attemptId), { status: 'expired', assets: [] });
      assert.equal(await count('select count(*) n from naturecare_private.ads_meta_attempts where owner_id=$1', [mira]), 0);
      const idle = await connectIntent(mira, 'idle-expiry');
      await raw("update naturecare_private.ads_meta_attempts set expires_at=now()-interval '1 minute' where id=$1", [idle]);
      assert.equal(await count('select naturecare_private.ads_meta_purge() n'), 1);
      assert.deepEqual(await service('status', mira, idle), { status: 'expired', assets: [] });
    });

    await t.test('an OAuth selection reuses a manual request without funding it', async () => {
      const manualId = id(4520);
      await call('Mira', 'select ads_member_action($1,$2,$3::jsonb,$4)', [
        'request_page', null, JSON.stringify({
          platform: 'facebook', label: page.name, url: 'https://m.facebook.com/naturecare.mira/',
        }), manualId,
      ]);
      assert.equal(await service('target', mira, manualId), null);
      const attemptId = await connectIntent(mira, 'manual-link');
      await assert.rejects(service('attach', rana, attemptId, page.key, true), /انتهت جلسة الربط/);
      await assert.rejects(service('attach', mira, attemptId, 'facebook:987654321', true), /غير متاحة/);
      assert.deepEqual(await service('attach', mira, attemptId, page.key, false), { pageId: manualId, status: 'pending' });
      assert.deepEqual(await service('attach', mira, attemptId, page.key, false), { pageId: manualId, status: 'pending' });
      assert.equal(await count('select count(*) n from naturecare_private.ads_pages where owner_id=$1', [mira]), 1);
      assert.deepEqual(await service('target', mira, manualId), { platform: 'facebook', metaId: page.metaId, status: 'pending' });
      assert.equal(await service('target', rana, manualId), null);
      assert.deepEqual(await service('verify', mira, manualId), { pageId: manualId, status: 'verified' });
      assert.deepEqual(await service('verify', mira, manualId), { pageId: manualId, status: 'verified' });
      assert.deepEqual(await service('attach', mira, attemptId, page.key, false), { pageId: manualId, status: 'verified' });
      const events = await raw('select kind from naturecare_private.ads_page_events where page_id=$1 order by id', [manualId]);
      assert.deepEqual(events.map(event => event.kind), ['requested', 'meta_connected', 'meta_verified']);
      assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind like 'ad_campaign_%'"), 0);
      assert.equal(await count('select count(*) n from naturecare_private.ads_campaigns'), 0);
    });

    await t.test('verified identities are isolated, and a delayed retry cannot undo a revocation', async () => {
      const otherAttempt = await connectIntent(rana, 'other-owner');
      await assert.rejects(service('attach', rana, otherAttempt, page.key, true), /مرتبطة مسبقاً/);
      assert.equal(await count('select count(*) n from naturecare_private.ads_pages where owner_id=$1', [rana]), 0);
      const myAttempt = await connectIntent(mira, 'retry-after-disconnect');
      const attached = await service('attach', mira, myAttempt, page.key, false);
      await call('Mira', 'select ads_member_action($1,$2,$3::jsonb,$4)', [
        'disconnect_page', attached.pageId, '{}', id(4530),
      ]);
      assert.equal(await service('target', mira, attached.pageId), null);
      await assert.rejects(service('verify', mira, attached.pageId), /غير متاحة/);
      await assert.rejects(service('attach', mira, myAttempt, page.key, true), /أُغلق التفويض/);
      assert.equal(await count('select count(*) n from naturecare_private.ads_pages where owner_id=$1', [mira]), 1);
    });
  } finally {
    await db.close();
  }
});
