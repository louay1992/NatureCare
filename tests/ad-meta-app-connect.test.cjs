// Connecting a Facebook Page and its linked Instagram professional account through the official Facebook app (app
// switch). The Edge Function opens an attempt bound to the member and, when she started from the campaign wizard, to her
// own draft; the app returns a user token that only the Edge Function verifies with Meta. The database keeps the
// attempt, the claim, and the public asset list (an Instagram account keeps the key of the Page it is linked to).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { company, id } = require('./goals-fixture.cjs');

const state = label => createHash('sha256').update(label).digest('hex');

async function setup(prefix) {
  const c = await company(prefix);
  await c.marketer('Mira', id(4600), id(4601), 'Mira', '0900000460', c.teams.A, 'sup');
  await c.marketer('Rana', id(4610), id(4611), 'Rana', '0900000461', c.teams.A, 'sup');
  await c.raw('update naturecare_private.ads_settings set enabled = true where id');
  const service = async (sql, args) => { await c.db.exec('reset role; set role service_role'); return c.one(sql, args); };
  const draft = async owner => (await c.raw(`with page as (
      insert into naturecare_private.ads_pages(owner_id, platform, url, label)
      values ($1::uuid, 'facebook', $2, 'صفحة') returning id)
    insert into naturecare_private.ads_campaigns(owner_id, page_id, title) select $1::uuid, id, 'ترويج' from page returning id`,
    [owner, 'https://www.facebook.com/p' + owner.slice(0, 8)]))[0].id;
  return { ...c, service, draft, mira: c.who('Mira').uid, rana: c.who('Rana').uid };
}

test('an app-switch attempt is bound to the member and to her own draft only', async () => {
  const c = await setup('adsmetaapp1');
  try {
    const miraDraft = await c.draft(c.mira);
    const ranaDraft = await c.draft(c.rana);
    await assert.rejects(c.service('select ads_meta_app_begin($1,$2,$3)', [c.mira, state('foreign'), ranaDraft]), /المسودة غير متاحة/);
    const { attemptId, draftId } = await c.service('select ads_meta_app_begin($1,$2,$3)', [c.mira, state('app'), miraDraft]);
    assert.equal(draftId, miraDraft);
    const [stored] = await c.raw('select surface, draft_id from naturecare_private.ads_meta_attempts where id = $1', [attemptId]);
    assert.deepEqual(stored, { surface: 'meta_app', draft_id: miraDraft });
    // The browser callback cannot claim an app-switch attempt by its state.
    assert.equal(await c.service('select ads_meta_claim($1)', [state('app')]), null);
  } finally {
    await c.db.close();
  }
});

test('a campaign returned for changes can bind an app-switch attempt; a sent one cannot', async () => {
  const c = await setup('adsmetaapp9');
  try {
    const returned = await c.draft(c.mira);
    await c.raw("update naturecare_private.ads_campaigns set status = 'changes_needed' where id = $1", [returned]);
    const { draftId } = await c.service('select ads_meta_app_begin($1,$2,$3)', [c.mira, state('returned'), returned]);
    assert.equal(draftId, returned);
    const sent = await c.draft(c.rana);
    await c.raw("update naturecare_private.ads_campaigns set status = 'submitted' where id = $1", [sent]);
    await assert.rejects(c.service('select ads_meta_app_begin($1,$2,$3)', [c.rana, state('sent'), sent]), /المسودة غير متاحة/);
  } finally {
    await c.db.close();
  }
});

test('only the member who opened an app-switch attempt can claim it, and only once', async () => {
  const c = await setup('adsmetaapp2');
  try {
    const { attemptId } = await c.service('select ads_meta_app_begin($1,$2,$3)', [c.mira, state('claim'), null]);
    assert.deepEqual(await c.service('select ads_meta_app_claim($1,$2)', [c.rana, attemptId]), { claimed: false, status: 'expired' });
    assert.deepEqual(await c.service('select ads_meta_app_claim($1,$2)', [c.mira, attemptId]), { claimed: true, status: 'pending' });
    assert.deepEqual(await c.service('select ads_meta_app_claim($1,$2)', [c.mira, attemptId]), { claimed: false, status: 'pending' });
  } finally {
    await c.db.close();
  }
});
