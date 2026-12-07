// The marketer web (https://web.nature-care.net) is trusted only by the functions the marketer app calls.
// Admin and owner functions keep the console and owner origins alone (owner, 7 December 2026).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const origins = () => import('../supabase/functions/_shared/app-origins.ts');
const production = 'https://naturecare-operations.netlify.app';
const web = 'https://web.nature-care.net';
const preview = 'https://preview.example.test';

test('the marketer web origin is in its own list, never in the administrative list', async () => {
  const { BUSINESS_APP_ORIGINS, MARKETER_APP_ORIGINS, MARKETER_WEB_ORIGIN, businessRequestOrigin } = await origins();
  assert.equal(MARKETER_WEB_ORIGIN, web);
  assert.deepEqual([...MARKETER_APP_ORIGINS], [web]);
  assert.ok(!BUSINESS_APP_ORIGINS.includes(web));
  assert.ok(Object.isFrozen(MARKETER_APP_ORIGINS));
  assert.equal(businessRequestOrigin(web, production), null);
  assert.equal(businessRequestOrigin(web), null);
});

test('marketer functions accept the marketer web and every administrative origin in production only', async () => {
  const { marketerRequestOrigin, isMarketerWebOrigin } = await origins();
  for (const configured of [production, 'https://dashboard.nature-care.net', undefined, null, '']) {
    assert.equal(marketerRequestOrigin(web, configured), web);
    assert.equal(marketerRequestOrigin('https://dashboard.nature-care.net', configured), 'https://dashboard.nature-care.net');
  }
  assert.equal(marketerRequestOrigin(null, production), production);
  for (const foreign of [web + '.attacker.test', 'http://web.nature-care.net', web + ':8443', web + '/', 'null',
    'https://captain.nature-care.net', 'https://applications.nature-care.net']) {
    assert.equal(marketerRequestOrigin(foreign, production), null, foreign);
  }
  // A preview deployment trusts only itself: its marketer web is served from the preview origin.
  assert.equal(marketerRequestOrigin(web, preview), null);
  assert.equal(marketerRequestOrigin(preview, preview), preview);
  assert.equal(isMarketerWebOrigin(web), true);
  assert.equal(isMarketerWebOrigin('https://dashboard.nature-care.net'), false);
  assert.equal(isMarketerWebOrigin(null), false);
});

test('only marketer-facing functions use the marketer allowlist', () => {
  const read = (file) => fs.readFileSync(path.join(root, 'supabase/functions', file), 'utf8');
  for (const file of ['marketer-register/index.ts', 'marketer-change-phone/index.ts', 'ads-meta-connect/index.ts',
    '_shared/app-diagnostics.ts', '_shared/native-device.ts']) {
    assert.match(read(file), /marketerRequestOrigin|isMarketerWebOrigin/, file);
  }
  for (const file of ['_shared/admin-set-password.ts', '_shared/owner-invite-admin.ts', '_shared/owner-manage-admin.ts',
    '_shared/webpage-text.ts', 'staff-create/index.ts', 'staff-recover-access/index.ts', 'ads-partner-invite/handler.ts']) {
    assert.doesNotMatch(read(file), /marketerRequestOrigin|MARKETER_APP_ORIGINS|web\.nature-care\.net/, file);
  }
});

test('the diagnostics endpoint takes only marketer events from the marketer web', async () => {
  const { diagnosticsHandler } = await import('../supabase/functions/_shared/app-diagnostics.ts');
  const ingested = [];
  const handler = diagnosticsHandler({ authenticate: async () => null, ingest: async (event) => { ingested.push(event.app); return { accepted: true }; }, sourceSecret: 'test-secret' });
  const preflight = await handler(new Request('https://diagnostics.test', { method: 'OPTIONS', headers: { origin: web } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), web);
  const event = (app) => JSON.stringify({ schema: 1, severity: 'error', category: 'api_failure', event_id: crypto.randomUUID(),
    installation: crypto.randomUUID(), app, platform: 'web', environment: 'acceptance', version: '1.2.10', build: 0,
    error_type: 'TypeError', error_code: 'UNEXPECTED', operation: 'api.submit', route: 'settings', occurred_at: new Date().toISOString() });
  const send = (app) => handler(new Request('https://diagnostics.test', { method: 'POST', headers: { origin: web, 'content-type': 'application/json' }, body: event(app) }));
  assert.equal((await send('console')).status, 403);
  assert.equal((await send('owner')).status, 403);
  assert.deepEqual(ingested, []);
  assert.notEqual((await send('marketer')).status, 403);
  assert.deepEqual(ingested, ['marketer']);
  const evil = await handler(new Request('https://diagnostics.test', { method: 'OPTIONS', headers: { origin: 'https://web.nature-care.net.evil.test' } }));
  assert.equal(evil.status, 403);
});

test('the device endpoint takes only the marketer scope from the marketer web', async () => {
  const { nativeDeviceHandler } = await import('../supabase/functions/_shared/native-device.ts');
  let actions = 0;
  const handler = nativeDeviceHandler({ allowedOrigin: production, authenticate: async () => null,
    action: async () => { actions++; return { data: { ok: true }, error: null }; }, send() {} });
  const preflight = await handler(new Request('https://api.example', { method: 'OPTIONS', headers: { origin: web } }));
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('access-control-allow-origin'), web);
  const body = (scope) => JSON.stringify({ installation_id: '10000000-0000-4000-8000-000000000001', secret: 'a'.repeat(64), app_scope: scope, action: 'unbind' });
  for (const scope of ['admin', 'captain']) {
    const refused = await handler(new Request('https://api.example', { method: 'POST', headers: { origin: web }, body: body(scope) }));
    assert.equal(refused.status, 403, scope);
  }
  assert.equal(actions, 0);
  const marketer = await handler(new Request('https://api.example', { method: 'POST', headers: { origin: web }, body: body('marketer') }));
  assert.equal(marketer.status, 200);
  assert.equal(actions, 1);
});

test('the console and owner functions still refuse the marketer web', async () => {
  const { corsHeaders } = await import('../supabase/functions/_shared/admin-set-password.ts');
  const { businessRequestOrigin } = await origins();
  const allowed = businessRequestOrigin(web, production);
  assert.equal(allowed, null);
  assert.notEqual(corsHeaders(allowed || production)['access-control-allow-origin'], web);
});
