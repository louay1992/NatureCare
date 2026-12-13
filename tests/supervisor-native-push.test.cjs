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
