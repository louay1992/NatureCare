// npm run build && node tests/console-ad-partners-browser.cjs [screenshots directory]
// The ads funding agencies in the console on the real migration chain, one journey step at a time.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { agencyBooks } = require('./ads-partner-fixture.cjs');

const origin = 'https://ads-partners-console.test';
const dist = path.resolve(__dirname, '..', 'dist');
const longAgency = 'وكالة الضياء للتسويق الرقمي والإعلانات المتكاملة في دمشق وريفها';
const shell = '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><link rel="stylesheet" href="/console.css"><body><div id="host"></div></body></html>';

async function serve(page) {
  await page.route(origin + '/**', route => {
    const resource = new URL(route.request().url()).pathname;
    if (resource === '/') return route.fulfill({ contentType: 'text/html', body: shell });
    const file = path.resolve(dist, '.' + resource);
    return file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.abort();
  });
}

// One page per person: the console screen mounted with a backend that calls the real database as that person.
async function open(browser, books, user, screen, { viewport, reducedMotion = 'no-preference', large = false }) {
  const page = await browser.newPage({ viewport, reducedMotion, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('partnerRpc', async (name, args) => {
    try { return { value: await books.rpc(user, name, args) }; } catch (error) { return { error: error.message }; }
  });
  await page.exposeFunction('partnerEdge', async body => {
    try { return { value: await books.edge(user, body) }; } catch (error) { return { error: error.message }; }
  });
  await serve(page);
  await page.goto(origin + '/');
  await page.evaluate(async ({ screen, large }) => {
    if (large) Object.assign(document.documentElement.dataset, { motion: 'reduced', type: 'large' });
    const unwrap = reply => { if (reply.error) throw new Error(reply.error); return reply.value; };
    const backend = {
      rpc: async (name, args) => unwrap(await window.partnerRpc(name, args || {})),
      client: { functions: { invoke: async (name, { body }) => {
        if (name !== 'ads-meta-connect') throw new Error('Unexpected Edge Function');
        const reply = await window.partnerEdge(body);
        return reply.error ? { data: null, error: { message: reply.error, context: { json: async () => ({ error: reply.error }) } } } : { data: reply.value, error: null };
      } } },
    };
    window.tryRpc = async (name, args) => { try { await backend.rpc(name, args); return 'allowed'; } catch (error) { return error.message; } };
    const host = document.querySelector('#host');
    if (screen === 'space') {
      const { createPartnerSpace } = await import('/console-ad-partner-space.js');
      const space = createPartnerSpace({ backend, onLogout() {} });
      host.append(space.root);
      await space.reload();
    } else {
      const { createAdFunding } = await import('/console-ad-funding.js');
      createAdFunding({ backend }).mount(host);
    }
  }, { screen, large });
  return { page, errors };
}

const fitsWidth = page => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1);
async function inView(locator, viewport) {
  const box = await locator.boundingBox();
  assert.ok(box && box.y >= -1 && box.y + box.height <= viewport.height + 1 && box.x >= -1 && box.x + box.width <= viewport.width + 1,
    `expected in view: ${JSON.stringify(box)} within ${JSON.stringify(viewport)}`);
}
async function shot(page, output, name, fullPage = false) {
  if (output) await page.screenshot({ path: path.join(output, `${name}.png`), fullPage, animations: 'disabled' });
}

async function journey(browser, books, output) {
  const viewport = { width: 390, height: 844 };
  const owner = await open(browser, books, books.owner, 'funding', { viewport });
  const o = owner.page, sheet = o.locator('.ap-sheet[open]');
  await o.locator('[data-ads-tab=settings]').click();
  const panel = o.locator('.ap-owner');
  await panel.getByRole('heading', { name: 'حسابات الوسطاء' }).waitFor();
  await panel.getByText('لا توجد حسابات بانتظار قرارك.').waitFor();

  // The owner creates each agency's invite and copies the link; the address is bound to that agency only.
  const invite = async (name, email) => {
    await panel.locator('.panel-head [data-ap-act="invite"]').click();
    await sheet.locator('input[name="partner_name"]').fill(name);
    await sheet.locator('input[name="email"]').fill(email);
    await sheet.locator('button[type="submit"]').click();
    await sheet.getByText('رابط الدعوة جاهز').waitFor();
    const link = await sheet.locator('[data-ap-link]').inputValue();
    assert.match(link, new RegExp(`^${origin}/account-setup\\.html#partner-invite=[0-9a-f]{64}$`));
    return { link, token: link.split('=')[1] };
  };
  const first = await invite(longAgency, 'rep@diaa.example');
  await inView(sheet.locator('[data-ap-copy]'), viewport);
  await shot(o, output, 'owner-invite-390');
  await sheet.locator('[data-ap-close]').first().click();
  await sheet.waitFor({ state: 'hidden' });
  const second = await invite('وكالة النور', 'rep@noor.example');
  await sheet.locator('[data-ap-close]').first().click();
  // Beside «إلغاء الدعوة» the way out is «رجوع»: two buttons that say «إلغاء» cannot be told apart.
  await panel.getByRole('button', { name: 'الجهات والدعوات' }).click();
  await panel.locator('[data-ap-act="revoke_invite"]').first().click();
  assert.deepEqual((await sheet.locator('form button').allTextContents()).map((s) => s.trim()).sort(), ['إلغاء الدعوة', 'رجوع']);
  await sheet.getByRole('button', { name: 'رجوع', exact: true }).last().click();
  await sheet.waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: 'تحتاج قرارًا' }).click();
  await panel.locator('.panel-head [data-ap-act="invite"]').click();
  await sheet.locator('input[name="partner_name"]').fill('وكالة الأفق');
  await sheet.locator('input[name="email"]').fill('REP@noor.example');
  await sheet.locator('button[type="submit"]').click();
  await sheet.getByText(/لهذا البريد دعوة لجهة أخرى/).waitFor();
  await sheet.locator('[data-ap-close]').first().click();
  // A new representative of an existing agency: the new-agency name leaves the form instead of being ignored silently.
  await panel.locator('.panel-head [data-ap-act="invite"]').click();
  await sheet.locator('[data-ap-partner-choice]').selectOption({ label: 'وكالة النور' });
  assert.equal(await sheet.locator('[data-ap-new-partner]').isVisible(), false);
  assert.equal(await sheet.locator('input[name="partner_name"]').isDisabled(), true);
  await sheet.locator('[data-ap-close]').first().click();
  const repA = await books.join(first.token, 'rep@diaa.example');
  const repB = await books.join(second.token, 'rep@noor.example');
  assert.notEqual(repA.partner_id, repB.partner_id);

  // Each representative reaches only the agency's space and links an account there (preview simulation, never Meta).
  const link = async (rep, agency) => {
    const space = await open(browser, books, rep, 'space', { viewport });
    const s = space.page;
    await s.getByRole('heading', { name: 'ربط الحسابات الإعلانية' }).waitFor();
    await s.locator('.ap-space-head').getByText(agency).waitFor();
    await s.getByText('معاينة فقط: محاكاة رد Meta').click();
    await s.locator('[data-ap-action="simulate"][data-ap-value="ready"]').click();
    await s.getByText('الحسابات التي أثبتتها Meta').waitFor();
    await s.locator('.ap-choice', { hasText: 'حساب الإعلانات الرئيسي' }).click();
    await s.getByRole('button', { name: 'حفظ الحساب للمراجعة' }).click();
    await s.locator('.ap-linked .ap-card').getByText('بانتظار مراجعة NatureCare').waitFor();
    return space;
  };
  const spaceA = await link(repA, longAgency);
  assert.ok(await fitsWidth(spaceA.page));
  await shot(spaceA.page, output, 'partner-space-390', true);
  const spaceB = await link(repB, 'وكالة النور');
  assert.equal((await spaceB.page.locator('#host').innerText()).includes(longAgency), false, 'agency B never sees agency A');
  assert.equal(await spaceB.page.locator('.ap-linked .ap-card').count(), 1);
  for (const [name, args] of [['ads_partner_owner_workspace', {}], ['ads_partner_settlement_workspace', { p_filters: {} }],
    ['ads_admin_workspace', {}], ['ads_member_workspace', {}]]) {
    assert.notEqual(await spaceB.page.evaluate(([n, a]) => window.tryRpc(n, a), [name, args]), 'allowed', `${name} is refused to a representative`);
  }
  const accountA = (await books.rpc(repA, 'ads_partner_workspace')).accounts[0];
  assert.match(await spaceB.page.evaluate(ref => window.tryRpc('ads_partner_check_target', { p_account: ref }), accountA.id), /الحساب غير متاح/);
  for (const view of [spaceA, spaceB]) { assert.deepEqual(view.errors, []); await view.page.close(); }

  // The owner reviews: a fresh check, approval of agency A, a reasoned rejection of agency B, then the execution switch.
  await o.locator('[data-ads-action="reload"]').first().click();
  const cardA = panel.locator('.ap-card', { hasText: longAgency });
  const cardB = panel.locator('.ap-card', { hasText: 'وكالة النور' });
  await cardA.waitFor();
  await cardA.locator('[data-ap-act="check"]').click();
  await panel.getByText('اكتمل التحقق من Meta.').waitFor();
  await cardA.locator('[data-ap-act="approve"]').click();
  await sheet.locator('button[type="submit"]').click();
  await panel.getByText('اعتُمد الحساب.').waitFor();
  // The approved card left «تحتاج قرارًا»: focus moves to the card that took its place, never to the page body.
  assert.equal(await o.evaluate(() => document.activeElement?.closest('[data-ap-card]')?.textContent.includes('وكالة النور') ?? false), true);
  await cardB.locator('[data-ap-act="reject"]').click();
  await sheet.locator('button[type="submit"]').click();
  await sheet.getByText('يلزم كتابة سبب واضح من 3 أحرف على الأقل.').waitFor();
  await sheet.locator('textarea[name="reason"]').fill('الحساب لا يطابق السجل التجاري للجهة');
  await sheet.locator('button[type="submit"]').click();
  await sheet.waitFor({ state: 'hidden' });
  await panel.locator('[data-ap-act="view"][data-ap-id="all"]').click();
  await cardB.getByText('مرفوض').waitFor();
  await panel.locator('[data-ap-act="switch"]').click();
  await sheet.locator('.ap-choice', { hasText: longAgency }).click();
  await sheet.locator('button[type="submit"]').click();
  await sheet.waitFor({ state: 'hidden' });
  await panel.locator('.ap-exec').getByText(longAgency, { exact: false }).waitFor();
  await panel.locator('.ap-exec').getByText('الإصدار 2', { exact: true }).waitFor();
  assert.ok(await fitsWidth(o));
  await shot(o, output, 'owner-accounts-390', true);
  const againB = await open(browser, books, repB, 'space', { viewport });
  await againB.page.getByText('الحساب لا يطابق السجل التجاري للجهة').waitFor();
  assert.deepEqual(againB.errors, []);
  await againB.page.close();
  assert.deepEqual(owner.errors, []);

  // The accountant reconciles agency A's campaign: the agreed example, then a payment and a refund; the member's books stay put.
  await books.memberCampaign();
  const memberBefore = await books.memberBooks();
  const accountant = await open(browser, books, books.accountant, 'funding', { viewport });
  const a = accountant.page, calc = a.locator('.ap-calc'), calcSheet = a.locator('.ap-calc-sheet[open]');
  await a.locator('[data-ads-tab=settings]').click();
  await a.locator('[data-ads-tab=settings][aria-pressed=true]').waitFor();
  assert.equal(await a.locator('.ap-owner').count(), 0, 'the agencies review is the owner\'s alone');
  await a.locator('[data-ads-tab=settlement]').click();
  await a.locator('[data-ads-action="settlement-view"][data-ads-id="partner"]').click();
  await calc.getByRole('heading', { name: 'حاسبة تمويل الوسيط' }).waitFor();
  await calc.locator('[name="mode"][value="actual"]').check({ force: true });
  const picker = calc.locator('[data-ap-campaign]');
  await picker.selectOption({ index: 1 });
  await calc.locator('.ap-pinned').getByText(longAgency).waitFor();
  const total = calc.locator('[data-ap-total]'), amountShown = total.locator('[data-ap-amount]');
  await total.getByText('يظهر المستحق بعد إكمال 6 حقول مطلوبة.').waitFor();
  const put = (name, value) => calc.locator(`[data-ap-calc] [name="${name}"]`).fill(value);
  for (const [name, value] of [['spend', '100'], ['meta_credit', '10'], ['meta_tax', '5'], ['commission_fixed', '3'], ['commission_rate', '10'],
    ['commission_tax', '1'], ['payment_fees', '2'], ['partner_credit', '4']]) await put(name, value);
  await amountShown.getByText('106.00 USD').waitFor();
  await put('expected_paid', '40');
  await total.locator('.ap-total-remaining').getByText('66.00 USD').waitFor();
  await put('expected_refunded', '5');
  await total.locator('.ap-total-remaining').getByText('71.00 USD').waitFor();
  await put('commission_rate', '120');
  await total.getByText(/نسبة العمولة بين 0 و100/).waitFor();
  assert.equal(await calc.locator('[name="commission_rate"]').getAttribute('aria-invalid'), 'true');
  await put('commission_rate', '10');
  await amountShown.getByText('106.00 USD').waitFor();
  await calc.locator('.ap-save').click();
  await total.getByText('أدخل مرجع فاتورة Meta أو دليلها').waitFor();
  assert.equal(await calc.locator('[name="meta_invoice_ref"]').getAttribute('aria-invalid'), 'true');
  await put('meta_invoice_ref', 'META-INV-5501');
  await calc.locator('.ap-save').click();
  await total.getByText('أدخل مرجع فاتورة الوسيط').waitFor();
  assert.equal(await calc.locator('[name="partner_invoice_ref"]').getAttribute('aria-invalid'), 'true');
  await put('partner_invoice_ref', 'DIAA-2026-77');
  await calc.locator('.ap-save').click();
  await calcSheet.getByText('حُفظت مسودة الكشف. يلزم مراجعتها ثم اعتمادها.').waitFor();
  await calcSheet.locator('[data-ap-do="approve"]').click();
  await calcSheet.locator('button[type="submit"]').click();
  await calcSheet.getByText('اعتُمد الكشف وسُجّل المستحق في دفتر الوسيط.').waitFor();
  const move = async (kind, typed, reference) => {
    await calcSheet.locator(`[data-ap-do="${kind}"]`).click();
    await calcSheet.locator('input[name="amount"]').fill(typed);
    await calcSheet.locator('input[name="reference"]').fill(reference);
    await calcSheet.locator('button[type="submit"]').click();
  };
  await calcSheet.locator('[data-ap-do="payment"]').click();
  await calcSheet.locator('input[name="amount"]').fill('٤٠');
  await calcSheet.locator('[data-ap-preview]').getByText('66.00 USD').waitFor();
  await calcSheet.locator('input[name="reference"]').fill('TRF-1');
  await calcSheet.locator('button[type="submit"]').click();
  await calcSheet.getByText('المتبقي الآن 66.00 USD').waitFor();
  await move('refund', '5', 'RFD-1');
  await calcSheet.getByText('المتبقي الآن 71.00 USD').waitFor();
  await move('payment', '10', 'trf-1');
  await calcSheet.getByText(/المرجع trf-1 مسجّل لهذه الجهة من قبل/).waitFor();
  await calcSheet.locator('[data-ap-back]').click();
  assert.equal(await calcSheet.locator('.ap-entries li').count(), 3);
  await shot(a, output, 'accountant-statement-390');
  await calcSheet.locator('[data-ap-close]').first().click();
  await calcSheet.waitFor({ state: 'hidden' });
  assert.equal(await books.memberBooks(), memberBefore, 'the member\'s wallet and ledger are untouched by the agency\'s books');
  await calc.locator('[data-ap-view="balances"]').click();
  const balance = calc.locator('.ap-balances .ap-card', { hasText: longAgency });
  await balance.getByText('71.00 USD').waitFor();
  await balance.getByText('مستحق للوسيط').waitFor();
  await calc.locator('[data-ap-view="statements"]').click();
  const [download] = await Promise.all([a.waitForEvent('download'), calc.locator('[data-ap-act="export"]').click()]);
  const csv = fs.readFileSync(await download.path(), 'utf8');
  assert.ok(csv.startsWith('﻿') && csv.includes('DIAA-2026-77') && csv.includes('"106"'), 'the statements CSV carries the approved invoice');
  assert.equal(csv.includes('@'), false, 'the CSV never carries an email address');

  // An estimate before running a campaign never becomes a debt, and a later switch leaves the reconciled campaign on its agency.
  await calc.locator('.ap-calc-views [data-ap-view="calc"]').click();
  await calc.locator('[name="mode"][value="estimate"]').check({ force: true });
  await total.getByText('يظهر المستحق بعد إكمال حقل مطلوب واحد.').waitFor();
  await put('meta_currency', 'USD');
  await amountShown.getByText('106.00 USD').waitFor();
  await calc.locator('.ap-save').click();
  await calcSheet.locator('input[name="scenario"]').fill('حملة رمضان بعمولة 10%');
  await calcSheet.locator('button[type="submit"]').click();
  await calcSheet.getByText('حُفظ التقدير').waitFor();
  await calcSheet.locator('[data-ap-show-statements]').click();
  const estimateRow = calc.locator('[data-ap-pane="statements"] tr', { hasText: 'حملة رمضان بعمولة 10%' });
  await estimateRow.getByText('تقدير', { exact: true }).first().waitFor();
  await panel.locator('[data-ap-act="switch"]').click();
  await sheet.locator('.ap-choice', { hasText: 'حساب NatureCare الداخلي' }).click();
  await sheet.locator('button[type="submit"]').click();
  await sheet.waitFor({ state: 'hidden' });
  await panel.locator('.ap-exec').getByText('الإصدار 3', { exact: true }).waitFor();
  await a.locator('[data-ads-action="reload"]').first().click();
  const campaignRow = calc.locator('[data-ap-pane="statements"] tr', { hasText: 'ترويج عبوة الورد' });
  await campaignRow.getByText(longAgency).waitFor();
  const settled = (await books.rpc(books.accountant, 'ads_partner_settlement_workspace', { p_filters: {} }));
  const actual = settled.statements.find(s => s.kind === 'actual');
  assert.deepEqual(actual.entries.map(e => [e.kind, Number(e.amount)]), [['invoice', 106], ['payment', 40], ['refund', 5]]);
  assert.deepEqual(settled.balances.map(b => [b.partner_name, Number(b.remaining), b.currency]), [[longAgency, 71, 'USD']]);
  assert.equal(await books.memberBooks(), memberBefore);
  assert.deepEqual(accountant.errors, []);
  await a.close();
  await o.close();
  return { first, repA, repB };
}

// The same screens on a narrow phone with reduced motion and the console's large text, and on a wide desktop with the keyboard.
async function screens(browser, books, output, { repA }) {
  for (const [label, viewport, options] of [['320', { width: 320, height: 640 }, { reducedMotion: 'reduce', large: true }],
    ['1366', { width: 1366, height: 900 }, {}]]) {
    const space = await open(browser, books, repA, 'space', { viewport, ...options });
    await space.page.locator('.ap-linked .ap-card').first().waitFor();
    assert.ok(await fitsWidth(space.page), `the agency space fits ${label}px`);
    await shot(space.page, output, `partner-space-${label}`, true);
    assert.deepEqual(space.errors, []);
    await space.page.close();

    const owner = await open(browser, books, books.owner, 'funding', { viewport, ...options });
    const o = owner.page, panel = o.locator('.ap-owner'), calc = o.locator('.ap-calc'), calcSheet = o.locator('.ap-calc-sheet[open]');
    await o.locator('[data-ads-tab=settings]').click();
    await panel.locator('[data-ap-act="view"][data-ap-id="all"]').click();
    await panel.locator('.ap-card').first().waitFor();
    assert.ok(await fitsWidth(o), `the agencies review fits ${label}px`);
    await panel.scrollIntoViewIfNeeded();
    await shot(o, output, `owner-accounts-${label}`);

    await o.locator('[data-ads-tab=settlement]').click();
    await o.locator('[data-ads-action="settlement-view"][data-ads-id="partner"]').click();
    await calc.locator('[name="mode"][value="estimate"]').check({ force: true });
    for (const [name, value] of [['spend', '100'], ['meta_credit', '10'], ['meta_tax', '5'], ['meta_currency', 'USD'], ['commission_fixed', '3'],
      ['commission_rate', '10'], ['commission_tax', '1'], ['payment_fees', '2'], ['partner_credit', '4'], ['expected_paid', '40']]) {
      await calc.locator(`[data-ap-calc] [name="${name}"]`).fill(value);
    }
    await calc.locator('[data-ap-amount]').getByText('106.00 USD').waitFor();
    await calc.locator('[data-ap-calc] [name="payment_fees"]').focus();
    await inView(calc.locator('.ap-save'), viewport);
    assert.ok(await fitsWidth(o), `the calculator fits ${label}px`);
    await shot(o, output, `calculator-${label}`);
    if (label === '320') {
      // The console shell flags an open keyboard on phones, and Android resizes the page to the space above it.
      const typed = { width: 320, height: 360 };
      await o.evaluate(() => document.documentElement.classList.add('kb-open'));
      await o.setViewportSize(typed);
      const typing = calc.locator('[data-ap-calc] [name="payment_fees"]');
      await typing.evaluate(element => element.scrollIntoView({ block: 'center' }));
      const field = await typing.boundingBox(), bar = await calc.locator('[data-ap-total]').boundingBox();
      assert.ok(field.y + field.height <= bar.y, `the sticky total never covers the field being typed: ${JSON.stringify([field, bar])}`);
      await inView(calc.locator('.ap-save'), typed);
      await shot(o, output, 'calculator-keyboard-320');
      await o.evaluate(() => document.documentElement.classList.remove('kb-open'));
      await o.setViewportSize(viewport);
    }

    await calc.locator('.ap-calc-views [data-ap-view="statements"]').click();
    const opener = calc.locator('[data-ap-act="open"]', { hasText: 'ترويج عبوة الورد' });
    await opener.waitFor();
    assert.ok(await fitsWidth(o), `the statements fit ${label}px`);
    await shot(o, output, `statements-${label}`);
    if (label === '1366') {
      await opener.focus();
      await o.keyboard.press('Enter');
      await calcSheet.getByText('الحركات وأثرها على المتبقي').waitFor();
      await shot(o, output, `statement-${label}`);
      await o.keyboard.press('Escape');
      await calcSheet.waitFor({ state: 'hidden' });
      assert.equal(await opener.evaluate(element => element === document.activeElement), true, 'closing returns the keyboard to the statement');
    } else {
      await opener.click();
      await calcSheet.getByText('الحركات وأثرها على المتبقي').waitFor();
      await inView(calcSheet.locator('[data-ap-do="payment"]'), viewport);
      await shot(o, output, `statement-${label}`);
    }
    assert.deepEqual(owner.errors, []);
    await o.close();
  }
}

// The invite link's landing page and the representative's password setup, against a recorded stand-in for Supabase.
const fakeSupabase = `(() => {
  const start = new URLSearchParams(location.hash.slice(1));
  const verified = start.get('type') === 'invite';
  const calls = JSON.parse(sessionStorage.getItem('calls') || '[]');
  const record = entry => { calls.push(entry); sessionStorage.setItem('calls', JSON.stringify(calls)); };
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: verified ? { user: { id: 'rep-1' } } : null }, error: null }),
      updateUser: async () => { record('password'); return { data: {}, error: null }; },
      signOut: async () => ({ error: null }),
      stopAutoRefresh() {},
    },
    rpc: async name => {
      record(name);
      if (name === 'admin_setup_access') return { data: { allowed: false }, error: null };
      if (name === 'ads_partner_setup_access') return { data: { allowed: true, email: 'rep@diaa.example', partner_name: 'وكالة الضياء' }, error: null };
      if (name === 'ads_partner_complete_setup') return { data: { active: true }, error: null };
      return { data: null, error: { message: 'unexpected' } };
    },
    functions: { invoke: async (name, { body }) => {
      record(name + ':' + body.action + ':' + String(body.token || '').length);
      if (body.action === 'open') return { data: { status: 'pending', partner_name: 'وكالة الضياء', email_hint: 'r**@diaa.example',
        expires_at: '2026-12-07T10:00:00Z' }, error: null };
      return { data: { sent: true }, error: null };
    } },
  }) };
})();`;

async function setupPage(browser, output) {
  const viewport = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(origin + '/**', route => {
    const resource = new URL(route.request().url()).pathname;
    if (resource === '/vendor/supabase.js') return route.fulfill({ contentType: 'text/javascript', body: fakeSupabase });
    if (resource === '/diagnostics-bootstrap.js') return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (resource === '/console') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>console</title>' });
    const file = path.resolve(dist, '.' + resource);
    return file.startsWith(dist + path.sep) && fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  const calls = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('calls') || '[]'));
  // Each visit loads the page afresh: a change of the fragment alone would not run its scripts again.
  const visit = async hash => { await page.goto('about:blank'); await page.goto(origin + '/account-setup.html' + hash); };

  // A malformed link says so and asks nothing of the server.
  await visit('#partner-invite=abc');
  await page.getByText('رابط الدعوة غير مكتمل').waitFor();
  assert.deepEqual(await calls(), []);

  // The owner's link: the token leaves the address at once, the agency and a masked address show, then one verification email.
  await visit('#partner-invite=' + 'a1'.repeat(32));
  await page.locator('#invite-panel').waitFor();
  assert.equal(await page.evaluate(() => location.hash), '');
  assert.equal(await page.locator('#invite-partner').innerText(), 'وكالة الضياء');
  assert.equal(await page.locator('#invite-email').innerText(), 'r**@diaa.example');
  assert.equal(await page.locator('#setup-kicker').innerText(), 'وسيط تمويل إعلاني');
  await shot(page, output, 'invite-landing-390', true);
  await page.locator('#invite-send').click();
  await page.getByText('أرسلنا رابط التحقق إلى r**@diaa.example').waitFor();
  assert.equal(await page.locator('#invite-send').isDisabled(), true);
  assert.match(await page.locator('#invite-send').innerText(), /إعادة الإرسال بعد \d+ ث/);
  assert.deepEqual(await calls(), ['ads-partner-invite:open:64', 'ads-partner-invite:send:64']);

  // A reload while the representative checks their mail (or a phone discarding the tab) opens the same invite again.
  await page.reload();
  await page.locator('#invite-panel').waitFor();
  assert.equal(await page.locator('#invite-partner').innerText(), 'وكالة الضياء');

  // The verification email returns to the same page: the representative sets a password and lands on the console.
  await page.evaluate(() => sessionStorage.setItem('calls', '[]'));
  await visit('#access_token=stand-in&type=invite');
  await page.getByText('تم التحقق من بريدك ممثلًا عن وكالة الضياء').waitFor();
  assert.equal(await page.locator('#setup-save').innerText(), 'حفظ كلمة المرور وتفعيل حساب الوسيط');
  await page.locator('#setup-password').fill('Sunrise-2026');
  await page.locator('#setup-confirm').fill('Sunrise-2026');
  await page.locator('#setup-save').click();
  await page.waitForURL(origin + '/console');
  assert.deepEqual(await calls(), ['admin_setup_access', 'ads_partner_setup_access', 'password', 'ads_partner_complete_setup']);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const output = process.argv[2] ? path.resolve(process.argv[2]) : null;
  if (output) fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_BINARY || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const books = await agencyBooks('pbrw');
  try {
    const people = await journey(browser, books, output);
    await screens(browser, books, output, people);
    await setupPage(browser, output);
    console.log('Ads funding agencies verified in the console');
  } finally {
    await browser.close();
    await books.db.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
