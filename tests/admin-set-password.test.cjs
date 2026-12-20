const { test } = require('node:test');
const assert = require('node:assert/strict');

const shared = () => import('../supabase/functions/_shared/admin-set-password.ts');

test('CORS accepts the deployment origin and isolates previews and the original apps', async () => {
  const { corsHeaders, normalizeOrigin, DEFAULT_APP_ORIGIN } = await shared();
  const { businessRequestOrigin } = await import('../supabase/functions/_shared/app-origins.ts');
  const origin = normalizeOrigin('https://naturecare-operations.netlify.app/');
  assert.equal(origin, 'https://naturecare-operations.netlify.app');
  assert.equal(normalizeOrigin(undefined), DEFAULT_APP_ORIGIN);
  assert.equal(normalizeOrigin('   '), DEFAULT_APP_ORIGIN);
  assert.equal(normalizeOrigin('not a url'), DEFAULT_APP_ORIGIN);
  const headers = corsHeaders(origin);
  assert.equal(headers['access-control-allow-origin'], origin);
  assert.notEqual(headers['access-control-allow-origin'], '*');
  assert.equal(headers.vary, 'Origin');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.match(headers['access-control-allow-headers'], /authorization/);
  for (const foreign of ['https://applications.nature-care.net', 'https://captain.nature-care.net', 'https://hhyyw.netlify.app', 'http://naturecare-operations.netlify.app', 'null', 'https://naturecare-operations.netlify.app.example.test',
    'https://naturecare-operations.netlify.app:8443', 'https://naturecare-operations.netlify.app/']) {
    assert.equal(businessRequestOrigin(foreign, origin), null, foreign);
  }
  assert.equal(businessRequestOrigin(origin, origin), origin);
  // The marketer web is trusted only by the marketer functions (tests/marketer-origins.test.cjs).
  assert.equal(businessRequestOrigin('https://web.nature-care.net', origin), null);
  for (const production of ['https://dashboard.nature-care.net', 'https://control.nature-care.net']) {
    assert.equal(businessRequestOrigin(production, origin), production);
    assert.equal(businessRequestOrigin(production + '.attacker.test', origin), null);
    assert.equal(businessRequestOrigin(production, 'https://preview.example.test'), null);
  }
  assert.equal(businessRequestOrigin(null, origin), origin);
  const preview = 'https://preview.example.test';
  assert.equal(businessRequestOrigin(preview, preview), preview);
  assert.equal(businessRequestOrigin(origin, preview), null);
  assert.equal(businessRequestOrigin(preview, origin), null);
});

test('production invitations return to the administrative domain while previews remain isolated', async () => {
  const { adminSetupOrigin } = await import('../supabase/functions/_shared/app-origins.ts');
  assert.equal(adminSetupOrigin('https://naturecare-operations.netlify.app'), 'https://dashboard.nature-care.net');
  assert.equal(adminSetupOrigin('https://control.nature-care.net'), 'https://dashboard.nature-care.net');
  assert.equal(adminSetupOrigin('https://preview.example.test'), 'https://preview.example.test');
});

test('case-insensitive password target lookups retain literal email characters', async () => {
  const { exactEmailPattern } = await shared();
  assert.equal(exactEmailPattern('office_1%reports@example.test'), 'office\\_1\\%reports@example.test');
  assert.equal(exactEmailPattern('staff@example.test'), 'staff@example.test');
});

test('the server requires eight characters and caps the length', async () => {
  const { passwordProblem, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } = await shared();
  assert.equal(MIN_PASSWORD_LENGTH, 8);
  assert.match(passwordProblem('1234567'), /8/);
  assert.equal(passwordProblem('12345678'), null);
  assert.equal(passwordProblem('كلمةمرور'), null); // 8 محارف غير لاتينية
  assert.equal(passwordProblem('        '), null); // المسافات جزء من كلمة المرور ولا تُشذّب
  assert.match(passwordProblem('x'.repeat(MAX_PASSWORD_LENGTH + 1)), new RegExp(String(MAX_PASSWORD_LENGTH)));
  assert.equal(passwordProblem('x'.repeat(MAX_PASSWORD_LENGTH)), null);
});

// The console sets a password through one reserved reset: the database checks who may reset which account and that the
// identity belongs to the target alone, then the password changes, then the reset ends and is audited.
async function passwordFixture({ captain = false, role = 'full', perms = [], owner = true, strong = true, protectedOwner = false,
  existing: exists = true, beginError = null, updateError = null, finishResults = [true] } = {}) {
  const { adminPasswordHandler } = await shared();
  const email = 'staff@example.test', id = 'auth-user-id', actor = 'actor-id', correlation = 'reset-id';
  const captainId = '00000000-0000-4000-8000-000000000915';
  const calls = [], params = [];
  const target = { email, auth_user_id: null };
  let existing = exists ? { id, email } : null;
  let finishes = 0;
  const handler = adminPasswordHandler({
    userClient: () => ({ async rpc(name) {
      if (name === 'my_access') return { data: { role, perms } };
      if (name === 'is_subscription_owner') return { data: owner };
      if (name === 'owner_has_strong_session') return { data: strong };
      throw new Error('unexpected ' + name);
    } }),
    admin: {
      from(table) {
        let field;
        const query = { select() { return query; }, eq(column) { field = column; return query; }, ilike() { return query; },
          async maybeSingle() {
            if (table === 'subscription_owners') return { data: protectedOwner ? { user_id: id } : null };
            if (table === 'captains') return { data: captain && field === 'id' ? target : null };
            return { data: !captain && field === 'email' ? target : null };
          } };
        return query;
      },
      auth: {
        async getUser() { return { data: { user: { id: actor } } }; },
        admin: {
          async getUserById() { return { data: { user: existing } }; },
          async listUsers() { return { data: { users: existing ? [existing] : [] } }; },
          async createUser() { calls.push('create'); existing = { id, email }; return { data: { user: existing } }; },
          async updateUserById(userId) { assert.equal(userId, id); calls.push('update'); params.push(null); return updateError ? { error: updateError } : {}; },
        },
      },
      async rpc(name, args) {
        calls.push(name); params.push(args);
        if (name === 'password_reset_begin') {
          assert.deepEqual(args, { p_actor: actor, p_auth_user: id, p_captain: captain ? captainId : null, p_email: captain ? null : email });
          return beginError ? { error: beginError } : { data: correlation };
        }
        assert.equal(name, 'password_reset_finish');
        assert.equal(args.p_correlation, correlation);
        const linked = finishResults[Math.min(finishes++, finishResults.length - 1)];
        if (args.p_ok && linked) target.auth_user_id = id;
        return { data: args.p_ok ? linked : true };
      },
    },
  });
  return { calls, params, request: () => handler(new Request('https://api.example.test', {
    method: 'POST', headers: { authorization: 'Bearer fixture', origin: 'https://naturecare-operations.netlify.app' },
    body: JSON.stringify(captain ? { captain_id: captainId, password: 'test password' } : { email, password: 'test password' }),
  })) };
}

test('only the owner with a second factor sets an administrator password, never the owner account', async () => {
  for (const [options, status, code] of [[{ owner: false }, 403], [{ strong: false }, 403, 'OWNER_MFA_REQUIRED'], [{ protectedOwner: true }, 403],
    [{ role: 'staff', perms: ['console:staff:write'], owner: false }, 403]]) {
    const fixture = await passwordFixture(options);
    const response = await fixture.request();
    assert.equal(response.status, status, JSON.stringify(options));
    if (code) assert.equal((await response.json()).code, code);
    assert.deepEqual(fixture.calls, [], JSON.stringify(options));
  }
  const allowed = await passwordFixture();
  assert.equal((await allowed.request()).status, 200);
  assert.deepEqual(allowed.calls, ['password_reset_begin', 'update', 'password_reset_finish']);
  assert.deepEqual(allowed.params[2], { p_correlation: 'reset-id', p_ok: true });
});

test('a captain password is reset by an administrator who may manage staff', async () => {
  for (const [options, status] of [[{ role: 'staff', perms: ['console:orders:read'], owner: false }, 403],
    [{ role: 'staff', perms: ['console:staff:write'], owner: false }, 200], [{ role: 'full', owner: false }, 200]]) {
    const fixture = await passwordFixture({ captain: true, ...options });
    assert.equal((await fixture.request()).status, status, JSON.stringify(options));
  }
});

test('a password reset never changes the password of an identity the database does not reserve for it', async () => {
  for (const captain of [false, true]) {
    for (const [code, status] of [['PT409', 409], ['PT403', 403], ['XX000', 503]]) {
      const fixture = await passwordFixture({ captain, owner: !captain, beginError: { code, message: 'refused' } });
      assert.equal((await fixture.request()).status, status, `${code} captain=${captain}`);
      assert.deepEqual(fixture.calls, ['password_reset_begin'], `${code} captain=${captain}`);
    }
  }
});

test('a failed password change ends the reservation as failed', async () => {
  const fixture = await passwordFixture({ captain: true, updateError: { message: 'auth down' } });
  assert.equal((await fixture.request()).status, 503);
  assert.deepEqual(fixture.calls, ['password_reset_begin', 'update', 'password_reset_finish']);
  assert.deepEqual(fixture.params[2], { p_correlation: 'reset-id', p_ok: false });
});

// Characterization: keeps the console's existing pending-binding recovery under the reserved reset.
test('password provisioning reports pending binding and a retry uses the existing identity', async () => {
  const fixture = await passwordFixture({ existing: false, finishResults: [false, true] });
  const pending = await fixture.request();
  assert.equal(pending.status, 503);
  assert.equal((await pending.json()).code, 'IDENTITY_BIND_PENDING');
  const retried = await fixture.request();
  assert.equal(retried.status, 200);
  assert.deepEqual(await retried.json(), { ok: true, created: false });
  assert.deepEqual(fixture.calls, ['create', 'password_reset_begin', 'password_reset_finish', 'password_reset_begin', 'update', 'password_reset_finish']);
});
