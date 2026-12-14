const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generateKeyPairSync } = require('node:crypto');

const id = '00112233-4455-4677-8899-aabbccddeeff';

test('supervisor registration binds the JWT owner, denies marketer web and never exposes a token', async () => {
  const { nativeDeviceHandler } = await import('../supabase/functions/_shared/native-device.ts');
  let action;
  const handler = nativeDeviceHandler({
    authenticate: async (jwt, scope) => jwt === 'active' && scope === 'supervisor'
      ? { userId: 'owner', captainId: null, email: null } : null,
    action: async params => {
      action = params;
      return { data: { saved: true, binding_id: 'binding', account_id: params.p_user, fcm_token: 'private' } };
    },
  });
  const bind = (jwt, origin) => handler(new Request('https://test.invalid', {
    method: 'POST', headers: { authorization: 'Bearer ' + jwt, ...(origin ? { origin } : {}) },
    body: JSON.stringify({ app_scope: 'supervisor', action: 'bind', installation_id: id,
      secret: 'b'.repeat(64), user_id: 'other', fcm_token: 't'.repeat(100) }),
  }));
  assert.equal((await bind('active', 'https://web.nature-care.net')).status, 403);
  assert.equal((await bind('other')).status, 403);
  assert.equal(action, undefined);
  const response = await bind('active');
  assert.equal(response.status, 200);
  assert.equal(action.p_scope, 'supervisor');
  assert.equal(action.p_user, 'owner');
  assert.equal(action.p_captain, null);
  assert.equal(action.p_email, null);
  assert.deepEqual(await response.json(), { ok: true, saved: true, binding_id: 'binding', account_id: 'owner' });
});

test('supervisor FCM is data-only, scoped to the installed package and binding, with private notes opt-in', async () => {
  const { createFcmSender, notificationUrl, packageFor } = await import('../supabase/functions/_shared/fcm.ts');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let message;
  const send = createFcmSender({ project_id: 'p', client_email: 'e@e', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) },
    async (url, opts) => {
      if (url.includes('oauth2')) return Response.json({ access_token: 'token' });
      message = JSON.parse(opts.body).message;
      return Response.json({ name: 'messages/1' });
    });
  const device = { fcm_token: 'token', binding_id: 'binding', app_scope: 'supervisor' };
  const tracking = { id, status: 'other', revision: 3, status_note: 'private note' };
  for (const live_tracking of [false, true]) {
    await send({ ...device, live_tracking }, { order_id: id, title: 'تحديث', body: 'طلبكِ', tracking });
    assert.equal(message.android.restricted_package_name, 'net.naturecare.supervisor');
    assert.equal(message.android.ttl, '3600s');
    assert.equal(message.android.notification, undefined);
    assert.equal(message.notification, undefined);
    assert.equal(message.data.app_scope, 'supervisor');
    assert.equal(message.data.binding_id, 'binding');
    assert.equal(message.data.kind, live_tracking ? 'order_tracking' : undefined);
    assert.ok(message.data.url.includes('order=' + id));
    assert.doesNotMatch(JSON.stringify(message), /private note/);
  }
  assert.equal(packageFor('marketer'), 'net.naturecare.marketer');
  assert.equal(packageFor('supervisor', true), 'net.naturecare.supervisor.preview');
  assert.ok(notificationUrl('supervisor', { pickup_id: id }).includes('pickup=' + id));
  assert.equal(notificationUrl('supervisor', { url: 'https://unrelated.test/marketer.html?order=' + id }), '/marketer.html?notification=1');
});

test('send-push keeps supervisor web and phone independent with no fallback to another role', async () => {
  // Execute the deployed handler, with the Deno imports injected locally. No network or credentials.
  const source = require('node:fs').readFileSync(require.resolve('../supabase/functions/send-push/index.ts'), 'utf8');
  const code = require('node:module').stripTypeScriptTypes(source.replace(/^import .+$/gm, ''));
  const rpc = [], sent = [], web = [];
  let handler, missing = false, missingWeb = false;
  const db = {
    from: table => {
      assert.equal(table, 'push_config');
      return { select: () => ({ data: ['vapid_public', 'vapid_private', 'push_secret'].map(key => ({ key, value: 'local' })) }) };
    },
    rpc: async (name, args) => {
      rpc.push(name);
      assert.equal(args.p_user, id);
      if (name === 'supervisor_tracking_push_targets') return missing ? { error: { code: 'PGRST202' } }
        : { data: [{ app_scope: 'supervisor' }, { app_scope: 'marketer' }] };
      if (name === 'supervisor_web_push_targets') return missingWeb ? { error: { code: 'PGRST202' } }
        : { data: [{ binding_id: 'web-binding' }] };
      if (name === 'marketer_live_order_snapshot') return { data: { revision: 2 } };
      if (name === 'marketer_tracking_push_targets' || name === 'marketer_web_push_targets') return { data: [] };
      assert.fail('unexpected delivery target ' + name);
    },
  };
  require('node:vm').runInNewContext(code, {
    Response, Request, Deno: { env: { get: () => 'local' } }, fetch: () => assert.fail('unexpected network request'),
    createClient: () => db, runtimeSettings: () => ({}), parseFcmAccount: () => ({}), vapidSubject: () => 'local',
    createFcmSender: () => async (device, payload) => { sent.push({ device, payload }); return { ok: true }; },
    sendMarketerWebPush: (targets, payload, deps, scope) => {
      web.push({ scope, targets, payload });
      return { sent: targets.length };
    },
    serveWithDiagnostics: (name, fn) => { assert.equal(name, 'send-push'); handler = fn; },
  });
  const push = (target, secret = 'local') => handler(new Request('https://test.invalid', {
    method: 'POST', headers: { 'x-push-secret': secret },
    body: JSON.stringify({ title: 'test', body: 'test', ...target }),
  }));
  assert.equal((await push({ supervisor_user: id }, 'bad')).status, 403);
  assert.equal((await push({ supervisor_user: id, marketer_user: id })).status, 400);
  assert.equal((await push({ supervisor_user: id, admins: true })).status, 400);
  assert.deepEqual(rpc, []);
  const delivered = await (await push({ supervisor_user: id, order_id: id })).json();
  assert.equal(delivered.fcm_sent, 1);
  assert.equal(delivered.fcm_failed, 1);
  assert.equal(sent[0].device.app_scope, 'supervisor');
  assert.equal(sent[0].payload.tracking.revision, 2);
  assert.equal(delivered.sent, 1);
  assert.equal(web[0].scope, 'supervisor');
  assert.equal(web[0].targets[0].binding_id, 'web-binding');
  assert.equal(web[0].payload.tracking, undefined);
  assert.deepEqual(rpc.splice(0), ['supervisor_tracking_push_targets', 'marketer_live_order_snapshot', 'supervisor_web_push_targets']);
  missing = true;
  const absent = await (await push({ supervisor_user: id })).json();
  assert.equal(absent.native_error, 'NATIVE_MIGRATION_REQUIRED');
  assert.equal(absent.sent, 1);
  assert.deepEqual(rpc.splice(0), ['supervisor_tracking_push_targets', 'supervisor_web_push_targets']);
  missing = false;
  missingWeb = true;
  const nativeOnly = await (await push({ supervisor_user: id })).json();
  assert.equal(nativeOnly.fcm_sent, 1);
  assert.equal(nativeOnly.web_error, 'WEB_TARGETING_UNAVAILABLE');
  assert.deepEqual(rpc.splice(0), ['supervisor_tracking_push_targets', 'supervisor_web_push_targets']);
  assert.equal(web.length, 2);
  await push({ marketer_user: id });
  assert.deepEqual(rpc, ['marketer_tracking_push_targets', 'marketer_web_push_targets']);
});
