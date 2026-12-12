const test = require('node:test');
const assert = require('node:assert/strict');

const settings = () => import('../supabase/functions/_shared/runtime-settings.ts');
const environment = values => ({ get: name => values[name] });

test('only the two exact review origins are accepted by marketer auth in the preview backend', async () => {
  const { PREVIEW_BACKEND, PREVIEW_ORIGIN, SYRIAN_MOBILE_REVIEW_ORIGIN, marketerRequestOriginForAuth, runtimeSettings } = await settings();
  const env = environment({ SUPABASE_URL: PREVIEW_BACKEND, APP_ORIGIN: 'https://untrusted.example' });
  for (const origin of [PREVIEW_ORIGIN, SYRIAN_MOBILE_REVIEW_ORIGIN]) {
    assert.equal(marketerRequestOriginForAuth(origin, env), origin);
  }
  for (const origin of [SYRIAN_MOBILE_REVIEW_ORIGIN + '.attacker.example', SYRIAN_MOBILE_REVIEW_ORIGIN + '/',
    SYRIAN_MOBILE_REVIEW_ORIGIN.replace('https:', 'http:'), SYRIAN_MOBILE_REVIEW_ORIGIN + ':8443',
    'https://another-preview.louay-darweesh.chatgpt.site', 'https://web.nature-care.net',
    'https://dashboard.nature-care.net', 'https://untrusted.example', 'null', '*']) {
    assert.equal(marketerRequestOriginForAuth(origin, env), null, origin);
  }
  assert.equal(runtimeSettings(env).appOrigin, PREVIEW_ORIGIN, 'other preview functions retain their current origin');
  const { businessRequestOrigin, marketerRequestOrigin } = await import('../supabase/functions/_shared/app-origins.ts');
  assert.equal(businessRequestOrigin(SYRIAN_MOBILE_REVIEW_ORIGIN, runtimeSettings(env).appOrigin), null);
  assert.equal(marketerRequestOrigin(SYRIAN_MOBILE_REVIEW_ORIGIN, runtimeSettings(env).appOrigin), null);
});

test('the phone review origin does not expand production or another backend origin policy', async () => {
  const { SYRIAN_MOBILE_REVIEW_ORIGIN, marketerRequestOriginForAuth } = await settings();
  const { BUSINESS_APP_ORIGINS, MARKETER_APP_ORIGINS } = await import('../supabase/functions/_shared/app-origins.ts');
  for (const backend of ['https://production.example.supabase.co', 'https://hhlxiiflagorbnodmhed.supabase.co.attacker.example', undefined]) {
    const env = environment({ SUPABASE_URL: backend, APP_ORIGIN: 'https://naturecare-operations.netlify.app' });
    assert.equal(marketerRequestOriginForAuth(SYRIAN_MOBILE_REVIEW_ORIGIN, env), null);
    for (const origin of [...BUSINESS_APP_ORIGINS, ...MARKETER_APP_ORIGINS]) {
      assert.equal(marketerRequestOriginForAuth(origin, env), origin);
    }
  }
});

test('OTP preflight reflects either permitted preview origin and rejects foreign origins before any RPC', async () => {
  const { PREVIEW_BACKEND, PREVIEW_ORIGIN, SYRIAN_MOBILE_REVIEW_ORIGIN, marketerRequestOriginForAuth } = await settings();
  const { marketerOtpHandler } = await import('../supabase/functions/marketer-otp/handler.ts');
  const { corsHeaders } = await import('../supabase/functions/_shared/admin-set-password.ts');
  const env = environment({ SUPABASE_URL: PREVIEW_BACKEND });
  let calls = 0;
  const handler = marketerOtpHandler({
    rpc: async () => { calls++; throw Error('unexpected RPC'); }, identify: async () => null,
    setPassword: async () => false, send: null, allowedOrigin: origin => marketerRequestOriginForAuth(origin, env),
    clientKey: async () => 'synthetic-client', passwordProblem: () => null, corsHeaders,
  });
  for (const origin of [PREVIEW_ORIGIN, SYRIAN_MOBILE_REVIEW_ORIGIN]) {
    const response = await handler(new Request(PREVIEW_BACKEND + '/functions/v1/marketer-otp', {
      method: 'OPTIONS', headers: { origin },
    }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
  }
  for (const origin of ['https://untrusted.example', SYRIAN_MOBILE_REVIEW_ORIGIN + '.untrusted.example']) {
    const response = await handler(new Request(PREVIEW_BACKEND + '/functions/v1/marketer-otp', {
      method: 'OPTIONS', headers: { origin },
    }));
    assert.equal(response.status, 403);
    assert.notEqual(response.headers.get('access-control-allow-origin'), origin);
    assert.notEqual(response.headers.get('access-control-allow-origin'), '*');
  }
  assert.equal(calls, 0);
});
