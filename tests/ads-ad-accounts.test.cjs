const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company, id } = require('./goals-fixture.cjs');
const { claims, seedAccount, userId } = require('./database-fixture.cjs');

const usdAccount = '544440001';
const euroAccount = '544440002';
const pageId = id(3650);
const identity = '182837291';
const usdMetaCampaignId = '126754331';
const anotherMetaCampaignId = '126754332';
const evidence = 'أكّدت التطابق في لوحة Meta';

test('ad account administration preserves the account and financial terms of each issued quote', async t => {
  const c = await company('adaccts');
  const { db, call, raw, who, one, balance } = c;
  const operationsEmail = 'ads-accounts-operations@test';
  const financeEmail = 'ads-accounts-finance@test';
  let nextRequest = 3700;
  const key = () => id(nextRequest++);
  const accountAction = (action, accountId, expectedPrimary = null, user = 'admin') =>
    call(user, 'select ads_admin_account_action($1,$2,$3)', [action, accountId, expectedPrimary]);
  const accountWorkspace = (user = 'admin') => call(user, 'select ads_admin_accounts()');
  const asRole = async (role, sql, params, email) => {
    await db.exec('reset role');
    if (role === 'authenticated') {
      await db.exec('set role authenticated');
    } else if (role === 'service_role') {
      await db.exec('set role service_role');
    } else {
      await db.exec('set role anon');
    }
    await db.query("select set_config('request.jwt.claims',$1,false)", [email ? claims(email) : '{}']);
    return one(sql, params);
  };
  const providerVerification = (account, name, currency, timezone, error = null) =>
    asRole('service_role', 'select ads_store_account_verification($1,$2,$3,$4,$5)',
      [account, name, currency, timezone, error]);
  const providerLaunchProof = (quoteId, metaCampaignId) =>
    asRole('service_role', 'select ads_store_launch_verification($1,$2)', [quoteId, metaCampaignId]);
  const getLaunchTarget = (campaignId, email = operationsEmail) =>
    asRole('authenticated', 'select ads_account_campaign_target($1)', [campaignId], email);
  const admin = (action, entity, payload = {}) =>
    call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)',
      [action, entity, JSON.stringify(payload), key()]);
  const member = (action, entity, payload = {}, request = key()) =>
    call('Mira', 'select ads_member_action($1,$2,$3::jsonb,$4)',
      [action, entity, JSON.stringify(payload), request]);
  const selectedCampaign = (workspace, campaignId) =>
    workspace.campaigns.find(campaign => campaign.id === campaignId);
  const adsWorkspace = () => call('admin', 'select ads_admin_workspace()');
  const getUsdAccount = async () =>
    (await accountWorkspace()).accounts.find(account => account.account_id === usdAccount);
  const quote = async (campaignId, currency, exchangeRate, accountExpectation = {}) => {
    const workspace = await admin('quote', campaignId, {
      media_budget: 100000,
      fee: 1000,
      tax: 500,
      currency,
      fx_rate: exchangeRate,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      ...accountExpectation,
    });
    return selectedCampaign(workspace, campaignId).quote;
  };
  const submit = async campaignId => {
    await member('save_draft', null, {
      page_id: pageId,
      title: 'إعلان عبوة الورد',
      creative_url: 'https://www.facebook.com/nc.ad-accounts.test/posts/123456',
      creative_type: 'post',
      objective: 'messages',
      destination: 'رسائل الصفحة',
      region: 'Damascus',
      budget: 100000,
      duration_days: 4,
      mode: 'advanced',
      placements: ['facebook_feed'],
      product_id: id(1),
    }, campaignId);
    await member('submit', campaignId);
  };
  const marketCampaign = (campaignId, metaCampaignId = usdMetaCampaignId) =>
    admin('meta_review', campaignId, {
      meta_campaign_id: metaCampaignId,
      meta_identity_id: identity,
      note: evidence,
    });

  try {
    await db.exec('reset role');
    await seedAccount(db, operationsEmail);
    await seedAccount(db, financeEmail);
    await raw("insert into public.admins(email,auth_user_id,perms) values($1,$2,array['ads_operations']),($3,$4,array['ads_finance'])",
      [operationsEmail, userId(operationsEmail), financeEmail, userId(financeEmail)]);
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000301', c.teams.A, 'sup');

    await t.test('only the subscription owner can manage accounts and only the service can record provider evidence', async () => {
      await assert.rejects(accountWorkspace('admin'), /لمالك النظام/);
      await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
      const empty = await accountWorkspace();
      assert.deepEqual(empty.accounts, []);
      assert.equal(empty.primary_account_id, null);
      assert.deepEqual(empty.history, []);
      await assert.rejects(accountWorkspace('Mira'), /لمالك النظام/);
      await assert.rejects(accountAction('add', usdAccount, null, 'Mira'), /لمالك النظام/);
      await assert.rejects(asRole('anon', 'select ads_admin_accounts()'), /permission denied/);
      await assert.rejects(asRole('authenticated', 'select ads_admin_accounts()', undefined, operationsEmail));
      await assert.rejects(asRole('authenticated', "select ads_admin_account_action('set_primary',$1,null)", [usdAccount], operationsEmail));
      await assert.rejects(asRole('authenticated', 'select ads_admin_accounts()', undefined, financeEmail));
      await assert.rejects(call('admin', 'select ads_primary_account()'), /permission denied/);
      await assert.rejects(call('admin', 'select ads_store_account_verification($1,$2,$3,$4,null)',
        [usdAccount, 'Primary Ads', 'USD', 'America/New_York']), /permission denied/);
      await assert.rejects(call('admin', 'select ads_store_launch_verification($1,$2)',
        [id(3651), usdMetaCampaignId]), /permission denied/);
      await assert.rejects(call('admin', 'select * from naturecare_private.ads_ad_accounts'), /permission denied/);
      await assert.rejects(getLaunchTarget(id(3651), financeEmail));
      assert.equal(await asRole('service_role', 'select ads_primary_account()'), null);
    });

    const legacyCampaign = id(3651);
    const usdCampaign = id(3652);
    const euroCampaign = id(3653);
    let legacyQuote;
    let usdQuote;

    await t.test('legacy quotes keep the existing manual flow with no fabricated account binding', async () => {
      await admin('update_settings', null, { enabled: true });
      await member('request_page', null, {
        platform: 'facebook',
        label: 'صفحة المسوّقة',
        url: 'https://www.facebook.com/nc.ad-accounts.test',
      }, pageId);
      await admin('page_awaiting_meta', pageId, { note: 'أُرسل التفويض' });
      await admin('page_verify', pageId, { meta_page_id: identity, label: 'Mira Ads', note: evidence });
      await call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')",
        [key(), who('Mira').uid, 300000]);
      await submit(legacyCampaign);
      legacyQuote = await quote(legacyCampaign, 'USD', 10000);
      assert.equal(legacyQuote.meta_ad_account_id ?? null, null);
    });

    await t.test('duplicates remain idempotent, failed accounts never become primary, and stale selections fail', async () => {
      await assert.rejects(accountAction('add', 'not-an-account'), /معرّف حساب إعلاني/);
      await accountAction('add', `act_${usdAccount}`);
      await accountAction('add', usdAccount);
      assert.equal((await accountWorkspace()).accounts.length, 1);
      await assert.rejects(accountAction('set_primary', usdAccount), /تحققي من صلاحية الحساب/);
      await providerVerification(usdAccount, null, null, null, 'صلاحية الإعلان مفقودة');
      const failed = await getUsdAccount();
      assert.equal(failed.status, 'failed');
      assert.equal(failed.error, 'صلاحية الإعلان مفقودة');
      await assert.rejects(accountAction('set_primary', usdAccount), /تحققي من صلاحية الحساب/);
      await providerVerification(usdAccount, 'NatureCare Ads', 'USD', 'America/New_York');
      await accountAction('add', usdAccount);
      const verified = await getUsdAccount();
      assert.deepEqual(
        [verified.name, verified.currency, verified.timezone_name, verified.status],
        ['NatureCare Ads', 'USD', 'America/New_York', 'verified'],
      );
      assert.ok(verified.verified_at);
      await raw("update naturecare_private.ads_ad_accounts set verified_at=now()-interval '20 minutes' where account_id=$1",
        [usdAccount]);
      await assert.rejects(accountAction('set_primary', usdAccount), /تحققي من صلاحية الحساب/);
      await providerVerification(usdAccount, 'NatureCare Ads', 'USD', 'America/New_York');
      const initial = await accountAction('set_primary', usdAccount);
      assert.equal(initial.primary_account_id, usdAccount);
      assert.ok(initial.history.length > 0);
      assert.equal(await asRole('service_role', 'select ads_primary_account()'), usdAccount);

      await accountAction('add', euroAccount);
      await assert.rejects(accountAction('set_primary', euroAccount, usdAccount), /تحققي من صلاحية الحساب/);
      await providerVerification(euroAccount, 'NatureCare Europe', 'EUR', 'Europe/Paris');
      await assert.rejects(accountAction('set_primary', euroAccount), /تغيّر الحساب الرئيسي/);
      assert.equal((await accountWorkspace()).primary_account_id, usdAccount);
    });

    await t.test('quotes snapshot the selected account, currency and FX at issue time', async () => {
      await submit(usdCampaign);
      await assert.rejects(quote(usdCampaign, 'EUR', 18000), /عملة العرض/);
      usdQuote = await quote(usdCampaign, 'USD', 10000);
      assert.deepEqual([usdQuote.meta_ad_account_id, usdQuote.currency, usdQuote.fx_rate], [usdAccount, 'USD', 10000]);
      await assert.rejects(raw('update naturecare_private.ads_quotes set meta_ad_account_id=$1 where id=$2',
        [euroAccount, usdQuote.id]), /العروض والتسويات/);
      const switched = await accountAction('set_primary', euroAccount, usdAccount);
      assert.equal(switched.primary_account_id, euroAccount);
      assert.equal(switched.accounts.length, 2);
      assert.ok(switched.history.some(entry => entry.account_id === euroAccount &&
        entry.previous_account_id === usdAccount && entry.actor_id === who('admin').uid));
      await submit(euroCampaign);
      await assert.rejects(quote(euroCampaign, 'USD', 10000), /عملة العرض/);
      await assert.rejects(quote(euroCampaign, 'EUR', 18000, { expected_meta_ad_account_id: usdAccount }), /تغيّر الحساب الإعلاني الرئيسي/);
      await assert.rejects(quote(euroCampaign, 'EUR', 18000, { expected_meta_ad_account_id: null }), /تغيّر الحساب الإعلاني الرئيسي/);
      const euroQuote = await quote(euroCampaign, 'EUR', 18000, { expected_meta_ad_account_id: euroAccount });
      assert.deepEqual([euroQuote.meta_ad_account_id, euroQuote.currency, euroQuote.fx_rate], [euroAccount, 'EUR', 18000]);
      const work = await adsWorkspace();
      assert.equal(selectedCampaign(work, usdCampaign).quote.meta_ad_account_id, usdAccount);
      assert.equal(selectedCampaign(work, legacyCampaign).quote.meta_ad_account_id ?? null, null);
      assert.equal(await balance('Mira'), 300000);
    });

    await t.test('legacy accepted quotes stay manual, and a managed launch needs fresh proof for its own Meta campaign', async () => {
      await member('accept_quote', legacyCampaign, { quote_id: legacyQuote.id });
      const legacyTarget = await getLaunchTarget(legacyCampaign);
      assert.equal(legacyTarget.account_id, null);
      assert.equal(selectedCampaign(await marketCampaign(legacyCampaign, '126754333'), legacyCampaign).status, 'meta_review');
      await member('accept_quote', usdCampaign, { quote_id: usdQuote.id });
      const target = await getLaunchTarget(usdCampaign);
      assert.deepEqual([target.quote_id, target.account_id, target.platform, target.identity_id],
        [usdQuote.id, usdAccount, 'facebook', identity]);
      await assert.rejects(marketCampaign(usdCampaign), /الحملة وهوية الصفحة/);
      await providerLaunchProof(usdQuote.id, anotherMetaCampaignId);
      await assert.rejects(marketCampaign(usdCampaign), /الحملة وهوية الصفحة/);
      await providerLaunchProof(usdQuote.id, usdMetaCampaignId);
      assert.equal(selectedCampaign(await marketCampaign(usdCampaign), usdCampaign).status, 'meta_review');
      assert.equal((await getLaunchTarget(usdCampaign)).meta_campaign_id, usdMetaCampaignId);
      await assert.rejects(admin('activate', usdCampaign, { note: evidence }), /الحملة وهوية الصفحة/);
      await providerLaunchProof(usdQuote.id, usdMetaCampaignId);
      await raw("update naturecare_private.ads_launch_verifications set verified_at=now()-interval '6 minutes' where quote_id=$1",
        [usdQuote.id]);
      await assert.rejects(admin('activate', usdCampaign, { note: evidence }), /الحملة وهوية الصفحة/);
      await providerLaunchProof(usdQuote.id, usdMetaCampaignId);
      assert.equal(selectedCampaign(await admin('activate', usdCampaign, { note: evidence }), usdCampaign).status, 'active');
    });

    await t.test('historical accounting stays in the original account and reselecting it takes effect for future quotes', async () => {
      await admin('stop_confirm', usdCampaign, { note: evidence });
      await admin('report', usdCampaign, { provider_spent: '8.20', note: evidence });
      const completed = selectedCampaign(await admin('settle', usdCampaign, {
        provider_spent: '8.20',
        fee: 1000,
        tax: 500,
        note: evidence,
      }), usdCampaign);
      assert.deepEqual(
        [completed.quote.meta_ad_account_id, completed.receipt.provider_currency, completed.receipt.total, completed.receipt.released],
        [usdAccount, 'USD', 83500, 18000],
      );
      const nextCampaign = id(3654);
      await providerVerification(euroAccount, null, null, null, 'انتهت صلاحية حساب التشغيل');
      assert.equal(await asRole('service_role', 'select ads_primary_account()'), euroAccount);
      await submit(nextCampaign);
      await assert.rejects(quote(nextCampaign, 'EUR', 18000), /بحاجة إلى إعادة التحقق/);
      await providerVerification(usdAccount, 'NatureCare Ads', 'USD', 'America/New_York');
      const restored = await accountAction('set_primary', usdAccount, euroAccount);
      assert.equal(restored.primary_account_id, usdAccount);
      assert.ok(restored.history.length >= 3);
      const renewed = await quote(nextCampaign, 'USD', 10000);
      assert.equal(renewed.meta_ad_account_id, usdAccount);
    });
  } finally {
    await db.close();
  }
});
