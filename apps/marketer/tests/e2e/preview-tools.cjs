const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || 'out/preview-web');
const server = http.createServer((request, response) => {
  const relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  let file = path.resolve(root, '.' + relative);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  const types = { '.js': 'application/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.png': 'image/png' };
  response.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined });
  try {
    for (const viewport of [{ width: 360, height: 720 }, { width: 740, height: 410 }]) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', locale: 'ar' });
      const page = await context.newPage();
      const errors = [], production = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://*.supabase.co/**', route => {
        if (route.request().url().includes('kppfaheorfkpifihjcpw')) production.push(route.request().url());
        return route.fulfill({ contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } });
      });
      await page.goto('http://127.0.0.1:' + server.address().port);
      const button = page.getByRole('button', { name: 'جلب آخر تعديل', exact: true });
      await button.waitFor();
      const version = JSON.parse(fs.readFileSync(path.join(__dirname, '../../app.json'), 'utf8')).expo.version;
      await page.getByText(`${require("../../src/live/preview/labels.json").title} · ${version}`, { exact: true }).waitFor();
      const bounds = await button.boundingBox();
      assert.ok(bounds.height >= 48, 'preview action retains an Android touch target');
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width, 'preview action stays inside a narrow viewport');
      await button.click();
      await page.getByText('الفحص متاح داخل APK المعاينة المهيأة فقط', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal overflow');
      assert.deepEqual(errors, []);
      assert.deepEqual(production, [], 'preview never contacts the production backend');
      const out = path.join(root, '../preview-shots'); fs.mkdirSync(out, { recursive: true });
      await page.screenshot({ path: path.join(out, viewport.width + '.png') });
      await context.close();
    }
    console.log('Preview toolbar: narrow phone/landscape, reduced motion, native-only update feedback, no production requests.');
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }

  // Reuse the preview job's compiled bundle and Chromium. web-journey intercepts
  // the public preview origin. The tool fixture contains no production secrets.
  const { execFileSync } = require('node:child_process');
  for (const [plan, width, height] of [['zahra', '390', '800'], ['warda', '360', '740']]) {
    execFileSync(process.execPath, [path.join(__dirname, 'web-journey.cjs'), root, path.join(root, '../preview-shots', plan)], {
      stdio: 'inherit',
      env: { ...process.env, REVIEW_AI_DAY: '1', REVIEW_AI_PLAN: plan, REVIEW_AI_DARK: plan === 'warda' ? '1' : '0',
        TEST_SERVER_URL: require('../../../../config/shared-preview.public.json').supabaseUrl,
        VIEWPORT_WIDTH: width, VIEWPORT_HEIGHT: height, DEVICE_SCALE: '1', REDUCED_MOTION: plan === 'warda' ? '1' : '0' },
    });
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
