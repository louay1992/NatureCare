// Marketer notices that point somewhere other than an order, a pickup or Plus (owner's notification-centre audit,
// 6 December 2026): «عرض إعلانكِ جاهز» carries the campaign, the offer and its version, so the inbox can open that
// offer of that campaign; page notices point at «صفحاتي»; and older ad notices without a destination are linked once
// where the record proves which campaign they belong to, or else marked for «إعلاناتي».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

const pageInput = { platform: 'facebook', label: 'صفحة المسوّقة', url: 'https://www.facebook.com/nc.notice.test' };
const pageId = id(4101), first = id(4102), second = id(4103), ranaPage = id(4104), ranaAd = id(4105);
const evidence = 'تحققت من معاينة الحملة';
const input = {
  page_id: pageId, title: 'إعلان عبوة الورد', creative_url: 'https://www.facebook.com/nc.notice.test/posts/123456',
  creative_type: 'post', objective: 'messages', destination: 'رسائل الصفحة', region: 'Damascus',
  budget: 100000, duration_days: 4, mode: 'advanced', placements: ['facebook_feed'], product_id: id(1),
};
const terms = () => ({ media_budget: 100000, fee: 1000, tax: 500, currency: 'USD', fx_rate: 10000,
  expires_at: new Date(Date.now() + 3600000).toISOString() });
const find = (workspace, campaign) => workspace.campaigns.find(c => c.id === campaign);

test('ad notices carry the campaign and offer they are about, for their owner only', async t => {
  const c = await company('notice');
  const { call, raw, who } = c;
  const key = (() => { let n = 4200; return () => id(n++); })();
  const member = (action, entity, data = {}, request = key(), role = 'Mira') =>
    call(role, 'select ads_member_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const admin = (action, entity, data = {}, request = key()) =>
    call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const notices = async (role = 'Mira') => (await call(role, 'select marketer_activity()')).notices;
  const titled = async (title, role = 'Mira') => (await notices(role)).filter(n => n.title === title);
  try {
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000301', c.teams.A, 'sup');
    await c.marketer('Rana', id(21), id(121), 'Rana', '0900000302', c.teams.A, 'sup');
    await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
    await admin('update_settings', null, { enabled: true });

    await t.test('page decisions point at her pages, not at a campaign', async () => {
      await member('request_page', null, pageInput, pageId);
      await admin('page_awaiting_meta', pageId, { note: 'أُرسل التفويض' });
      await member('page_confirm', pageId);
      await admin('page_verify', pageId, { label: 'Mira Ads', meta_page_id: '182837291', note: evidence });
      const [ready] = await titled('صفحتكِ جاهزة للإعلان');
      assert.equal(ready.kind, 'system');
      assert.equal(ready.target, 'ads_pages');
      assert.equal(ready.ads_campaign_id, null);
      assert.equal(ready.ads_quote_id, null);
    });

    await t.test('each offer names its campaign, offer and version; a new offer does not move the old notice', async () => {
      await member('save_draft', null, input, first);
      await member('submit', first);
      const one = find(await admin('quote', first, terms()), first).quote;
      const two = find(await admin('quote', first, terms()), first).quote;
      const offers = await titled('عرض إعلانكِ جاهز');
      assert.equal(offers.length, 2);
      const [newest, older] = offers;
      assert.deepEqual([newest.target, newest.ads_campaign_id, newest.ads_quote_id, newest.ads_quote_version],
        ['ads_campaign', first, two.id, 2]);
      assert.deepEqual([older.target, older.ads_campaign_id, older.ads_quote_id, older.ads_quote_version],
        ['ads_campaign', first, one.id, 1]);
    });

    await t.test('two campaigns of the same account each get their own destination', async () => {
      await member('save_draft', null, { ...input, title: 'حملة الشامبو' }, second);
      await member('submit', second);
      const q = find(await admin('quote', second, terms()), second).quote;
      const [newest] = await titled('عرض إعلانكِ جاهز');
      assert.deepEqual([newest.ads_campaign_id, newest.ads_quote_id, newest.ads_quote_version], [second, q.id, 1]);
      await admin('request_changes', first, { note: 'عدّلي النص' });
      const [change] = await titled('تعديل مطلوب لإعلانكِ');
      assert.deepEqual([change.target, change.ads_campaign_id, change.ads_quote_id], ['ads_campaign', first, null]);
    });

    await t.test('another marketer sees none of it, and her own offer points at her own campaign', async () => {
      assert.equal((await titled('عرض إعلانكِ جاهز', 'Rana')).length, 0);
      await member('request_page', null, { ...pageInput, label: 'صفحة رنا', url: 'https://www.facebook.com/nc.rana.notice' }, ranaPage, 'Rana');
      await admin('page_awaiting_meta', ranaPage, { note: 'إرسال التفويض' });
      await admin('page_verify', ranaPage, { meta_page_id: '182837299', label: 'Rana Ads', note: evidence });
      await member('save_draft', null, { ...input, page_id: ranaPage }, ranaAd, 'Rana');
      await member('submit', ranaAd, {}, key(), 'Rana');
      await admin('quote', ranaAd, terms());
      const [hers] = await titled('عرض إعلانكِ جاهز', 'Rana');
      assert.equal(hers.ads_campaign_id, ranaAd);
      assert.equal((await titled('عرض إعلانكِ جاهز')).length, 3);
      assert.equal(await c.count('select count(*) n from naturecare_private.marketer_notices where ads_campaign_id is not null and member_id <> (select id from public.marketer_memberships m where m.auth_user_id = (select owner_id from naturecare_private.ads_campaigns where id = ads_campaign_id))'), 0);
      await assert.rejects(call('Mira', 'select naturecare_private.ads_link_notices()'), /permission denied/);
    });

    await t.test('older ad notices are linked where the record proves it, else marked for «إعلاناتي»', async () => {
      const member_id = c.members.Mira;
      const quote = (await raw('select id, version, created_at from naturecare_private.ads_quotes where campaign_id = $1 order by version limit 1', [first]))[0];
      const legacy = (await raw(`insert into naturecare_private.marketer_notices(member_id, kind, title, body, created_at)
        values ($1, 'system', 'عرض إعلانكِ جاهز', 'راجعي الميزانية وهوية الصفحة قبل تأكيد الحجز.', $2),
               ($1, 'system', 'تم تشغيل إعلانكِ', 'أكّدت الإدارة ظهور حملتكِ في Meta.', now() - interval '3 days'),
               ($1, 'system', 'صفحتكِ بانتظار الموافقة', 'أكملي تفويض الإعلان في Meta.', now() - interval '3 days'),
               ($1, 'system', 'تحديث النظام', 'نص عام لا يخص الإعلانات.', now() - interval '3 days')
        returning id, title`, [member_id, quote.created_at])).reduce((all, row) => ({ ...all, [row.title]: row.id }), {});
      await raw('select naturecare_private.ads_link_notices()');
      const row = async title => (await raw('select target, ads_campaign_id, ads_quote_id, ads_quote_version from naturecare_private.marketer_notices where id = $1', [legacy[title]]))[0];
      assert.deepEqual(await row('عرض إعلانكِ جاهز'), { target: 'ads_campaign', ads_campaign_id: first, ads_quote_id: quote.id, ads_quote_version: 1 });
      assert.deepEqual(await row('تم تشغيل إعلانكِ'), { target: 'ads', ads_campaign_id: null, ads_quote_id: null, ads_quote_version: null });
      assert.deepEqual(await row('صفحتكِ بانتظار الموافقة'), { target: 'ads_pages', ads_campaign_id: null, ads_quote_id: null, ads_quote_version: null });
      assert.deepEqual(await row('تحديث النظام'), { target: null, ads_campaign_id: null, ads_quote_id: null, ads_quote_version: null });
    });

    await t.test('a destination is checked: an unknown target or a campaign of another account is refused', async () => {
      await assert.rejects(raw(`insert into naturecare_private.marketer_notices(member_id, kind, title, body, target)
        values ($1, 'system', 'x', 'y', 'elsewhere')`, [c.members.Mira]), /check/);
      await assert.rejects(raw(`insert into naturecare_private.marketer_notices(member_id, kind, title, body, target, ads_campaign_id)
        values ($1, 'system', 'x', 'y', 'ads_campaign', $2)`, [c.members.Mira, ranaAd]), /حملة/);
    });
    await t.test('«قراءة الجميع» stops at the newest notice she saw; one arriving meanwhile stays unread', async () => {
      const seen = (await notices())[0];
      await raw(`insert into naturecare_private.marketer_notices(member_id, kind, title, body, created_at)
        values ($1, 'order', 'طلب 77', 'تم التسليم', $2::timestamptz + interval '1 minute')`, [c.members.Mira, seen.created_at]);
      await call('Mira', 'select marketer_read_notice($1, $2)', [null, seen.created_at]);
      const after = await call('Mira', 'select marketer_activity()');
      assert.equal(after.unread, 1);
      assert.equal(after.notices.find(n => n.read_at === null).title, 'طلب 77');
      await call('Mira', 'select marketer_read_notice($1)', [null]);
      assert.equal((await call('Mira', 'select marketer_activity()')).unread, 0, 'an older app reads everything, as before');
      assert.equal((await call('Rana', 'select marketer_activity()')).unread > 0, true, 'her reading never touches another inbox');
    });
  } finally {
    await c.db.close();
  }
});
