const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const { exportEnv, preparePage } = require('../scripts/netlify-plugin-captain-web/export.js');
const commit = 'e'.repeat(40);

test('the captain export is production-only, source-pinned and independent of preview variables', () => {
  for (const CONTEXT of ['deploy-preview', 'branch-deploy', 'dev'])
    assert.throws(() => exportEnv({ CONTEXT }, commit));
  assert.throws(() => exportEnv({ CONTEXT: 'production', COMMIT_REF: 'a'.repeat(40) }, commit));
  const env = exportEnv({ CONTEXT: 'production', EXPO_PUBLIC_TSA_REVIEW: '1', CAPTAIN_PREVIEW: '1' }, commit);
  assert.equal(env.EXPO_PUBLIC_TSA_REVIEW, '0');
  const app = JSON.parse(execFileSync(process.execPath, ['-e',
    'const {expo}=require("./app.config.js");console.log(JSON.stringify([expo.experiments.baseUrl,expo.extra.delivery.preview,expo.extra.delivery.supabaseUrl,expo.extra.sourceCommit]))'],
    { cwd: path.join(root, 'apps/captain'), env, encoding: 'utf8' }));
  assert.deepEqual(app, ['/captain-app', false, 'https://kppfaheorfkpifihjcpw.supabase.co', commit]);
});

test('the live page refuses any fixture, stale build or misplaced asset and publishes the Arabic source stamp', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'captain-export-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const html = '<html lang="en"><head><meta content="shrink-to-fit=no"></head><script src="/captain-app/main.js"></script></html>';
  const main = commit + ' https://kppfaheorfkpifihjcpw.supabase.co sb-captain-native-auth captain_sale_directory captain_quick_count_enabled';
  const page = path.join(dir, 'index.html');
  fs.writeFileSync(page, html.replace('/captain-app/', '/'));
  fs.writeFileSync(path.join(dir, 'main.js'), main);
  assert.throws(() => preparePage(dir, commit), /assets/);
  fs.writeFileSync(page, html);
  assert.throws(() => preparePage(dir, 'a'.repeat(40)), /live app/);
  for (const fixture of ['TEST-ONLY-NOT-A-WALLET', 'hhlxiiflagorbnodmhed', 'demo-sender@example.test']) {
    fs.writeFileSync(path.join(dir, 'lazy.js'), fixture);
    assert.throws(() => preparePage(dir, commit), /live app/);
  }
  fs.unlinkSync(path.join(dir, 'lazy.js'));
  preparePage(dir, commit);
  assert.match(fs.readFileSync(page, 'utf8'), /lang="ar".*viewport-fit=cover.*name="source-commit"/);
  const installed = fs.readFileSync(page, 'utf8');
  assert.match(installed, /rel="manifest" href="\/captain-app\/manifest.webmanifest"/);
  assert.match(installed, /rel="apple-touch-icon" href="\/captain-app\/captain-192.png"/);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.webmanifest')));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.name, 'كابتن NatureCare');
  for (const field of ['id', 'start_url', 'scope']) assert.equal(manifest[field], '/captain-app/');
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512']);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    assert.ok(icon.src.startsWith(manifest.scope));
    const png = fs.readFileSync(path.join(dir, icon.src.slice(manifest.scope.length)));
    assert.equal(png.readUInt32BE(0), 0x89504e47);
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'build.json'))),
    { schema: 1, sourceCommit: commit, origin: 'https://captain.nature-care.net', baseUrl: '/captain-app/' });
});

test('the legacy operations host still serves app routes, without shadowing assets, the old shell or sales hosts', () => {
  const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  assert.match(toml, /package = "\.\/scripts\/netlify-plugin-captain-web"/);
  const routes = toml.split('[[redirects]]').slice(1).map(r => r.trim().split('\n\n')[0]);
  const live = routes.findIndex(r => r.startsWith('from = "https://naturecare-operations.netlify.app/captain-app/*"'));
  assert.equal(routes[live], 'from = "https://naturecare-operations.netlify.app/captain-app/*"\nto = "/captain-app/index.html"\nstatus = 200');
  for (const host of ['order', 'web']) {
    const index = routes.findIndex(r => r.includes('from = "https://' + host + '.nature-care.net/*"'));
    assert.ok(index >= 0 && index < live);
  }
  assert.ok(routes.includes('from = "/captain"\nto = "/captain.html"\nstatus = 200'));
  assert.ok(!routes.some(r => r.startsWith('from = "/captain-app/')));
  for (const host of ['dashboard.nature-care.net', 'control.nature-care.net', 'nature-care.net', 'www.nature-care.net'])
    assert.ok(routes.includes('from = "https://' + host + '/captain-app/*"\nto = "https://captain.nature-care.net/captain-app/:splat"\nstatus = 302\nforce = true'));
});

const captain = 'https://captain.nature-care.net';
test('the company host serves the Expo entry and assets internally before other site paths', () => {
  const rules = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8').split('[[redirects]]').slice(1)
    .map(block => Object.fromEntries([...block.matchAll(/^([a-z]+) = (.+)$/gm)].map(([, k, v]) => [k, v.replace(/^"|"$/g, '')])));
  const routes = rules.filter(r => r.from.startsWith(captain + '/'));
  assert.deepEqual(routes.map(({ from, to, status, force }) => [from, to, status, force]), [
    [captain + '/', '/captain-app/index.html', '200', 'true'],
    [captain + '/captain-app/*', '/captain-app/index.html', '200', undefined],
  ]);
  assert.ok(rules.indexOf(routes.at(-1)) < rules.findIndex(r => r.from.startsWith('/')));
  // No catch-all on this hostname. An installed PWA starts at /captain.html and uses the existing files.
  for (const legacy of ['/captain', '/captain.html', '/captain.css', '/captain-app.js', '/app-config.js',
    '/manifest-captain.json', '/sw.js', '/downloads/delivery-captain.apk']) {
    const url = captain + legacy;
    assert.ok(!routes.some(r => r.from === url || (r.from.endsWith('*') && url.startsWith(r.from.slice(0, -1)))), legacy);
  }
});

test('only captain web diagnostics are accepted from the captain origin', async () => {
  const { diagnosticsHandler } = await import('../supabase/functions/_shared/app-diagnostics.ts');
  const accepted = [];
  const handle = diagnosticsHandler({ sourceSecret: 'offline-test', authenticate: async () => null,
    ingest: async event => { accepted.push(event.app); return { accepted: true }; } });
  const url = 'https://diagnostics.test';
  for (const origin of [captain, captain + '.example.com', captain + ':8443', captain.replace('https:', 'http:')]) {
    const preflight = await handle(new Request(url, { method: 'OPTIONS', headers: { origin } }));
    assert.equal(preflight.status, origin === captain ? 204 : 403);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin === captain ? captain : null);
  }
  for (const [app, platform] of [['owner','web'], ['console','web'], ['marketer','web'], ['captain','android'], ['captain','web']]) {
    const body = JSON.stringify({ schema: 1, event_id: crypto.randomUUID(), installation: crypto.randomUUID(), severity: 'error',
      category: 'api_failure', app, platform, environment: 'production', occurred_at: new Date().toISOString() });
    const result = await handle(new Request(url, { method: 'POST', headers: { origin: captain, 'content-type': 'application/json' }, body }));
    assert.equal(result.status, app === 'captain' && platform === 'web' ? 202 : 403);
  }
  assert.deepEqual(accepted, ['captain']);
});
