const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { company, id } = require('./goals-fixture.cjs');
const { installPeerStorageFixture } = require('./captain-peer-storage-fixture.cjs');

test('ad storage and verified order attribution share the real sales boundaries', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const bizDb = new PGlite();
  const biz = await company('admedia', bizDb, { beforeMigration: async name => {
    if (name.endsWith('_peer_delivery_proofs.sql')) await installPeerStorageFixture(bizDb);
  }}).catch(async error => { await bizDb.close(); throw error; });
  try {
    await biz.marketer('m1', id(501), id(601), 'صاحبة الصفحة', '0911000821', biz.teams.A, 'sup');
    await biz.marketer('m2', id(502), id(602), 'مسوّقة ثانية', '0911000822', biz.teams.A, 'sup');
    const adminId = biz.who('admin').uid;
    const ownerId = biz.who('m1').uid;
    await biz.raw("insert into public.subscription_owners(user_id) values ($1)", [adminId]);

    const action = (role, side, command, target = null, payload = {}) => biz.call(
      role, side === 'admin'
        ? 'select public.ads_admin_action($1,$2::uuid,$3::jsonb,$4)'
        : 'select public.ads_member_action($1,$2::uuid,$3::jsonb,$4)',
      [command, target, JSON.stringify(payload), randomUUID()],
    );
    const run = (role, sql, args) => biz.call(role, sql, args);
    const media = ownerId + '/' + randomUUID() + '.png';
    const insertMedia = (role, target = media) => run(role,
      "insert into storage.objects(bucket_id,name,metadata) values('ads-creatives',$1,'{\"mimetype\":\"image/png\",\"size\":67}') returning name", [target]);
    const visible = role => run(role, "select count(*)::int from storage.objects where bucket_id='ads-creatives' and name=$1", [media]);
    await assert.rejects(insertMedia('m1'), /row-level security/);
    await action('admin', 'admin', 'update_settings', null, { enabled: true, min_budget: 10000, max_budget: 500000, max_duration_days: 14 });
    await assert.rejects(insertMedia('m2'), /row-level security/);
    assert.equal(await insertMedia('m1'), media);
    assert.equal(await visible('m1'), 1);
    assert.equal(await visible('m2'), 0);
    assert.equal(await visible('admin'), 0, 'unsubmitted owner media is private even from an operator');
    await biz.as('m1');
    assert.equal((await biz.db.query("delete from storage.objects where bucket_id='ads-creatives' and name=$1",[media])).affectedRows, 0);

    const draft = await action('m1', 'member', 'request_page', null, {
      platform: 'facebook', label: 'صفحة المسوّقة', url: 'https://www.facebook.com/example-store',
    });
    const pageId = draft.pages[0].id;
    const metaIdentity = '718000004';
    await action('admin', 'admin', 'page_awaiting_meta', pageId, { note: 'طلب صلاحية إعلانات للاختبار' });
    await action('m1', 'member', 'page_confirm', pageId);
    await action('admin', 'admin', 'page_verify', pageId, { meta_page_id: metaIdentity, label: 'صفحة المسوّقة', note: 'تفويض الصفحة في المعاينة' });
    const creative = {
      page_id: pageId, title: 'إعلان بملف خاص', creative_type: 'image', creative_url: 'ads-creatives/' + media,
      body: 'عرض اختباري', objective: 'messages', destination: 'https://m.me/example-store', region: 'دمشق',
      budget: 100000, duration_days: 3, mode: 'quick', placements: [],
    };
    const saved = await action('m1', 'member', 'save_draft', null, creative);
    const campaign = saved.campaigns[0].id;
    assert.equal(await visible('admin'), 0);
    await action('m1', 'member', 'submit', campaign);
    assert.equal(await visible('admin'), 1);
    await action('admin', 'admin', 'request_changes', campaign, { note: 'يرجى تعديل نص الإعلان' });
    await action('m1', 'member', 'save_draft', campaign, { ...creative, body: 'تعديل مسودة الإعلان' });
    assert.equal(await visible('admin'), 0, 'an edited revision only becomes visible after submission');
    await action('m1', 'member', 'submit', campaign);
    assert.equal(await visible('admin'), 1);

    // Independent attribution checks: create a verified order after the style
    // of the normal checkout; no customer details are projected into Ads.
    await biz.raw("update naturecare_private.ads_campaigns set status='active',meta_campaign_id='770000444' where id=$1", [campaign]);
    const tracking = (await run('m1', 'select public.ads_member_workspace()')).campaigns[0].tracking_code;
    assert.equal(tracking, 'ADS-' + campaign.toUpperCase());
    const place = (role, key, note) => biz.place(role, key, [{product_id:id(1), qty:1, profit:2}], {note});
    const number = async order => (await biz.raw('select order_no from public.orders where id=$1', [order]))[0].order_no;
    const goodOrder = await place('m1', id(651), 'مرجع الإعلان ' + tracking);
    const wrongOrder = await place('m2', id(652), tracking);
    const editedOrder = await place('m1', id(653), 'طلب بدون مرجع');
    const goodNo = await number(goodOrder), wrongNo = await number(wrongOrder), editedNo = await number(editedOrder);
    await biz.raw('update public.orders set note=$2 where id=$1', [editedOrder, tracking]);
    const confirm = (role, no) => run(role, 'select public.ads_link_delivered_order($1,$2)', [campaign, no]);
    await assert.rejects(confirm('admin', goodNo), /غير مسلّم/);
    await assert.rejects(confirm('admin', wrongNo), /لم يُسجَّل/);
    await assert.rejects(confirm('admin', editedNo), /لم يُسجَّل/);
    assert.equal(await biz.count('select count(*) n from naturecare_private.ads_order_attribution where campaign_id=$1', [campaign]), 1);
    await assert.rejects(confirm('m1', goodNo), /غير مسموح/);
    await biz.deliver(goodOrder);
    await confirm('admin', goodNo);
    await confirm('admin', goodNo);
    assert.equal((await run('m1', 'select public.ads_member_workspace()')).campaigns[0].delivered_orders, 1);
    await biz.giveBack(goodOrder);
    assert.equal((await run('m1', 'select public.ads_member_workspace()')).campaigns[0].delivered_orders, null);
  } finally {
    await biz.db.close();
  }
});
