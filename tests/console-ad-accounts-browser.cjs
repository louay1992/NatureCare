// npm run build && node tests/console-ad-accounts-browser.cjs [screenshots directory]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://ads-account-console.test';
const dist = path.resolve(__dirname, '..', 'dist');
const accountA = { account_id: '111111111', name: 'NatureCare Ads', currency: 'EUR', timezone_name: 'Europe/Berlin' };
const accountB = { account_id: '222222222', name: 'NatureCare Ads 2', currency: 'USD', timezone_name: 'Asia/Damascus' };
const campaignId = 'e88dad0e-f026-474f-a7da-effd4b9745d0';
const newCampaignId = 'ff2593ba-93a4-4595-b4d0-285c60a0afba';
const badId = '333333333';
const denial = 'حساب التشغيل يحتاج صلاحية الإعلان لدى Meta.';
const launchDenial = 'الحملة لا تتطابق مع حساب العرض الأصلي.';
const timestamp = '2026-12-04T11:00:00Z';

function fixture() {
  const accounts = [{ ...accountA, status: 'verified', verified_at: timestamp }];
  const history = [];
  const operations = [];
  const page = { id: 'page', label: 'صفحة الاختبار', status: 'verified', platform: 'facebook' };
  const funded = { id: campaignId, page_id: page.id, title: 'حملة الحساب الأصلي', status: 'funded', updated_at: timestamp,
    quote: { version: 1, wallet_currency: 'ل.س', currency: 'EUR', fx_rate: 1, total: 500, meta_ad_account_id: accountA.account_id } };
  const pending = { id: newCampaignId, page_id: page.id, title: 'حملة جديدة', status: 'submitted', budget: 200, updated_at: timestamp };
  let primary = accountA.account_id;
  let allowBad = false;
  let allowLaunch = false;
  const accountData = () => ({ accounts, primary_account_id: primary, history });
  let run=null;
  const workspace = () => ({
    enabled: true, can_operate: true, can_settings: true, can_finance:true,
    campaigns: [funded, pending, {...funded,id:'automatic',title:'حملة الرسائل',automation:run,objective:'messages',
      objective_details:{message_destination:'messenger'},region:'دمشق',duration_days:3,creative_type:'image',
      quote:{...funded.quote,id:'accepted',auto:true,currency:'USD',media_budget:150,total:150,meta_ad_account_id:accountB.account_id}}], pages: [page],
    settings: { currency: 'ل.س', min_budget: 1, max_budget: 10000, meta_ad_account: accounts.find(row => row.account_id === primary) },
  });
  return {
    operations,
    grantPermission() { allowBad = true; },
    allowMatchingCampaign() { allowLaunch = true; },
    switchFromAnotherSession(id) { primary = id; },
    async rpc(name, payload = {}) {
      if (name === 'campaign_approve') {
        assert.equal(payload.p_campaign,'automatic');
        assert.equal(payload.p_quote,'accepted');
        assert.equal(payload.p_stop,Boolean(run));
        run={phase:'queued',stop:payload.p_stop};
        return workspace();
      }
      if (name === 'ads_admin_workspace') return workspace();
      if (name === 'ads_admin_accounts') return accountData();
      if (name === 'ads_admin_account_action') {
        const { p_action: action, p_account_id: id, p_expected_primary_id: expected } = payload;
        if (action === 'add') {
          if (!accounts.some(row => row.account_id === id)) accounts.push({ account_id: id, status: 'pending' });
        } else {
          assert.equal(action, 'set_primary');
          assert.equal(expected, primary);
          assert.equal(accounts.find(row => row.account_id === id).status, 'verified');
          history.unshift({ previous_account_id: primary, account_id: id, actor_name: 'مسؤولة المعاينة', created_at: timestamp });
          primary = id;
        }
        operations.push({ action, id });
        return accountData();
      }
      assert.equal(name, 'ads_admin_action');
      operations.push({ action: payload.p_action, id: payload.p_id });
      if (payload.p_action === 'quote') {
        assert.equal(payload.p_id, pending.id);
        if (payload.p_payload.expected_meta_ad_account_id !== primary) {
          throw new Error('تغيّر الحساب الإعلاني الرئيسي. أعيدي فتح عرض السعر');
        }
        assert.equal(payload.p_payload.expected_meta_ad_account_id, accountB.account_id);
        assert.equal(payload.p_payload.currency, 'USD');
        pending.quote = { version: 1, meta_ad_account_id: primary, currency: 'USD', total: 200, fx_rate: payload.p_payload.fx_rate };
        pending.status = 'quoted';
      } else {
        assert.equal(payload.p_id, funded.id);
        funded.meta_campaign_id = payload.p_payload.meta_campaign_id || funded.meta_campaign_id;
        funded.status = payload.p_action === 'meta_review' ? 'meta_review' : 'active';
      }
      return workspace();
    },
    async edge(payload) {
      const { action, account_id: id } = payload;
      operations.push({ action, id: id || payload.meta_campaign_id });
      if (action === 'list_accounts') return { accounts: [accountA, accountB] };
      if (action === 'verify_launch') {
        assert.equal(payload.campaign_id, funded.id);
        assert.equal(payload.meta_campaign_id, '991111111');
        assert.equal(funded.quote.meta_ad_account_id, accountA.account_id);
        assert.equal(primary, accountB.account_id);
        return allowLaunch ? { verified: true } : { verified: false, message: launchDenial };
      }
      assert.equal(action, 'verify_account');
      const row = accounts.find(account => account.account_id === id);
      assert.ok(row, 'a saved account is required for verification');
      if (id === badId && !allowBad) {
        Object.assign(row, { status: 'failed', error: denial });
        return { verified: false, message: denial };
      }
      Object.assign(row, id === badId ? { name: 'حساب تجريبي', currency: 'USD', timezone_name: 'Asia/Damascus' } :
        id === accountA.account_id ? accountA : accountB, { status: 'verified', verified_at: timestamp, error: null });
      return { verified: true };
    },
  };
}

async function run(browser, viewport, reducedMotion, output) {
  const page = await browser.newPage({ viewport, reducedMotion });
  const market = fixture();
  const errors = [];
  try {
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('adsRpc', market.rpc);
    await page.exposeFunction('adsEdge', market.edge);
    await page.route(origin + '/**', route => {
      const resource = new URL(route.request().url()).pathname;
      if (resource === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/console.css"><div id="host"></div></html>' });
      const file = path.resolve(dist, '.' + resource);
      return file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.abort();
    });
    await page.goto(origin + '/');
    await page.evaluate(async reduced => {
      if (reduced) Object.assign(document.documentElement.dataset, { motion: 'reduced', type: 'large', accent: 'slate' });
      const { createAdFunding } = await import('/console-ad-funding.js');
      const backend = { rpc: window.adsRpc, client: { functions: { invoke: async (name, { body }) => {
        if (name !== 'ads-meta-connect') throw new Error('Unexpected Edge Function');
        return { data: await window.adsEdge(body) };
      } } } };
      createAdFunding({ backend }).mount(document.querySelector('#host'));
    }, reducedMotion === 'reduce');
    await page.locator('.ads-flower').first().evaluate(flower => flower.decode());
    const action = (name, id) => page.locator(`[data-ads-action="${name}"]${id ? `[data-ads-id="${id}"]` : ''}`);
    const row = id => page.locator(`[data-ads-account-id="${id}"]`);
    const dialog = page.locator('.ads-dialog[open]');
    const save = dialog.locator('button[type="submit"]');
    const visibleSave = async () => {
      await save.scrollIntoViewIfNeeded();
      const bounds = await save.boundingBox();
      assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.height >= 44 &&
        bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1);
    };
    const complete = async () => { await visibleSave(); await save.click(); await dialog.waitFor({ state: 'hidden' }); };
    const primaryAt = id => row(id).getByText('الحساب الرئيسي', { exact: true }).waitFor();
    await page.locator('[data-ads-tab=settings]').click();
    await primaryAt(accountA.account_id);
    await action('add-account').click();
    await dialog.locator('select').selectOption(accountB.account_id);
    assert.equal(await dialog.locator('input[name="account_id"]').inputValue(), accountB.account_id);
    await complete();
    await row(accountB.account_id).getByText('تم التحقق', { exact: true }).waitFor();
    await primaryAt(accountA.account_id);
    if (output) await page.screenshot({ path: path.join(output, `accounts-${viewport.width}.png`), fullPage: true });

    await action('add-account').click();
    await dialog.locator('input[name="account_id"]').fill('act_٢٢٢٢٢٢٢٢٢');
    await complete();
    assert.equal(await row(accountB.account_id).count(), 1, 're-adding an account keeps a single row');
    await action('add-account').click();
    await dialog.locator('input[name="account_id"]').fill(badId);
    await complete();
    await row(badId).getByText(denial, { exact: true }).waitFor();
    await primaryAt(accountA.account_id);
    market.grantPermission();
    await action('verify-account', badId).click();
    await row(badId).getByText('تم التحقق', { exact: true }).waitFor();

    await action('primary-account', accountB.account_id).click();
    assert.match(await dialog.innerText(), /الحساب الحالي.*NatureCare Ads/s);
    assert.match(await dialog.innerText(), /الحساب الجديد.*NatureCare Ads 2/s);
    if (output) await page.screenshot({ path: path.join(output, `switch-${viewport.width}.png`) });
    await complete();
    await primaryAt(accountB.account_id);
    await page.getByText('سجل تبديل الحساب', { exact: true }).click();
    await page.getByText('مسؤولة المعاينة', { exact: false }).waitFor();

    await page.locator('[data-ads-tab=campaigns]').click();
    await action('campaign', newCampaignId).click();
    await action('quote', newCampaignId).click();
    const quoteCurrency = dialog.locator('input[name="currency"]');
    const fillQuote = async () => {
      await dialog.locator('input[name="fx_rate"]').fill('1.5');
      await dialog.locator('textarea').fill('عرض للحساب الجديد');
    };
    assert.equal(await quoteCurrency.inputValue(), 'USD');
    assert.equal(await quoteCurrency.isEditable(), false);
    await fillQuote();
    market.switchFromAnotherSession(accountA.account_id);
    await save.click();
    await dialog.getByText(/تغيّر الحساب الإعلاني الرئيسي/).waitFor();
    assert.equal(await dialog.locator('textarea').inputValue(), 'عرض للحساب الجديد');
    await action('command-back').click();
    await action('quote', newCampaignId).click();
    assert.equal(await quoteCurrency.inputValue(), 'EUR');
    await action('close').click();
    await page.locator('[data-ads-tab=settings]').click();
    await primaryAt(accountA.account_id);
    await action('primary-account', accountB.account_id).click();
    await complete();
    await page.locator('[data-ads-tab=campaigns]').click();
    await action('campaign', newCampaignId).click();
    await action('quote', newCampaignId).click();
    await fillQuote();
    await save.click();
    await dialog.getByText('أُرسل عرض السعر لصاحبة الحملة.', { exact: true }).waitFor();
    await action('close').click();

    await action('campaign', 'automatic').click();
    await action('automate', 'automatic').click();
    await visibleSave();
    await save.click();
    assert.equal(await dialog.locator('input[name=consent]').isChecked(),false);
    await dialog.locator('input[name=consent]').check();
    await save.click();
    await action('automation_stop','automatic').click();
    await save.click();
    await dialog.getByText(/سُجّل طلب الإيقاف/).waitFor();
    assert.equal(await action('automate','automatic').count(),0);
    await action('close').click();
    await action('campaign', campaignId).click();
    await dialog.getByText(accountA.account_id, { exact: true }).waitFor();
    await action('meta_review', campaignId).click();
    await dialog.locator('input[name="meta_campaign_id"]').fill('991111111');
    await dialog.locator('input[name="meta_identity_id"]').fill('991111112');
    await dialog.locator('textarea').fill('مطابقة الحساب والصفحة');
    await save.click();
    await dialog.getByText(launchDenial, { exact: true }).waitFor();
    assert.equal(market.operations.filter(entry => entry.action === 'meta_review').length, 0);
    market.allowMatchingCampaign();
    await save.click();
    await dialog.getByText('رُبطت الحملة بمعرّف Meta.', { exact: true }).waitFor();
    await action('activate', campaignId).click();
    await dialog.locator('textarea').fill('تأكد بدء العرض على الحساب الأصلي');
    await save.click();
    await dialog.getByText('ثُبّت بدء عرض الإعلان.', { exact: true }).waitFor();
    assert.deepEqual(market.operations.slice(-5).map(entry => entry.action),
      ['verify_launch', 'verify_launch', 'meta_review', 'verify_launch', 'activate']);
    await action('close').click();
    await page.locator('[data-ads-tab=settings]').click();
    await action('primary-account', accountA.account_id).click();
    await complete();
    await primaryAt(accountA.account_id);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

(async () => {
  const output = process.argv[2] ? path.resolve(process.argv[2]) : null;
  if (output) fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_BINARY || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const [viewport, motion] of [[{ width: 1200, height: 900 }, 'no-preference'], [{ width: 375, height: 740 }, 'reduce'],
      [{ width: 740, height: 375 }, 'reduce']]) await run(browser, viewport, motion, output);
    console.log('Ad account settings verified on desktop, narrow mobile and landscape with reduced motion');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
