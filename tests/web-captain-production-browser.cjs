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
    const errors = [], requests = [];
    const page = await browser.newPage({ serviceWorkers: 'block', isMobile: true, hasTouch: true });
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => errors.push(e.message));
    await page.routeWebSocket('**/*', ws => ws.close());
    await page.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin && (url.pathname.startsWith(baseUrl) || (req.isNavigationRequest() && url.pathname === '/'))) {
        const name = decodeURIComponent(url.pathname.slice(baseUrl.length));
        const file = path.resolve(dir, req.isNavigationRequest() ? 'index.html' : name);
        if (file.startsWith(dir + path.sep) && fs.existsSync(file))
          return route.fulfill({ path: file, headers: { 'Content-Security-Policy': policy } });
        errors.push('Missing published file ' + name);
      }
      if (url.origin === 'https://kppfaheorfkpifihjcpw.supabase.co') {
        if (req.method() === 'POST' && url.pathname === '/auth/v1/token') requests.push(url.searchParams.get('grant_type'));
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
      const login = page.getByRole('button', { name: /^(تسجيل الدخول|ادخل إلى حسابي)$/ });
      await login.scrollIntoViewIfNeeded();
      const bounds = await login.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.y + bounds.height <= height + 1);
      await login.click();
      await page.getByRole('alert').first().waitFor();
      assert.equal(requests.at(-1), 'password');
      console.log('PASS Arabic sign-in and intercepted authentication failure', width, height, screen || 'home');
    }
    assert.equal(requests.length, 3);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
