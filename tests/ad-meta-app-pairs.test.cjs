// One Meta consent can return a Facebook Page together with the Instagram professional account linked to it. The stored
// result keeps that link (the Page key on the Instagram asset), so the member can save both with one confirmation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { company, id } = require('./goals-fixture.cjs');

const state = label => createHash('sha256').update(label).digest('hex');
const page = {
  key: 'facebook:223456789', platform: 'facebook', metaId: '223456789', name: 'NatureCare Official',
  url: 'https://www.facebook.com/naturecare.official', pictureUrl: 'https://scontent.xx.fbcdn.net/page.jpg',
};
const linked = {
  key: 'instagram:17841400000000001', platform: 'instagram', metaId: '17841400000000001', name: '@naturecare',
  url: 'https://www.instagram.com/naturecare/', pictureUrl: 'https://scontent.cdninstagram.com/ig.jpg', pageKey: page.key,
};

test('an Instagram account in the result keeps the key of the Page it is linked to', async () => {
  const c = await company('adsmetapair');
  const service = async (sql, args) => { await c.db.exec('reset role; set role service_role'); return c.one(sql, args); };
  try {
    await c.marketer('Mira', id(4700), id(4701), 'Mira', '0900000470', c.teams.A, 'sup');
    await c.raw('update naturecare_private.ads_settings set enabled = true where id');
    const mira = c.who('Mira').uid;
    const { attemptId } = await service('select ads_meta_app_begin($1,$2,$3)', [mira, state('pair'), null]);
    await service('select ads_meta_app_claim($1,$2)', [mira, attemptId]);
    await service('select ads_meta_finish($1,$2,$3::jsonb)', [attemptId, 'ready', JSON.stringify([page, linked])]);
    const { assets } = await service('select ads_meta_status($1,$2)', [mira, attemptId]);
    assert.equal(assets.find(asset => asset.key === linked.key).pageKey, page.key);
  } finally {
    await c.db.close();
  }
});
