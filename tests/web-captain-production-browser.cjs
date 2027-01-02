// Run with the prepared captain-app directory as the first argument. The browser never reaches a live account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function run() {
  const dir = path.resolve(process.argv[2]);
  const { origin, sourceCommit, baseUrl } = JSON.parse(fs.readFileSync(path.join(dir, 'build.json')));
  assert.equal(origin, 'https://captain.nature-care.net');
  const policy = fs.readFileSync(path.resolve(__dirname, '../netlify.toml'), 'utf8')
    .match(/^Content-Security-Policy = "(.+)"$/m)[1];
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  try {
    const errors = [], requests = [], practices = [];
    const context = await browser.newContext({ serviceWorkers: 'block', isMobile: true, hasTouch: true });
    const page = await context.newPage();
    context.setDefaultTimeout(15000);
    const token = 'isolated-access-fixture';
    let accept = false, checks = 0;
    page.on('pageerror', e => errors.push(e.message));
    await context.routeWebSocket('**/*', ws => ws.close());
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (url.href === origin + '/api/training' && req.method() === 'POST') {
        practices.push([req.postDataJSON().action, req.headers().origin, req.headers().authorization]);
        return route.fulfill({ status: 400, json: { error: 'تجربة التدريب المعزولة' } });
      }
      if (url.origin === origin && (url.pathname.startsWith(baseUrl) || (req.isNavigationRequest() && url.pathname === '/'))) {
        const name = decodeURIComponent(url.pathname.slice(baseUrl.length));
        const file = path.resolve(dir, req.isNavigationRequest() ? 'index.html' : name);
        if (file.startsWith(dir + path.sep) && fs.existsSync(file))
          return route.fulfill({ path: file, headers: { 'Content-Security-Policy': policy } });
        errors.push('Missing published file ' + name);
      }
      if (url.origin === 'https://kppfaheorfkpifihjcpw.supabase.co') {
        if (req.method() === 'POST' && url.pathname === '/auth/v1/token') requests.push(url.searchParams.get('grant_type'));
        if (accept) {
          const headers = { 'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, content-profile, accept-profile',
            'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
          if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
          if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password')
            return route.fulfill({ headers, json: { access_token: token, refresh_token: 'isolated-refresh-fixture',
              token_type: 'bearer', expires_in: 3600, user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated' } } });
          // A valid session must still pass the server's access gate on each launch.
          if (url.pathname.endsWith('/rpc/subscription_access') && req.headers().authorization === 'Bearer ' + token) {
            checks++;
            return route.fulfill({ headers, json: { schema: 1, allowed: false, reason: 'expired' } });
          }
        }
        return route.fulfill({ status: req.method() === 'OPTIONS' ? 204 : 400,
          headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' },
          body: req.method() === 'OPTIONS' ? '' : JSON.stringify({ message: 'invalid login credentials' }) });
      }
      return route.abort();
    });
    for (const [width, height, screen] of [[320, 540, ''], [390, 844, 'orders'], [844, 390, 'stock']]) {
      await page.setViewportSize({ width, height });
      await page.goto(screen ? origin + baseUrl + screen : origin + '/');
      if (screen) await page.reload();
      await page.getByText('كابتن التوصيل', { exact: true }).first().waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'), 'ar');
      assert.equal(await page.locator('meta[name=source-commit]').getAttribute('content'), sourceCommit);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.getByText('كابتن المعاينة').count(), 0);
      assert.equal(new URL(page.url()).origin, origin);
      assert.ok(new URL(page.url()).pathname.startsWith(baseUrl) || (!screen && new URL(page.url()).pathname === '/'));
      const phone = page.getByLabel('رقم الموبايل', { exact: true });
      const pass = page.getByLabel('كلمة المرور', { exact: true });
      await phone.fill('0900000000');
      await pass.fill('isolated-smoke-test');
      const login = page.getByRole('button', { name: 'ادخل إلى حسابي', exact: true });
      await login.scrollIntoViewIfNeeded();
      const bounds = await login.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.y + bounds.height <= height + 1);
      await login.click();
      await page.getByRole('alert').first().waitFor();
      assert.equal(requests.at(-1), 'password');
      const expected = baseUrl + screen;
      assert.equal(new URL(page.url()).pathname, expected);
      await page.reload();
      await page.getByText('كابتن التوصيل', { exact: true }).first().waitFor();
      assert.equal(new URL(page.url()).origin, origin);
      assert.equal(new URL(page.url()).pathname, expected);
      assert.equal(await page.locator('meta[name=source-commit]').getAttribute('content'), sourceCommit);
      console.log('PASS Arabic sign-in and intercepted authentication failure', width, height, screen || 'home');
      if (screen === 'orders') {
        await page.getByRole('button', { name: 'جرّبه ببيانات تدريب', exact: true }).click();
        await page.getByLabel('الرقم التجريبي', { exact: true }).fill('0900000000');
        await pass.fill('isolated-training-test');
        await page.getByRole('button', { name: 'اطلب الرمز', exact: true }).click();
        await page.getByText('تجربة التدريب المعزولة', { exact: true }).first().waitFor({ timeout: 5000 });
        assert.deepEqual(practices, [['login', origin, undefined]]);
        console.log('PASS same-origin training request under production CSP');
      }
    }
    assert.equal(requests.length, 3);
    await page.close();
    accept = true;
    const auth = 'nc-captain-v2:auth:sb-captain-native-auth';
    const launch = async () => {
      const tab = await context.newPage();
      tab.on('pageerror', e => errors.push(e.message));
      await tab.setViewportSize({ width: 390, height: 844 });
      await tab.goto(origin + baseUrl);
      return tab;
    };
    const first = await launch();
    const cdp = await context.newCDPSession(first);
    await cdp.send('Page.enable');
    const manifest = await cdp.send('Page.getAppManifest');
    assert.equal(manifest.url, origin + baseUrl + 'manifest.webmanifest');
    assert.deepEqual(manifest.errors, []);
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
    await first.getByLabel('رقم الموبايل', { exact: true }).fill('0900000000');
    await first.getByLabel('كلمة المرور', { exact: true }).fill('isolated-smoke-test');
    await first.getByRole('button', { name: 'ادخل إلى حسابي', exact: true }).click();
    await first.getByTestId('stop-leave').waitFor();
    assert.ok(await first.evaluate(k => !!localStorage.getItem(k), auth));
    assert.ok(!(await first.evaluate(() => JSON.stringify(localStorage))).includes('isolated-'));
    assert.equal(await first.evaluate(() => sessionStorage.getItem('nc-captain-v2:key')), null);
    await first.reload();
    await first.getByTestId('stop-leave').waitFor();
    await first.close();
    const before = checks;
    const [again, other] = await Promise.all([launch(), launch()]);
    for (const tab of [again, other]) await tab.getByTestId('stop-leave').waitFor();
    assert.ok(checks >= before + 2);
    await other.close();
    await again.getByTestId('stop-leave').click();
    await again.getByTestId('sign-out-hold').click({ delay: 3500 });
    await again.getByLabel('رقم الموبايل', { exact: true }).waitFor();
    await again.close();
    const after = await launch();
    await after.getByLabel('رقم الموبايل', { exact: true }).waitFor();
    assert.equal(await after.evaluate(k => localStorage.getItem(k), auth), null);
    assert.equal(requests.length, 4);
    console.log('PASS installability, encrypted sign-in, reload, two fresh tabs, access gate and explicit sign-out');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
