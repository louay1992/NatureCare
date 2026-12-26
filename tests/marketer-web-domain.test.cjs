const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
const redirects = [...toml.matchAll(/\[\[redirects\]\]\n((?:[a-z]+ = .+\n?)+)/g)].map(([, body]) =>
  Object.fromEntries([...body.matchAll(/^([a-z]+) = (.+)$/gm)].map(([, k, v]) => [k, v.replace(/^"|"$/g, '')])));

test('web.nature-care.net opens only the marketer web: its Android association and files pass through, all other paths show the marketer page', () => {
  const host = redirects.filter((r) => r.from.startsWith('https://web.nature-care.net/'));
  assert.deepEqual(host.map((r) => [r.from, r.to, r.status, r.force]), [
    ['https://web.nature-care.net/.well-known/assetlinks.json', '/marketer/android-assetlinks.json', '200', 'true'],
    ['https://web.nature-care.net/marketer/*', '/marketer/:splat', '200', 'true'],
    ['https://web.nature-care.net/*', '/marketer/index.html', '200', 'true'],
  ]);
  // Host rules come first, so the console, owner and captain pages are never served on the marketer domain.
  const first = redirects.findIndex((r) => !r.from.startsWith('https://web.nature-care.net/'));
  assert.ok(redirects.findIndex((r) => r.from === 'https://web.nature-care.net/*') < first);
});

test('the console origins never serve the marketer web: its path there moves to web.nature-care.net', () => {
  for (const host of ['https://dashboard.nature-care.net', 'https://control.nature-care.net', 'https://naturecare-operations.netlify.app']) {
    const i = redirects.findIndex((r) => r.from === host + '/marketer/*');
    assert.ok(i >= 0, host);
    // The app lives at the root of web.nature-care.net, so an old /marketer/ link lands on its start page.
    assert.deepEqual([redirects[i].to, redirects[i].status, redirects[i].force], ['https://web.nature-care.net/', '301', 'true']);
    assert.ok(i < redirects.findIndex((r) => r.from === '/console'), host + ' rule comes before the path rules');
  }
});

test('the production build installs and exports the marketer web after the site build', () => {
  const command = toml.match(/^command = '(.+)'$/m)[1];
  assert.match(command, /^npm run build && npm ci --prefix apps\/marketer --no-audit --no-fund && node scripts\/build-marketer-web\.cjs/);
});

test('the marketer page is Arabic, safe-area aware and installable, with references under /marketer only', () => {
  const { finishPage, manifest } = require('../scripts/build-marketer-web.cjs');
  const template = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /></head><body><script src="/marketer/_expo/static/js/web/index-1.js" defer></script></body></html>';
  const page = finishPage(template, 'abc');
  // Arabic for fonts and screen readers, but no dir="rtl": the app lays itself out right to left (row-reverse on an LTR
  // root, as on the phones), and react-native-web portals each sheet to <body>, where dir="rtl" mirrored it again.
  assert.match(page, /<html lang="ar">/);
  assert.doesNotMatch(page, /<html[^>]*\sdir=/);
  assert.match(page, /viewport-fit=cover/);
  assert.match(page, /<link rel="manifest" href="\/marketer\/manifest\.webmanifest">/);
  assert.match(page, /<link rel="apple-touch-icon" href="\/marketer\/icons\/apple-touch-icon\.png">/);
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/marketer/icons/'));
    assert.ok(fs.existsSync(path.join(root, 'apps/marketer/web', path.basename(icon.src))), icon.src);
  }
  assert.throws(() => finishPage('<html lang="en"><head></head></html>', 'abc'), /template changed/);
});

const headers = [...toml.matchAll(/\[\[headers\]\]\nfor = "([^"]+)"\n\[headers\.values\]\n((?:[A-Za-z-]+ = .+\n?)+)/g)].map(([, pattern, body]) =>
  ({ pattern, values: Object.fromEntries([...body.matchAll(/^([A-Za-z-]+) = "(.*)"$/gm)].map(([, k, v]) => [k, v])) }));
const headerFor = (pattern) => headers.find((h) => h.pattern === pattern)?.values ?? {};

test('the dashboard, control and main hosts send /marketer to web.nature-care.net; deploy previews keep it', () => {
  for (const host of ['dashboard.nature-care.net', 'control.nature-care.net', 'nature-care.net', 'www.nature-care.net']) {
    for (const from of [`https://${host}/marketer`, `https://${host}/marketer/*`]) {
      const rule = redirects.find((r) => r.from === from);
      assert.ok(rule, from);
      assert.deepEqual([rule.to, rule.status, rule.force], ['https://web.nature-care.net/', '301', 'true'], from);
    }
  }
  // Only host rules: a deploy preview (deploy-preview-N--site.netlify.app/marketer/) still opens its own build.
  assert.equal(redirects.filter((r) => /^\/marketer/.test(r.from)).length, 0);
});

test('hashed bundles, fonts and the boot script are immutable; the page, its stamp, manifest and worker revalidate', () => {
  for (const pattern of ['/marketer/_expo/*', '/marketer/assets/*'])
    assert.equal(headerFor(pattern)['Cache-Control'], 'public, max-age=31536000, immutable', pattern);
  for (const pattern of ['/marketer/index.html', '/marketer/build.json', '/marketer/manifest.webmanifest', '/marketer/offline.html'])
    assert.equal(headerFor(pattern)['Cache-Control'], 'no-cache', pattern);
  // Every other path of web.nature-care.net is the page itself.
  assert.equal(headerFor('https://web.nature-care.net/*')['Cache-Control'], undefined, 'no host-wide header hides the page rule');
  // The worker lives under /marketer but controls the whole origin, and is always checked for a new version.
  assert.deepEqual(headerFor('/marketer/sw.js'), { 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' });
});

test('the manifest is served with its own type, not as a download (Netlify does not know .webmanifest)', () => {
  assert.equal(headerFor('/marketer/manifest.webmanifest')['Content-Type'], 'application/manifest+json; charset=utf-8');
});

test('the manifest carries everything the richer Android install dialog reads', () => {
  const { manifest } = require('../scripts/build-marketer-web.cjs');
  for (const key of ['id', 'name', 'short_name', 'description', 'start_url', 'scope', 'background_color', 'theme_color']) assert.ok(manifest[key], key);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait');
  assert.deepEqual(new Set(manifest.icons.map((i) => i.purpose)), new Set(['any', 'maskable']));
  const shots = manifest.screenshots;
  assert.deepEqual(new Set(shots.map((s) => s.form_factor)), new Set(['narrow', 'wide']));
  for (const shot of shots) {
    assert.ok(shot.src.startsWith('/marketer/screenshots/'), shot.src);
    assert.ok(shot.label, 'an Arabic label for each screenshot');
    const file = path.join(root, 'apps/marketer/web/screenshots', path.basename(shot.src));
    const png = fs.readFileSync(file);
    assert.equal(png.toString('ascii', 1, 4), 'PNG', shot.src);
    const [w, h] = shot.sizes.split('x').map(Number);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w, h], shot.src + ': sizes match the image');
    assert.ok(Math.max(w, h) / Math.min(w, h) <= 2.3, 'Chrome refuses a screenshot longer than 2.3:1');
    assert.equal(shot.form_factor === 'wide', w > h);
  }
});

test('the page opens on the NatureCare splash, preloads the Arabic fonts and loads the install and worker script first', () => {
  const { finishPage } = require('../scripts/build-marketer-web.cjs');
  const template = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /></head><body><noscript>x</noscript><div id="root"></div><script src="/marketer/_expo/static/js/web/index-1.js" defer></script></body></html>';
  const fonts = ['/marketer/assets/assets/fonts/Arabic-Regular.1.ttf', '/marketer/assets/assets/fonts/Arabic-Bold.2.ttf'];
  const startup = [{ href: '/marketer/icons/startup-390x844.png', media: '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)' }];
  const page = finishPage(template, 'abc', { fonts, boot: '/marketer/boot.0123abcd.js', startup });
  for (const font of fonts) assert.ok(page.includes(`<link rel="preload" href="${font}" as="font" type="font/ttf" crossorigin>`), font);
  assert.ok(page.includes(`<link rel="apple-touch-startup-image" href="${startup[0].href}" media="${startup[0].media}">`));
  // The splash is plain markup and CSS (the CSP allows inline styles, never inline scripts), drawn before any script.
  const body = page.slice(page.indexOf('<body>'));
  assert.ok(body.indexOf('id="nc-boot"') < body.indexOf('id="root"'), 'the splash is the first thing painted');
  assert.match(page, /<img [^>]*src="\/marketer\/icons\/boot-mark\.png"/);
  assert.match(page, /@media \(prefers-reduced-motion: ?reduce\)\{[^}]*#nc-boot/);
  // The splash breathes on the kit's clock (plan 031): the mark eases in on ease.out, breathes 1.6 s each way on the sine
  // in-out, and the splash leaves on the exit token, so the app's own breath continues it.
  assert.match(page, /animation:nc-boot-in \.28s cubic-bezier\(\.16,1,\.3,1\) both,nc-boot-breathe 3\.2s cubic-bezier\(\.37,0,\.63,1\) \.28s infinite/);
  assert.match(page, /transition:opacity \.2s cubic-bezier\(\.16,1,\.3,1\),visibility 0s linear \.2s/);
  assert.doesNotMatch(page, /cubic-bezier\(\.23,1,\.32,1\)/);
  assert.doesNotMatch(page, /<script>(?!<\/script>)/, 'no inline script');
  // The boot script (install prompt captured before the bundle, the worker registered) is a hashed file in <head>.
  const head = page.slice(0, page.indexOf('</head>'));
  assert.ok(head.includes('<script src="/marketer/boot.0123abcd.js"></script>'));
  assert.ok(page.indexOf('boot.0123abcd.js') < page.indexOf('index-1.js'));
  // Phones: no tap flash, no text inflation in landscape; the browser colour starts as the splash's.
  assert.match(page, /-webkit-tap-highlight-color:transparent/);
  assert.match(page, /-webkit-text-size-adjust:100%/);
  assert.match(page, /<meta name="theme-color" content="#063B1D">/);
});

test('the shared preview never carries the production marketer web, even when both are built in the same tree', () => {
  const script = fs.readFileSync(path.join(root, 'scripts/build-shared-preview.cjs'), 'utf8');
  const removed = script.indexOf("fs.rmSync(path.join(output,'marketer'),{recursive:true,force:true})");
  assert.ok(removed > 0, 'dist/marketer (production backend) is removed from the preview copy');
  assert.ok(removed > script.indexOf("fs.cpSync(path.join(root,'dist'),output"), 'after dist/ is copied');
  assert.ok(removed < script.indexOf("fs.cpSync(path.join(root,'apps/marketer/out/shared-preview'),path.join(output,'marketer')"), 'before the preview marketer goes in');
});

test('Netlify review URLs use the isolated database and fail closed on invalid preview origins', () => {
  const { loadDeployPreview, loadPreview } = require('../scripts/shared-preview-config.cjs');
  const env = { CONTEXT: 'deploy-preview', DEPLOY_PRIME_URL: 'https://deploy-preview-359--naturecare-operations.netlify.app' };
  const config = loadDeployPreview(env);
  assert.equal(config.supabaseUrl, loadPreview().supabaseUrl);
  assert.equal(config.appOrigin, env.DEPLOY_PRIME_URL);
  assert.equal(config.preview, true);
  assert.ok(config.sessionNamespace);
  assert.throws(() => loadDeployPreview({ ...env, DEPLOY_PRIME_URL: 'https://web.nature-care.net' }), /origin/);
  assert.throws(() => loadDeployPreview({ CONTEXT: 'deploy-preview' }), /origin/);
  assert.equal(loadDeployPreview({ ...env, CONTEXT: 'production' }), null);
});

test('the review connection policy allows only the preview backend and leaves production unchanged', async t => {
  const { onPreBuild } = await import('../plugins/netlify-plugin-preview-origin/index.js');
  const { PREVIEW_REF } = require('../scripts/shared-preview-config.cjs');
  const policy = 'Content-Security-Policy';
  const original = toml.match(/^Content-Security-Policy = "([^"]+)"/m)[1];
  const values = { [policy]: original };
  const hook = () => onPreBuild({netlifyConfig: {headers: [{ for: '/*', values }]}});
  const saved = process.env;
  process.env = { ...saved, CONTEXT: 'production' };
  t.after(() => { process.env = saved; });
  hook();
  assert.equal(values[policy], original);
  process.env.CONTEXT = 'deploy-preview';
  process.env.DEPLOY_PRIME_URL = 'https://deploy-preview-388--naturecare-operations.netlify.app';
  hook();
  assert.equal(values[policy], original.replaceAll('kppfaheorfkpifihjcpw', PREVIEW_REF));
  assert.ok(values[policy].includes('https://' + PREVIEW_REF + '.supabase.co'));
  assert.ok(values[policy].includes('wss://' + PREVIEW_REF + '.supabase.co'));
  values[policy] = "default-src 'self'";
  assert.throws(hook, /Supabase origin/);
});
