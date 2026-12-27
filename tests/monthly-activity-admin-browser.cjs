// Browser acceptance for the real Plus drawer and monthly campaign controls, using local fixtures only.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const source = path.resolve(__dirname, '..');
const shots = process.env.MONTHLY_ADMIN_SHOTS;
const mime = { '.js': 'application/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const pageHtml = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-feedback.css"></head><body><div id="toast"></div><main id="main" style="padding:16px;max-width:1140px;margin:auto"><div id="club"></div></main></body></html>';

async function main() {
  if (shots) await fs.mkdir(shots, { recursive: true });
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(pageHtml);
    try {
      // The Plus controller imports the studio renderer even outside the editor.
      const route = pathname === '/packages/naturecare-ui/src/studio/design-art.js' ? pathname.slice(1)
        : pathname.startsWith('/console-assets/') ? 'console-assets/' + path.basename(pathname) : path.basename(pathname);
      const body = await fs.readFile(path.join(source, route));
      res.writeHead(200, { 'Content-Type': mime[path.extname(route)] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const errors = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined, args: ['--no-sandbox'] });

    async function open({ populated = false, owner = true, mobile = false } = {}) {
      const page = await browser.newPage({ viewport: mobile ? { width: 375, height: 770 } : { width: 1420, height: 930 }, reducedMotion: mobile ? 'reduce' : 'no-preference', isMobile: mobile, hasTouch: mobile, locale: 'ar-SY' });
      page.setDefaultTimeout(20000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      await page.goto(origin);
      await page.evaluate(async ({ populated, owner }) => {
        const { createClubCentre } = await import('/console-club-centre.js');
        const { createMessages } = await import('/console-feedback.js');
        const { damascusInput } = await import('/console-sales-programme.js');
        const iso = (days) => new Date(Date.now() + days * 864e5).toISOString();
        const windowDates = { starts_at: iso(1), ends_at: iso(30), claim_until: iso(37) };
        window.localDates = Object.fromEntries(Object.entries(windowDates).map(([key, date]) => [key, damascusInput(date)]));
        window.calls = [];
        window.fail = { list: populated ? 0 : 1, offers: 1, save: 1, mfa: true, publish: 1 };
        const offers = [
          { id: 'discount', title: 'خصم على سيروم الورد', kind: 'discount', channels: ['customer'], status: 'active', ends_at: iso(8) },
          { id: 'basket', title: 'هدية سلة عناية الشتاء', kind: 'basket', channels: ['customer'], status: 'scheduled', ends_at: iso(17) },
          { id: 'personal', title: 'عرض السلة الشخصية', kind: 'discount', channels: ['personal'], status: 'active' },
        ];
        const rows = populated ? [{
          id: 'published', title: 'مسار مبيعات الشتاء وتجربة مجموعات NatureCare للعناية المتكاملة في المحافظات السورية',
          description: 'ثلاث مهمات موثّقة من الطلبات المسلَّمة خلال النشاط.', state: 'active', capacity: 70,
          ...windowDates, reward_points: 1200, reward_label: 'جائزة مسار الشتاء', reward_days: 35, enrolled: 23, claimed: 15,
          steps: [
            { title: 'طلبات مسلّمة في دمشق', description: '', metric: 'province', target: 4, province_id: 'province-1', province_name: 'دمشق' },
            { title: 'بيع مجموعة الشتاء', description: 'الطلب المسلَّم يؤهلك لهذه المرحلة.', metric: 'product', target: 3, product_id: 'product-1', product_name: 'سيروم الورد',
              alternative: { title: 'طلب بقيمة محددة', description: '', metric: 'value', target: 150000 } },
            { title: 'بيع طلب فيه عروض', description: '', metric: 'offers', target: 2, offer_ids: ['discount','basket'], offer_names: ['خصم على سيروم الورد','هدية سلة عناية الشتاء'] },
          ],
        }] : [];
        const opIds = new Map();
        const backend = {
          read: async () => [],
          async rpc(name, args) {
            window.calls.push([name, args]);
            if (name === 'admin_marketer_programme') return {};
            if (name === 'admin_club_vouchers') return { rows: [], metrics: {} };
            if (name === 'admin_monthly_activities') {
              await new Promise((done) => setTimeout(done, 90));
              if (window.fail.list-- > 0) throw Error('تعذّر التحميل');
              // Keep the original empty-to-draft fixture on the legacy list contract.
              return structuredClone(populated ? rows.map((row) => ({ ...row, choice_contract: 2 })) : rows);
            }
            if (name === 'admin_offers') {
              await new Promise((done) => setTimeout(done, window.offerDelay ?? 90));
              if (window.fail.offers-- > 0) throw Error('تعذّر التحميل');
              return { offers };
            }
            if (name === 'admin_monthly_activity_save') {
              await new Promise((done) => setTimeout(done, 120));
              if(args.p_prize_contract===1 && window.fail.prizeContract)throw Error('PGRST202 Could not find the function in the schema cache');
              if (args.p_prize_contract === 2 && window.fail.choiceContract) throw Error('عقد جائزة النشاط غير مدعوم');
              const config = args.p_config, { operation, ...payload } = config;
              if (opIds.has(operation)) return opIds.get(operation);
              const id = config.id ?? 'generated', i = rows.findIndex((r) => r.id === id);
              const row = { ...payload, id, revision: (config.revision ?? 0) + 1, state: 'draft' };
              if (i < 0) rows.push(row); else rows[i] = row;
              opIds.set(operation, id);
              if (window.fail.save-- > 0) throw Error('انقطع الاتصال بعد الحفظ. أعيدي المحاولة.');
              return id;
            }
            if (name === 'admin_monthly_activity_set_state') {
              if (args.p_state === 'active' && window.fail.publish-- > 0) throw Error('تعذّر النشر مؤقتاً');
              rows.find((r) => r.id === args.p_campaign).state = args.p_state;
              return null;
            }
            throw Error('Unknown RPC ' + name);
          },
        };
        const data = { products: [{ id: 'product-1', name: 'سيروم الورد', active: true, app_published: true }, { id: 'hidden', name: 'غير منشور', active: true, app_published: false }], provinces: [{ id: 'province-1', name: 'دمشق', active: true }] };
        createClubCentre({ backend, notify: createMessages().notify, section: 'monthly-activities', data: () => data, canManageRewardWheels: () => owner, verifyOwner: async (failure) => {
          window.calls.push(['mfa']);
          if (window.fail.mfa) { failure('التحقق الثنائي مطلوب'); return false; }
          return true;
        } }).mount(document.querySelector('#club'));
      }, { populated, owner });
      return page;
    }

    const shot = async (page, name) => {
      if (!shots) return;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(shots, name + '.png'), animations: 'disabled' });
    };
    const action = (scope, name, id) => scope.locator(`[data-club-act="monthly-${name}"]${id === undefined ? '' : `[data-id="${id}"]`}`);
    const field = (scope, name) => scope.locator(`[name="${name}"]`);
    const calls = (page, name) => page.evaluate((name) => window.calls.filter((c) => c[0] === name), name);
    const submit = (page) => page.locator('.club-drawer[open] button[type="submit"]');
    const page = await open();
    const drawer = page.locator('.club-drawer[open]');
    const confirm = page.locator('.club-confirm[open]');
    await page.getByText('تعذّر تحميل الأنشطة الشهرية.', { exact: true }).waitFor();
    await action(page, 'reload').click();
    await page.getByText('لا أنشطة بعد', { exact: true }).waitFor();
    await action(page, 'new').click();
    await submit(page).click();
    assert.equal(await field(drawer, 'title').getAttribute('aria-invalid'), 'true');
    await field(drawer, 'title').fill('مسار مبيعات الشتاء');
    await field(drawer, 'description').fill('نشاط شهر كامل مخصص للطلبات المسلَّمة.');
    const dates = await page.evaluate(() => window.localDates);
    for (const [name, date] of Object.entries(dates)) await field(drawer, name).fill(date);
    await field(drawer, 'capacity').fill('١٥');
    await field(drawer, 'reward_label').fill('نقاط إتمام المسار');
    await field(drawer, 'reward_points').fill('١٢٠٠');
    assert.match(await drawer.locator('[data-monthly-points-preview]').innerText(), /18,000/);
    await field(drawer, 'step_title-0').fill('تسليم قطع سيروم الورد في دمشق');
    await field(drawer, 'metric-0').selectOption('product_province');
    await field(drawer, 'product_id-0').selectOption('product-1');
    await field(drawer, 'province_id-0').selectOption('province-1');
    await field(drawer, 'target-0').fill('٤');
    await action(drawer, 'add').click();
    await field(drawer, 'step_title-1').fill('تسليم طلب من عروض الشتاء');
    await field(drawer, 'metric-1').selectOption('offers');
    await drawer.getByText('تعذّر تحميل عروض المنتجات.', { exact: true }).waitFor();
    await action(drawer, 'offers-retry').click();
    await drawer.getByRole('checkbox', { name: /خصم على سيروم الورد/ }).check();
    assert.equal(await drawer.getByRole('checkbox', { name: /عرض السلة الشخصية/ }).count(), 0);
    await field(drawer, 'target-1').fill('٢');
    await submit(page).click();
    await drawer.getByText('الاختيار من عرضين إلى 20 عرضًا في المهمة 2.', { exact: true }).waitFor();
    await drawer.locator('[data-monthly-offer-search]').fill('السلة');
    await drawer.getByText('لا توجد عروض مطابقة للبحث.').waitFor();
    await drawer.locator('[data-monthly-offer-search]').fill('الشتاء');
    assert.equal(await drawer.getByRole('checkbox', { name: /خصم على سيروم الورد/ }).isVisible(), false);
    await drawer.getByRole('checkbox', { name: /هدية سلة عناية الشتاء/ }).check();
    await drawer.locator('[data-monthly-offer-search]').clear();
    await action(drawer, 'up', 1).click();
    await action(drawer, 'add').click();
    await field(drawer, 'step_title-2').fill('تسليم طلب خالص بقيمة محددة');
    await field(drawer, 'metric-2').selectOption('value');
    await field(drawer, 'target-2').fill('٣٥٠٬٠٠٠٫٥٠');
    for (const [index, metric, title] of [[3, 'orders', 'طلبات مسلّمة'], [4, 'product', 'قطع من المنتج المختار'], [5, 'province', 'طلبات في محافظة دمشق']]) {
      await action(drawer, 'add').click();
      await field(drawer, `step_title-${index}`).fill(title);
      await field(drawer, `metric-${index}`).selectOption(metric);
      await field(drawer, `target-${index}`).fill('١');
      if (metric === 'product') await field(drawer, `product_id-${index}`).selectOption('product-1');
      if (metric === 'province') await field(drawer, `province_id-${index}`).selectOption('province-1');
    }
    await action(drawer, 'add').click();
    await field(drawer, 'step_title-6').fill('تسليم طلب آخر من منتجات العناية');
    await field(drawer, 'target-6').fill('٣');
    await action(drawer, 'add').click();
    await field(drawer, 'step_title-7').fill('تسليم طلبات من مجموعة العناية بالبشرة في الأسبوع الأخير من الحملة');
    await field(drawer, 'target-7').fill('١٠');
    assert.equal(await action(drawer, 'add').isDisabled(), true);
    await submit(page).click();
    await page.setViewportSize({ width: 315, height: 660 });
    const simulation = drawer.locator('.monthly-simulation');
    assert.equal(await simulation.locator('.monthly-station').count(), 9);
    await simulation.getByRole('button', { name: 'معاينة المهمة 8' }).click();
    assert.match(await simulation.innerText(), /10 طلبات/);
    assert.ok(await simulation.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width <= innerWidth));
    await page.setViewportSize({ width: 1420, height: 930 });
    await action(drawer, 'back').click();
    await action(drawer, 'remove', 7).click();
    await action(drawer, 'remove', 6).click();
    assert.match(await drawer.locator('[data-monthly-points-preview]').innerText(), /18,000/);
    await action(drawer, 'step', 1).click();
    await field(drawer, 'target-1').clear();
    await action(drawer, 'step', 2).click();
    await submit(page).click();
    assert.equal(await field(drawer, 'target-1').getAttribute('aria-invalid'), 'true');
    await field(drawer, 'target-1').fill('٤');
    await shot(page, 'admin-editor');
    await submit(page).click();
    await drawer.getByRole('heading', { name: 'معاينة المسودة' }).waitFor();
    assert.match(await drawer.locator('.monthly-preview-steps').innerText(), /هدية سلة عناية الشتاء/);
    assert.match(await drawer.locator('.monthly-preview-steps').innerText(), /350,000.5/);
    await shot(page, 'admin-review');
    const ticket = drawer.locator('#monthly-ticket');
    const stations = drawer.locator('.monthly-station');
    const beforePreview = await page.evaluate(() => window.calls.length);
    assert.equal(await stations.count(), 7);
    assert.match(await ticket.innerText(), /هدية سلة عناية الشتاء/);
    await action(ticket, 'cover').press('Enter');
    assert.match(await ticket.innerText(), /60%/);
    assert.doesNotMatch(await ticket.innerText(), /سيروم الورد/);
    assert.equal(await stations.nth(1).getAttribute('aria-pressed'), 'true');
    assert.ok(await action(ticket, 'preview').evaluate((button) => document.activeElement === button));
    await shot(page, 'admin-preview-cover');
    await action(ticket, 'preview').press('Space');
    assert.match(await ticket.innerText(), /سيروم الورد.*دمشق/);
    await stations.nth(2).click();
    assert.match(await ticket.innerText(), /350,000.5/);
    assert.match(await ticket.innerText(), /صافي منتجات طلب واحد/);
    await stations.nth(5).click();
    await action(ticket, 'cover').click();
    assert.match(await ticket.innerText(), /اكشفي جائزتك/);
    await action(ticket, 'preview').click();
    assert.match(await ticket.innerText(), /1,200 نقطة/);
    await shot(page, 'admin-preview-prize');
    await action(ticket, 'preview').click();
    assert.equal(await stations.first().getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.calls.length), beforePreview, 'Preview cannot enrol, award, save or publish.');
    await submit(page).click();
    await drawer.getByText('انقطع الاتصال بعد الحفظ. أعيدي المحاولة.').waitFor();
    await page.evaluate(() => { window.fail.list = 1; });
    await submit(page).click();
    await drawer.getByRole('heading', { name: 'تفاصيل النشاط' }).waitFor();
    const saves = await calls(page, 'admin_monthly_activity_save');
    assert.equal(saves.length, 2);
    assert.deepEqual(saves[0][1], saves[1][1]);
    const config = saves[0][1].p_config;
    assert.equal(saves[0][1].p_prize_contract, undefined);
    assert.ok(config.steps.every((step) => !Object.hasOwn(step, 'alternative')));
    assert.deepEqual(config.steps.map((step) => step.metric), ['offers', 'product_province', 'value', 'orders', 'product', 'province']);
    assert.deepEqual(config.steps[0].offer_ids, ['basket', 'discount']);
    assert.equal(config.steps[1].target, 4);
    assert.equal(config.steps[2].target, 350000.5);

    await page.evaluate(() => { window.fail.offers = 1; window.offerDelay = 2500; });
    await action(drawer, 'edit', 'generated').click();
    await field(drawer, 'reward_label').fill('جائزة نقاط إتمام المسار');
    await submit(page).click();
    await drawer.getByText('يلزم انتظار اكتمال تحميل العروض قبل معاينة المهمة.', { exact: true }).waitFor();
    await drawer.getByText('تعذّر تحميل عروض المنتجات.', { exact: true }).waitFor();
    await submit(page).click();
    await drawer.getByText('يمكن إعادة تحميل العروض قبل معاينة المهمة.', { exact: true }).waitFor();
    await action(drawer, 'offers-retry').click();
    await drawer.getByText('جارٍ تحميل عروض المنتجات…', { exact: true }).waitFor({ state: 'hidden' });
    await submit(page).click();
    await action(drawer, 'back').click();
    assert.equal(await field(drawer, 'reward_label').inputValue(), 'جائزة نقاط إتمام المسار');
    await submit(page).click();
    await submit(page).click();
    await drawer.getByRole('heading', { name: 'تفاصيل النشاط' }).waitFor();
    assert.equal((await calls(page, 'admin_monthly_activity_save')).at(-1)[1].p_config.revision, 1);
    await action(drawer, 'edit', 'generated').click();
    await field(drawer, 'title').waitFor();
    assert.equal(await action(drawer, 'add-route').count(), 0, 'Legacy list must not invite editing a second route.');
    await drawer.locator('[data-club-close]').first().click();
    await action(page.locator('#club'), 'detail', 'generated').click();

    await action(drawer, 'publish', 'generated').click();
    await confirm.getByRole('button', { name: 'رجوع', exact: true }).click();
    assert.equal((await calls(page, 'mfa')).length, 0);
    await action(drawer, 'publish', 'generated').click();
    await shot(page, 'admin-publish-confirm');
    await confirm.getByRole('button', { name: 'تأكيد النشر' }).click();
    await page.getByText('التحقق الثنائي مطلوب', { exact: true }).waitFor();
    assert.equal((await calls(page, 'admin_monthly_activity_set_state')).length, 0);
    await page.evaluate(() => { window.fail.mfa = false; });
    await action(drawer, 'publish', 'generated').click();
    await confirm.getByRole('button', { name: 'تأكيد النشر' }).click();
    await page.getByText('تعذّر النشر مؤقتاً', { exact: true }).waitFor();
    await action(drawer, 'publish', 'generated').click();
    await confirm.getByRole('button', { name: 'تأكيد النشر' }).click();
    await drawer.getByText('مجدولة', { exact: true }).waitFor();
    await drawer.getByRole('button', { name: 'رجوع للقائمة', exact: true }).click();
    await action(page, 'filter', 'active').click();
    await page.evaluate(() => { window.fail.mfa = true; });
    await action(page.locator('#club'), 'close', 'generated').click();
    await confirm.getByRole('button', { name: 'تأكيد الإيقاف' }).click();
    // The refusal of the first publish may still stand: this one is told by its own check of the owner.
    await page.waitForFunction(() => window.calls.filter((call) => call[0] === 'mfa').length === 4);
    await page.getByText('التحقق الثنائي مطلوب', { exact: true }).first().waitFor();
    assert.equal((await calls(page, 'admin_monthly_activity_set_state')).filter((call) => call[1].p_state === 'closed').length, 0);
    await page.evaluate(() => { window.fail.mfa = false; });
    await action(page.locator('#club'), 'close', 'generated').click();
    await confirm.getByRole('button', { name: 'تأكيد الإيقاف' }).click();
    await page.getByText('لا نتائج مطابقة', { exact: true }).waitFor();
    await action(page, 'filter', 'closed').click();
    await page.locator('.monthly-card').getByText('مغلقة', { exact: true }).waitFor();
    await shot(page, 'admin-list');
    await page.close();

    const mobile = await open({ populated: true, owner: false, mobile: true });
    await mobile.locator('.monthly-card').waitFor();
    assert.equal(await action(mobile, 'new').count(), 0);
    await action(mobile, 'detail', 'published').click();
    await mobile.locator('.monthly-preview-steps li').last().waitFor();
    assert.equal(await action(mobile, 'close').count(), 0);
    assert.equal(await action(mobile, 'edit').count(), 0);
    assert.deepEqual(await mobile.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), [375, 375]);
    await shot(mobile, 'admin-phone');
    await mobile.setViewportSize({ width: 315, height: 770 });
    await mobile.evaluate(() => document.documentElement.dataset.type = 'large');
    await mobile.locator('.monthly-station').nth(1).tap();
    await action(mobile, 'choose-second').waitFor();
    assert.match(await mobile.locator('#monthly-ticket').innerText(), /سيروم الورد/);
    assert.match(await mobile.locator('#monthly-ticket').innerText(), /150,000/);
    assert.equal(await action(mobile, 'add-route').count(), 0);
    assert.equal(await action(mobile, 'publish').count(), 0);
    await shot(mobile, 'admin-phone-choice');
    await action(mobile, 'choose-second').tap();
    await action(mobile, 'confirm-second').tap();
    await action(mobile.locator('#monthly-ticket'), 'cover').waitFor();
    assert.doesNotMatch(await mobile.locator('#monthly-ticket').innerText(), /سيروم الورد/);
    assert.equal((await calls(mobile, 'admin_monthly_activity_save')).length, 0);
    await mobile.locator('.monthly-station').first().tap();
    await mobile.locator('.monthly-ticket').waitFor();
    assert.ok(await mobile.locator('.monthly-simulation').evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.ok(await mobile.locator('.monthly-station').evaluateAll((buttons) =>
      buttons.every((button) => button.clientWidth >= 44 && button.clientHeight >= 44)));
    assert.equal(await mobile.locator('.monthly-ticket').evaluate((el) => getComputedStyle(el).animationName), 'none');
    assert.deepEqual(await mobile.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), [315, 315]);
    await shot(mobile, 'admin-phone-315');
    await mobile.setViewportSize({ width: 375, height: 350 });
    const box = await mobile.getByRole('button', { name: 'رجوع للقائمة', exact: true }).boundingBox();
    assert.ok(box.y + box.height <= 350);
    await mobile.getByRole('button', { name: 'رجوع للقائمة', exact: true }).click();
    await mobile.locator('.club-drawer[open]').waitFor({ state: 'hidden' });
    await mobile.close();

    const bloom = await open({ populated: true, mobile: true });
    const editor = bloom.locator('.club-drawer[open]');
    const preview = editor.locator('#monthly-ticket');
    await bloom.setViewportSize({ width: 320, height: 760 });
    await bloom.evaluate(() => { window.fail.save = 0; window.fail.offers = 0; window.fail.choiceContract = true; });
    await action(bloom, 'new').tap();
    await field(editor, 'title').fill('زهرة الشهر');
    for (const [name, date] of Object.entries(dates)) await field(editor, name).fill(date);
    await field(editor, 'capacity').fill('١٠');
    await field(editor, 'reward_label').fill('إكمال الزهرة');
    await field(editor, 'reward_points').fill('١٢٠٠');
    await field(editor, 'step_title-0').fill('تسليم طلبين');
    await field(editor, 'target-0').fill('٢');
    assert.equal(await action(editor, 'add-route', 0).count(), 0);
    await action(editor, 'add').tap();
    await field(editor, 'step_title-1').fill('تسليم قطعتين');
    await field(editor, 'metric-1').selectOption('product');
    await field(editor, 'product_id-1').selectOption('product-1');
    await field(editor, 'target-1').fill('٢');
    await action(editor, 'add-route', 1).press('Enter');
    assert.ok(await field(editor, 'step_title-alt-1').evaluate((el) => el === document.activeElement));
    for (const [name, id] of [['up', 1], ['down', 0], ['remove', 0]]) assert.ok(await action(editor, name, id).isDisabled());
    await field(editor, 'step_title-alt-1').fill('طلب من عروض الشتاء');
    await field(editor, 'metric-alt-1').selectOption('product');
    await field(editor, 'product_id-alt-1').selectOption('product-1');
    await field(editor, 'target-alt-1').fill('2');
    await submit(bloom).tap();
    await editor.getByText(/يلزم اختيار شرط مختلف/).waitFor();
    await field(editor, 'metric-alt-1').selectOption('offers');
    assert.equal(await field(editor, 'target-alt-1').inputValue(), '');
    assert.equal(await field(editor, 'target-1').inputValue(), '٢');
    await field(editor, 'target-alt-1').fill('١');
    const altOffers = editor.locator('[data-monthly-offers="alt-1"]');
    await altOffers.getByRole('checkbox', { name: /خصم على سيروم الورد/ }).check();
    await action(editor, 'step', 0).tap();
    await submit(bloom).tap();
    await altOffers.getByText(/الاختيار من عرضين/).waitFor();
    assert.ok(await altOffers.locator('[data-monthly-offer-error]').evaluate((el) => el === document.activeElement));
    await altOffers.getByRole('checkbox', { name: /هدية سلة عناية الشتاء/ }).check();
    assert.ok(await editor.locator('.club-drawer-body').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await shot(bloom, 'admin-alternative-offers');
    await submit(bloom).tap();
    await editor.getByText('قبل نشر المسارين').waitFor();
    const beforeChoice = await bloom.evaluate(() => window.calls.length);
    await action(preview, 'cover').press('Enter');
    assert.doesNotMatch(await preview.innerText(), /عروض الشتاء|تسليم قطعتين/);
    await action(preview, 'preview').press('Enter');
    assert.equal(await action(preview, 'cover').count(), 0);
    await action(preview, 'choose-first').press('Space');
    assert.equal(await action(preview, 'cover').count(), 0);
    await action(preview, 'confirm-first').press('Enter');
    assert.match(await preview.innerText(), /تسليم قطعتين/);
    assert.doesNotMatch(await preview.innerText(), /عروض الشتاء/);
    await action(preview, 'preview').tap();
    await action(preview, 'choose-second').tap();
    await action(preview, 'confirm-second').tap();
    await action(preview, 'cover').waitFor();
    assert.match(await preview.innerText(), /عروض الشتاء/);
    assert.doesNotMatch(await preview.innerText(), /تسليم قطعتين/);
    await action(preview, 'cover').tap();
    await preview.locator('.is-covered').waitFor();
    await action(preview, 'preview').tap();
    await preview.getByText('جائزة الإكمال').waitFor();
    assert.match(await preview.innerText(), /1,200 نقطة/);
    assert.equal(await bloom.evaluate(() => window.calls.length), beforeChoice);
    await submit(bloom).tap();
    await editor.getByText(/يلزم تحديث خادم النشاط/).waitFor();
    assert.equal((await calls(bloom, 'admin_monthly_activity_save')).length, 1, 'No fallback to a lossy save.');
    await bloom.evaluate(() => { window.fail.choiceContract = false; });
    await submit(bloom).tap();
    await editor.getByRole('heading', { name: 'تفاصيل النشاط' }).waitFor();
    const choiceSaves = await calls(bloom, 'admin_monthly_activity_save');
    assert.equal(choiceSaves.length, 2);
    assert.deepEqual(choiceSaves[0][1], choiceSaves[1][1]);
    assert.equal(choiceSaves[1][1].p_prize_contract, 2);
    const choiceSteps = choiceSaves[1][1].p_config.steps;
    assert.equal(choiceSteps.length, 2);
    assert.equal(choiceSteps[1].target, 2);
    assert.equal(choiceSteps[1].product_id, 'product-1');
    assert.deepEqual(choiceSteps[1].alternative, { title: 'طلب من عروض الشتاء', description: '', metric: 'offers', target: 1, offer_ids: ['basket', 'discount'] });
    await action(editor, 'edit', 'generated').tap();
    await action(editor, 'step', 1).tap();
    await altOffers.locator('.monthly-picker-list').waitFor();
    assert.equal(await altOffers.getByRole('checkbox', { checked: true }).count(), 2);
    await action(editor, 'remove', 1).tap();
    await bloom.locator('.club-confirm[open]').getByRole('button', { name: 'رجوع', exact: true }).tap();
    await action(editor, 'remove-route', 1).tap();
    await bloom.locator('.club-confirm[open]').getByRole('button', { name: 'رجوع', exact: true }).tap();
    await action(editor, 'remove-route', 1).tap();
    await bloom.getByRole('button', { name: 'إزالة المسار', exact: true }).tap();
    await field(editor, 'step_title-alt-1').waitFor({ state: 'detached' });
    assert.ok(await action(editor, 'up', 1).isEnabled());
    await submit(bloom).tap();
    await editor.getByRole('heading', { name: 'معاينة المسودة' }).waitFor();
    await submit(bloom).tap();
    await editor.getByRole('heading', { name: 'تفاصيل النشاط' }).waitFor();
    const removed = (await calls(bloom, 'admin_monthly_activity_save')).at(-1)[1];
    assert.equal(removed.p_prize_contract, 2);
    assert.equal(removed.p_config.steps[1].alternative, undefined);
    await bloom.close();

    for(const kind of ['cash','product_delivery','invoice_percent']) {
      const expanded=await open({mobile:true});await expanded.getByText('تعذّر تحميل الأنشطة الشهرية.',{exact:true}).waitFor();await expanded.evaluate(()=>{window.fail.list=false;});await action(expanded,'reload').click();await action(expanded,'new').click();
      const editor=expanded.locator('.club-drawer[open]');
      await field(editor,'title').fill('توسعة الجائزة');await field(editor,'reward_label').fill('جائزة التوسعة');
      for(const [name,date] of Object.entries(dates))await field(editor,name).fill(date);
      await field(editor,'capacity').fill('2');await field(editor,'reward_kind').selectOption(kind);
      assert.equal(await field(editor,'reward_points').isVisible(),false);
      if(kind==='cash'||kind==='invoice_percent')await field(editor,'reward_value').fill(kind==='cash'?'500':'10');
      if (kind === 'cash') {
        const cap = editor.locator('[data-monthly-points-preview]');
        assert.match(await cap.innerText(), /1,000 ل\.س/);
        await field(editor, 'capacity').fill('٣');
        assert.match(await cap.innerText(), /1,500 ل\.س/);
        await field(editor, 'capacity').fill('2');
      }
      if(kind==='invoice_percent')await field(editor,'reward_max_invoice').fill('10000');
      if(kind==='product_delivery') {await field(editor,'reward_product_id').selectOption('product-1');await field(editor,'reward_provinces').check();}
      await field(editor,'step_title-0').fill('طلب معتمد');await field(editor,'target-0').fill('1');
      await submit(expanded).click();await editor.getByRole('heading',{name:'معاينة المسودة'}).waitFor();
      const text=await editor.innerText();assert.ok(text.includes(kind==='cash'?'رصيد مالي':kind==='product_delivery'?'منتج وتوصيل مجانيان':'خصم نسبة من الفاتورة'));
      if(kind==='product_delivery'){assert.ok(text.includes('سيروم الورد'));assert.ok(text.includes('دون مشتريات إضافية'));}
      if(kind==='invoice_percent'){assert.ok(text.includes('10,000 ل.س'));assert.ok(text.includes('30 يوم'));}
      await editor.locator('.monthly-station').last().tap();
      const prizeText = await editor.locator('#monthly-ticket').innerText();
      assert.match(prizeText, kind === 'cash' ? /500 ل\.س/ : kind === 'product_delivery' ? /استلام المنتج من «قسائمي»/ : /10%/);
      assert.deepEqual(await expanded.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]),[375,375]);
      if(kind==='cash') {
        await expanded.evaluate(()=>{window.fail.prizeContract=true;});await submit(expanded).click();
        await editor.getByText('يلزم تحديث خادم الجوائز قبل حفظ هذا النوع من الجائزة. لم تُحفظ المسودة.',{exact:true}).waitFor();
        const failed=await calls(expanded,'admin_monthly_activity_save');assert.equal(failed.length,1);assert.equal(failed[0][1].p_prize_contract,1);
        await expanded.evaluate(()=>{window.fail.prizeContract=false;window.fail.save=0;});await submit(expanded).click();
        await editor.getByRole('heading',{name:'تفاصيل النشاط',exact:true}).waitFor();
        const accepted=await calls(expanded,'admin_monthly_activity_save');assert.equal(accepted.length,2);assert.equal(accepted[0][1].p_config.operation,accepted[1][1].p_config.operation);
      }
      await shot(expanded,'admin-expanded-'+kind);await expanded.close();
    }
    assert.deepEqual(errors, []);
    console.log('Monthly activity admin workflow passed.');
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
