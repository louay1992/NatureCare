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
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'build.json'))).sourceCommit, commit);
});

test('only the operations host rewrites live app routes, without shadowing assets, the old shell or sales hosts', () => {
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
    assert.ok(routes.includes('from = "https://' + host + '/captain-app/*"\nto = "https://naturecare-operations.netlify.app/captain-app/:splat"\nstatus = 302\nforce = true'));
});
