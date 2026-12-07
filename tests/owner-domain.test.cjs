const assert = require('node:assert/strict');
const { test } = require('node:test');

test('owner account functions allow the new origin without granting anonymous access', async () => {
  const { createOwnerInviteHandler } = await import('../supabase/functions/_shared/owner-invite-admin.ts');
  const { createOwnerAccountHandler } = await import('../supabase/functions/_shared/owner-manage-admin.ts');
  const allowedOrigin = 'https://naturecare-operations.netlify.app';
  const invite = createOwnerInviteHandler({ allowedOrigin });
  const manage = createOwnerAccountHandler({ allowedOrigin, invite });
  for (const handler of [invite, manage]) {
    for (const origin of ['https://naturecare-operations.netlify.app', 'https://control.nature-care.net', 'https://dashboard.nature-care.net']) {
    const options = await handler(new Request(origin, { method: 'OPTIONS', headers: { origin } }));
    assert.equal(options.headers.get('access-control-allow-origin'), origin);
    assert.equal((await handler(new Request(origin, { method: 'POST', headers: { origin } }))).status, 401);
    assert.equal((await handler(new Request(origin, { method: 'OPTIONS', headers: { origin: 'https://other.example' } }))).status, 403);
    }
    // captain.nature-care.net belongs to another project (owner, 7 December 2026): never a trusted origin here.
    const foreign = 'https://captain.nature-care.net';
    assert.equal((await handler(new Request(foreign, { method: 'OPTIONS', headers: { origin: foreign } }))).status, 403);
  }
});
