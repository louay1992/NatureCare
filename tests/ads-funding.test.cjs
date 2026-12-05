const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');
const { seedAccount, userId } = require('./database-fixture.cjs');

const pageInput = { platform: 'facebook', label: 'صفحة المسوّقة', url: 'https://www.facebook.com/nc.ad.test' };
const pageId = id(3101);
const campaignId = id(3102);
const secondId = id(3103);
const evidence = 'تحققت من معاينة الحملة وتقرير المصروف';
const expires = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();
const input = {
  page_id: pageId, title: 'إعلان عبوة الورد', creative_url: 'https://www.facebook.com/nc.ad.test/posts/123456',
  creative_type: 'post', objective: 'messages', destination: 'رسائل الصفحة', region: 'Damascus',
  budget: 100000, duration_days: 4, mode: 'advanced', placements: ['facebook_feed'], product_id: id(1),
};
const terms = () => ({ media_budget: 100000, fee: 1000, tax: 500, currency: 'USD', fx_rate: 10000, expires_at: expires() });
const campaign = (workspace, id = campaignId) => workspace.campaigns.find(c => c.id === id);
const page = (workspace, id = pageId) => workspace.pages.find(p => p.id === id);

test('ad funding protects delegated identity and shares the established financial ledger', async t => {
  const c = await company('ads');
  const { db, call, raw, count, balance, who } = c;
  const key = (() => { let n = 3200; return () => id(n++); })();
  const member = (action, entity, data = {}, request = key(), role = 'Mira') =>
    call(role, 'select ads_member_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const admin = (action, entity, data = {}, request = key(), role = 'admin') =>
    call(role, 'select ads_admin_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const workspace = (role = 'Mira') => call(role, 'select ads_member_workspace()');
  try {
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000301', c.teams.A, 'sup');
    await c.marketer('Rana', id(21), id(121), 'Rana', '0900000302', c.teams.A, 'sup');
    await t.test('the section is off and its tables, the cash settings and operator actions are protected', async () => {
      assert.equal((await workspace()).enabled, false);
      await assert.rejects(member('request_page', null, pageInput), /غير مفعّل/);
      await assert.rejects(call('Mira', 'select * from naturecare_private.ads_campaigns'), /permission denied/);
      await assert.rejects(call('Mira', 'select ads_admin_workspace()'), /غير مسموح/);
      await assert.rejects(admin('update_settings', null, { enabled: true }), /لمالك النظام/);
      await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
      assert.equal((await admin('update_settings', null, { enabled: true })).enabled, true);
      assert.equal((await workspace('manager')).enabled, false);
      await raw('update public.commerce_settings set withdrawals_enabled = true where id');
    });
    await t.test('page links and cross-account operations cannot authorize a page', async () => {
      await assert.rejects(member('request_page', null, { ...pageInput, url: 'https://facebook.com.attacker.test/page' }), /رابطها الصحيح/);
      const created = await member('request_page', null, pageInput, pageId);
      assert.equal(created.selected_id, pageId);
      await member('request_page', null, pageInput, pageId);
      assert.equal(await count('select count(*) n from naturecare_private.ads_pages'), 1);
      await assert.rejects(member('request_page', null, { ...pageInput, label: 'اسم جديد' }, pageId), /معرّف العملية/);
      await assert.rejects(member('page_confirm', pageId, {}, key(), 'Rana'), /غير موجودة/);
      await assert.rejects(member('save_draft', null, input, campaignId, 'Rana'), /المفوّضة/);
      assert.equal(page(await admin('page_awaiting_meta', pageId, { note: 'أُرسل التفويض', approval_url: 'https://business.facebook.com/settings/requests' })).status, 'awaiting_meta');
      assert.equal(page(await member('page_confirm', pageId)).status, 'verification');
      assert.equal(page(await admin('page_verify', pageId, { label: 'Mira Ads', meta_page_id: '182837291', note: evidence })).status, 'verified');
      assert.equal((await workspace('Rana')).pages.length, 0);
    });
    await t.test('drafts, immutable quote versions and acceptance hold cash once in the existing balance', async () => {
      await call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')", [key(), who('Mira').uid, 150000]);
      await assert.rejects(member('save_draft', null, { ...input, placements: ['instagram_feed'] }), /المنصّة/);
      await assert.rejects(member('save_draft', null, { ...input, creative_type: 'image', creative_url: 'ads-creatives/other/a.png' }), /حسابك/);
      const d = await member('save_draft', null, input, campaignId);
      assert.equal(d.selected_id, campaignId);
      assert.equal(campaign(d).status, 'draft');
      assert.equal(campaign(await call('admin', 'select ads_admin_workspace()')), undefined);
      await assert.rejects(member('support', campaignId, { message: 'مسودة خاصة' }), /للمراجعة أولاً/);
      await assert.rejects(admin('support_reply', campaignId, { message: 'هذه المسودة خاصة' }), /غير موجود/);
      assert.equal(await balance('Mira'), 150000);
      await assert.rejects(member('submit', campaignId, {}, key(), 'Rana'), /غير موجودة/);
      assert.equal(campaign(await member('submit', campaignId)).status, 'submitted');
      await admin('request_changes', campaignId, { note: 'عدّلي نص الإعلان' });
      await member('save_draft', campaignId, { ...input, body: 'نص خاص في النسخة غير المرسلة' });
      assert.equal(campaign(await call('admin', 'select ads_admin_workspace()')), undefined);
      await member('submit', campaignId);
      const rev1 = campaign(await admin('quote', campaignId, terms())).quote;
      const rev2 = campaign(await admin('quote', campaignId, terms())).quote;
      assert.equal(rev2.version, 2);
      assert.equal(rev2.total, 101500);
      assert.equal(rev2.requires_provider_spent, true);
      await assert.rejects(raw('update naturecare_private.ads_quotes set fee=0 where id=$1', [rev2.id]), /العروض والتسويات/);
      assert.notEqual(rev1.id, rev2.id);
      await assert.rejects(member('accept_quote', campaignId, { quote_id: rev1.id }), /تغيّر/);
      assert.equal(campaign(await member('accept_quote', campaignId, { quote_id: rev2.id })).status, 'funded');
      await member('accept_quote', campaignId, { quote_id: rev2.id });
      assert.equal((await workspace()).wallet.reserved, 101500);
      assert.equal(await balance('Mira'), 48500);
      assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind='ad_campaign_hold'"), 1);
      await assert.rejects(call('Mira', 'select earnings_request_withdrawal($1,$2)', [key(), 48501]), /الرصيد/);
      await assert.rejects(admin('meta_review', campaignId, { meta_campaign_id: '126754331', meta_identity_id: '191919191', note: evidence }), /الهوية|هوية/);
      assert.equal(campaign(await admin('meta_review', campaignId, { meta_campaign_id: '126754331', meta_identity_id: '182837291', note: evidence })).status, 'meta_review');
    });
    await t.test('only authorized operators can run a campaign; pause and exact settlement are documented', async () => {
      const operatorEmail = 'ads-operator@test';
      await db.exec('reset role');
      await seedAccount(db, operatorEmail);
      await raw("insert into public.admins(email,auth_user_id,perms) values($1,$2,array['ads_operations'])", [operatorEmail, userId(operatorEmail)]);
      assert.equal(campaign(await admin('activate', campaignId, { note: evidence })).status, 'active');
      await assert.rejects(member('archive', campaignId), /الحملات المقفلة فقط/);
      assert.equal(campaign(await member('pause', campaignId)).status, 'pause_requested');
      assert.equal(campaign(await admin('pause_confirm', campaignId, { note: evidence })).status, 'paused');
      await assert.rejects(admin('report', campaignId, { spent: 82000, note: evidence }), /مصروف Meta/);
      const reported = campaign(await admin('report', campaignId, { provider_spent: '8.20',
        impressions: 2100, clicks: 70, note: evidence }));
      assert.deepEqual([reported.report.spent, reported.report.provider_spent, reported.report.provider_currency, reported.report.messages],
        [82000, 8.2, 'USD', null]);
      await admin('stop_confirm', campaignId, { note: evidence });
      await db.exec('reset role; set role authenticated');
      const { claims } = require('./database-fixture.cjs');
      await db.query("select set_config('request.jwt.claims',$1,false)", [claims(operatorEmail)]);
      assert.equal((await c.one('select ads_admin_workspace()')).can_finance, false);
      await assert.rejects(c.one('select ads_admin_action($1,$2,$3::jsonb,$4)', ['settle', campaignId,
        JSON.stringify({ provider_spent: '8.20', fee: 1000, tax: 500, note: evidence }), key()]), /محاسبة/);
      await assert.rejects(admin('settle', campaignId, { provider_spent: '10.15', note: evidence }), /يتجاوز/);
      await assert.rejects(admin('settle', campaignId, { provider_spent: '8.20', spent: 82001, note: evidence }), /الصرف المعتمد/);
      const request = key(), body = { provider_spent: '8.20', fee: 1000, tax: 500, note: evidence, evidence_url: 'https://business.facebook.com/adsmanager' };
      const settled = campaign(await admin('settle', campaignId, body, request));
      assert.equal(campaign(await admin('settle', campaignId, body, request)).status, 'settled');
      assert.deepEqual([settled.receipt.reserved, settled.receipt.total, settled.receipt.released], [101500, 83500, 18000]);
      assert.deepEqual([settled.receipt.provider_spent, settled.receipt.provider_currency], [8.2, 'USD']);
      assert.equal(await balance('Mira'), 66500);
      assert.equal((await workspace()).wallet.reserved, 0);
      assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind='ad_campaign_capture' and amount=-83500"), 1);
    });
    await t.test('historical campaigns archive and restore without changing the order, receipt or wallet', async () => {
      await assert.rejects(member('archive', campaignId, {}, key(), 'Rana'), /غير موجودة/);
      const old = campaign(await workspace());
      assert.equal(old.archived_at, null);
      const archived = campaign(await member('archive', campaignId));
      assert.ok(archived.archived_at);
      assert.equal(archived.status, 'settled');
      assert.deepEqual(archived.receipt, old.receipt);
      const second = campaign(await member('archive', campaignId));
      assert.equal(second.archived_at, archived.archived_at);
      assert.equal(second.events.filter(e => e.kind === 'archived').length, 1);
      const restored = campaign(await member('restore_archive', campaignId));
      assert.equal(restored.archived_at, null);
      assert.equal(restored.events[0].kind, 'archive_restored');
      assert.equal(await balance('Mira'), 66500);
    });
    await t.test('a section shutdown allows cancellation and yet blocks new funding', async () => {
      const extra = { ...input, budget: 20000, mode: 'quick', placements: [] };
      await member('save_draft', null, extra, secondId);
      await member('submit', secondId);
      const q = campaign(await admin('quote', secondId, { ...terms(), media_budget: 20000 }), secondId).quote;
      await member('accept_quote', secondId, { quote_id: q.id });
      assert.equal(await balance('Mira'), 45000);
      await admin('update_settings', null, { enabled: false });
      await assert.rejects(member('duplicate', secondId), /غير مفعّل/);
      await member('disconnect_page', pageId);
      const doc = await workspace();
      assert.equal(page(doc).status, 'revoked');
      assert.equal(campaign(doc, secondId).status, 'cancelled');
      assert.equal(campaign(doc, secondId).receipt.released, 21500);
      assert.equal(await balance('Mira'), 66500);
      assert.equal(doc.wallet.reserved, 0);
      assert.equal(await count('select count(*) n from naturecare_private.ads_receipts'), 2);
    });
    await t.test('a proven Meta overrun requires an owner decision, preserves the real spend, and cannot overdraw the member', async () => {
      const ownedPage = id(3110), ad = id(3111), closedMedia = '12.30';
      await admin('update_settings', null, { enabled: true });
      await member('request_page', null, { ...pageInput, label: 'صفحة رنا', url: 'https://www.facebook.com/nc.rana.ads' }, ownedPage, 'Rana');
      await admin('page_awaiting_meta', ownedPage, { note: 'إرسال التفويض' });
      await admin('page_verify', ownedPage, { meta_page_id: '182837299', label: 'Rana Ads', note: evidence });
      await call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد لاختبار مطابقة الإعلان')", [key(), who('Rana').uid, 150000]);
      await member('save_draft', null, { ...input, page_id: ownedPage, title: 'حملة تسوية الفرق' }, ad, 'Rana');
      await member('submit', ad, {}, key(), 'Rana');
      const q = campaign(await admin('quote', ad, terms()), ad).quote;
      await member('accept_quote', ad, { quote_id: q.id }, key(), 'Rana');
      await member('support', ad, { message: 'استفسار خاص بالدعم' }, key(), 'Rana');
      await admin('meta_review', ad, { meta_campaign_id: '126754339', meta_identity_id: '182837299', note: evidence });
      await admin('stop_confirm', ad, { note: evidence });
      await admin('report', ad, { provider_spent: closedMedia, note: evidence });
      const financeEmail = 'ads-finance@test';
      await db.exec('reset role');
      await seedAccount(db, financeEmail);
      await raw("insert into public.admins(email,auth_user_id,perms) values($1,$2,array['ads_finance'])", [financeEmail, userId(financeEmail)]);
      await db.exec('reset role; set role authenticated');
      const { claims } = require('./database-fixture.cjs');
      await db.query("select set_config('request.jwt.claims',$1,false)", [claims(financeEmail)]);
      const financeWorkspace = await c.one('select ads_admin_workspace()');
      const financeCampaign = campaign(financeWorkspace, ad);
      assert.equal(financeWorkspace.can_reconcile_overrun, false);
      assert.equal(financeCampaign.creative_url, undefined);
      assert.equal(financeCampaign.destination, undefined);
      assert.equal(financeCampaign.events, undefined);
      assert.equal(financeCampaign.report.spent, 123000);
      const payload = { provider_spent: closedMedia, fee: 1000, tax: 500, note: 'تقرير Meta وموافقة المالك على تحمل الفرق',
        evidence_url: 'https://business.facebook.com/adsmanager', cover_company_variance: true };
      await assert.rejects(c.one('select ads_admin_action($1,$2,$3::jsonb,$4)',
        ['settle_overrun', ad, JSON.stringify(payload), key()]), /مالك النظام/);
      await assert.rejects(admin('settle', ad, { provider_spent: '10.00', note: evidence }), /آخر تقرير يتجاوز/);
      await assert.rejects(admin('settle_overrun', ad, { ...payload, cover_company_variance: false }), /تحمّل الشركة/);
      await assert.rejects(admin('settle_overrun', ad, { ...payload, evidence_url: null }), /رابط الإثبات/);
      await assert.rejects(admin('settle_overrun', ad, { ...payload, provider_spent: '10.00' }), /لا يتجاوز السقف/);
      const req = key();
      const settled = campaign(await admin('settle_overrun', ad, payload, req), ad);
      assert.equal(campaign(await admin('settle_overrun', ad, payload, req), ad).receipt.company_covered_amount, 23000);
      assert.deepEqual([settled.receipt.spent, settled.receipt.actual_media_spent, settled.receipt.provider_spent,
        settled.receipt.company_covered_amount, settled.receipt.total, settled.receipt.released],
        [100000, 123000, 12.3, 23000, 101500, 0]);
      assert.equal(await balance('Rana'), 48500);
      assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind='ad_campaign_capture' and ref_id=$1", [ad]), 1);
    });
  } finally {
    await db.close();
  }
});
