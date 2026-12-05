const assert = require('node:assert/strict');
const test = require('node:test');
const { company, id } = require('./goals-fixture.cjs');
const { claims, seedAccount, userId } = require('./database-fixture.cjs');

async function partners(prefix) {
  const c = await company(prefix);
  const { db, raw } = c;
  const key = (() => { let n = 7100; return () => id(n++); })();
  const person = async email => { await db.exec('reset role'); await seedAccount(db, email); return { email, uid: userId(email) }; };
  const by = async (user, sql, args, options) => {
    await db.exec('reset role;set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)", [claims(user.email, user.uid, options)]);
    return Object.values((await db.query(sql, args)).rows[0])[0];
  };
  const service = async (sql, args) => {
    await db.exec('reset role;set role service_role');
    return Object.values((await db.query(sql, args)).rows[0])[0];
  };
  const owner = (action, payload = {}, request = key()) =>
    c.call('admin', 'select ads_partner_owner($1,$2::jsonb,$3)', [action, JSON.stringify(payload), request]);
  const ownerWorkspace = () => c.call('admin', 'select ads_partner_owner_workspace()');
  await raw('insert into public.subscription_owners(user_id) values($1)', [c.who('admin').uid]);
  return { ...c, key, person, by, service, owner, ownerWorkspace };
}

test('the owner invites a partner representative and receives the link token once, never stored', async () => {
  const p = await partners('pinv');
  try {
    const result = await p.owner('invite', { partner_name: 'وكالة الضياء للإعلان', email: 'Rep@Diaa.Example' });
    assert.match(result.invite.token, /^[0-9a-f]{64}$/);
    assert.equal(result.invite.email, 'rep@diaa.example');
    const hours = (new Date(result.invite.expires_at) - Date.now()) / 36e5;
    assert.ok(hours > 47 && hours <= 48);
    const listed = (await p.ownerWorkspace()).invites.find(i => i.id === result.invite.id);
    assert.deepEqual([listed.status, listed.partner_name, listed.email], ['pending', 'وكالة الضياء للإعلان', 'rep@diaa.example']);
    assert.equal(JSON.stringify(await p.ownerWorkspace()).includes(result.invite.token), false);
    assert.equal(await p.count('select count(*) n from naturecare_private.ads_partner_invites where token_hash = $1',
      [require('node:crypto').createHash('sha256').update(result.invite.token).digest('hex')]), 1);
  } finally { await p.db.close(); }
});

test('only the subscription owner manages partners: a full admin and an ads staff account are refused', async () => {
  const p = await partners('pown');
  try {
    const admin = await p.person('pown-full@test'), staff = await p.person('pown-ops@test');
    await p.raw('insert into public.admins(email, auth_user_id) values($1,$2)', [admin.email, admin.uid]);
    await p.raw("insert into public.admins(email, auth_user_id, perms) values($1,$2,'{ads_operations,ads_finance}')", [staff.email, staff.uid]);
    for (const user of [admin, staff]) {
      await assert.rejects(p.by(user, "select ads_partner_owner('invite',$1::jsonb,$2)",
        [JSON.stringify({ partner_name: 'وكالة', email: 'x@y.example' }), p.key()]), /لمالك النظام فقط/);
      await assert.rejects(p.by(user, 'select ads_partner_owner_workspace()'), /لمالك النظام فقط/);
    }
  } finally { await p.db.close(); }
});

test('a partner invite needs the owner\'s strong session', async () => {
  const p = await partners('pmfa');
  try {
    await assert.rejects(p.by(p.who('admin'), "select ads_partner_owner('invite',$1::jsonb,$2)",
      [JSON.stringify({ partner_name: 'وكالة النور', email: 'rep@noor.example' }), p.key()], { aal: 'aal1' }), /التحقق الثنائي/);
    assert.equal(await p.count('select count(*) n from naturecare_private.ads_partner_invites'), 0);
  } finally { await p.db.close(); }
});

test('a partner invite refuses an email already used by a NatureCare account or another agency\'s invite', async () => {
  const p = await partners('pmail');
  try {
    const admin = await p.person('pmail-full@test');
    await p.raw('insert into public.admins(email, auth_user_id) values($1,$2)', [admin.email, admin.uid]);
    await p.marketer('Mira', id(20), id(120), 'Mira', '0900000401', p.teams.A, 'sup');
    await p.raw("insert into public.subscription_admin_invites(email, approved_by) values('pmail-invited@test.example',$1)", [p.who('admin').uid]);
    for (const email of [p.who('admin').email, admin.email, p.emails.cap1, p.who('Mira').email, p.emails.sup, 'pmail-invited@test.example']) {
      await assert.rejects(p.owner('invite', { partner_name: 'وكالة المدى', email }), /مرتبط بحساب في NatureCare/);
    }
    await p.owner('invite', { partner_name: 'وكالة المدى', email: 'rep@mada.example' });
    await assert.rejects(p.owner('invite', { partner_name: 'وكالة الأفق', email: 'REP@mada.example' }), /دعوة لجهة أخرى/);
    assert.deepEqual((await p.ownerWorkspace()).partners.map(x => x.name), ['وكالة المدى']);
  } finally { await p.db.close(); }
});

test('a second representative joins an existing agency; a repeated name or a pending email is sent back to reissue', async () => {
  const p = await partners('pjoin');
  try {
    const first = await p.owner('invite', { partner_name: 'وكالة المدى', email: 'one@mada.example' });
    const second = await p.owner('invite', { partner_id: first.invite.partner_id, email: 'two@mada.example' });
    assert.equal(second.invite.partner_id, first.invite.partner_id);
    await assert.rejects(p.owner('invite', { partner_name: 'وكالة المدى', email: 'three@mada.example' }), /جهة بهذا الاسم موجودة/);
    await assert.rejects(p.owner('invite', { partner_id: first.invite.partner_id, email: 'one@mada.example' }), /أعد إصدارها/);
    await assert.rejects(p.owner('invite', { partner_id: id(9999), email: 'four@mada.example' }), /الجهة غير موجودة/);
    assert.equal((await p.ownerWorkspace()).partners.length, 1);
  } finally { await p.db.close(); }
});

const hash = token => require('node:crypto').createHash('sha256').update(token).digest('hex');

test('the invite link opens on the server with the agency name and a masked email, and nothing for an unknown link', async () => {
  const p = await partners('popen');
  try {
    const { invite } = await p.owner('invite', { partner_name: 'وكالة الضياء', email: 'representative@diaa.example' });
    const opened = await p.service('select ads_partner_invite_open($1)', [hash(invite.token)]);
    assert.deepEqual([opened.status, opened.partner_name, opened.email_hint], ['pending', 'وكالة الضياء', 're••••••••••••@diaa.example']);
    assert.equal(opened.email, undefined);
    assert.equal((await p.service('select ads_partner_invite_open($1)', ['0'.repeat(64)])).status, 'not_found');
    await assert.rejects(p.call('admin', 'select ads_partner_invite_open($1)', [hash(invite.token)]), /permission denied/);
  } finally { await p.db.close(); }
});

test('the owner reissues an expired or pending invite with a fresh link and revokes a pending one', async () => {
  const p = await partners('preissue');
  try {
    const { invite } = await p.owner('invite', { partner_name: 'وكالة الضياء', email: 'rep@diaa.example' });
    await p.raw("update naturecare_private.ads_partner_invites set expires_at = now() - interval '1 minute' where id = $1", [invite.id]);
    assert.equal((await p.service('select ads_partner_invite_open($1)', [hash(invite.token)])).status, 'expired');
    const fresh = (await p.owner('reissue', { invite_id: invite.id })).invite;
    assert.notEqual(fresh.token, invite.token);
    assert.deepEqual([fresh.status, fresh.partner_id, fresh.email], ['pending', invite.partner_id, invite.email]);
    assert.equal((await p.service('select ads_partner_invite_open($1)', [hash(invite.token)])).status, 'replaced');
    await p.owner('revoke_invite', { invite_id: fresh.id });
    assert.equal((await p.service('select ads_partner_invite_open($1)', [hash(fresh.token)])).status, 'revoked');
    await assert.rejects(p.owner('revoke_invite', { invite_id: fresh.id }), /لا يمكن إلغاء هذه الدعوة/);
  } finally { await p.db.close(); }
});

test('the link asks for a verification email to the invited address only, at most once a minute, while the invite is open', async () => {
  const p = await partners('psend');
  try {
    const { invite } = await p.owner('invite', { partner_name: 'وكالة الضياء', email: 'rep@diaa.example' });
    const sent = await p.service('select ads_partner_invite_send($1)', [hash(invite.token)]);
    assert.deepEqual([sent.invite_id, sent.email, sent.existing_user], [invite.id, 'rep@diaa.example', false]);
    await assert.rejects(p.service('select ads_partner_invite_send($1)', [hash(invite.token)]), /انتظر دقيقة/);
    assert.equal(await p.service('select ads_partner_invite_sent($1,true,$2)', [invite.id, id(7999)]), true);
    await p.raw("update naturecare_private.ads_partner_invites set verification_requested_at = now() - interval '2 minutes' where id = $1", [invite.id]);
    assert.equal((await p.service('select ads_partner_invite_send($1)', [hash(invite.token)])).invite_id, invite.id);
    await p.owner('revoke_invite', { invite_id: invite.id });
    await assert.rejects(p.service('select ads_partner_invite_send($1)', [hash(invite.token)]), /الدعوة لم تعد صالحة/);
  } finally { await p.db.close(); }
});

async function invited(p, prefix, partner = { partner_name: 'وكالة الضياء' }, email = `rep@${prefix}.example`) {
  const { invite } = await p.owner('invite', { ...partner, email });
  await p.service('select ads_partner_invite_send($1)', [hash(invite.token)]);
  await p.raw("select 1");
  const rep = await p.person(email);
  await p.service('select ads_partner_invite_sent($1,true,$2)', [invite.id, rep.uid]);
  const mailbox = { method: 'invite', timestamp: Math.floor(Date.now() / 1000) + 1 };
  return { invite, rep, mailbox };
}

test('partner setup opens only for a session that proves the invited mailbox after the latest verification email', async () => {
  const p = await partners('paccess');
  try {
    const { rep, mailbox } = await invited(p, 'paccess');
    assert.deepEqual(await p.by(rep, 'select ads_partner_setup_access()'), { allowed: false });
    const open = await p.by(rep, 'select ads_partner_setup_access()', [], mailbox);
    assert.deepEqual([open.allowed, open.partner_name, open.email], [true, 'وكالة الضياء', 'rep@paccess.example']);
    await p.raw('select 1');
    const stranger = await p.person('someone@paccess.example');
    assert.deepEqual(await p.by(stranger, 'select ads_partner_setup_access()', [], mailbox), { allowed: false });
  } finally { await p.db.close(); }
});

test('completing partner setup needs a new password, makes the representative a member of the agency, and uses the invite once', async () => {
  const p = await partners('pdone');
  try {
    const { invite, rep, mailbox } = await invited(p, 'pdone');
    await p.by(rep, 'select ads_partner_setup_access()', [], mailbox);
    await assert.rejects(p.by(rep, 'select ads_partner_complete_setup()', [], mailbox), /عيّن كلمة المرور/);
    await p.raw("update auth.users set encrypted_password = 'new-password-hash' where id = $1", [rep.uid]);
    const done = await p.by(rep, 'select ads_partner_complete_setup()', [], mailbox);
    assert.deepEqual([done.active, done.partner.id, done.partner.name], [true, invite.partner_id, 'وكالة الضياء']);
    assert.equal((await p.service('select ads_partner_invite_open($1)', [hash(invite.token)])).status, 'accepted');
    await assert.rejects(p.by(rep, 'select ads_partner_complete_setup()', [], mailbox), /لا توجد دعوة صالحة/);
    const members = (await p.ownerWorkspace()).members;
    assert.deepEqual(members.map(m => [m.email, m.partner_id, m.status]), [['rep@pdone.example', invite.partner_id, 'active']]);
  } finally { await p.db.close(); }
});

async function representative(p, prefix, partner, email) {
  const { invite, rep, mailbox } = await invited(p, prefix, partner, email);
  await p.by(rep, 'select ads_partner_setup_access()', [], mailbox);
  await p.raw("update auth.users set encrypted_password = 'set-by-' || id::text where id = $1", [rep.uid]);
  await p.by(rep, 'select ads_partner_complete_setup()', [], mailbox);
  return { ...rep, partner_id: invite.partner_id, invite };
}

test('a representative reaches only the partner space: no admin, member, product or owner data', async () => {
  const p = await partners('pscope');
  try {
    const rep = await representative(p, 'pscope');
    const access = await p.by(rep, 'select ads_partner_access()');
    assert.deepEqual([access.partner.id, access.partner.name, access.partner.status, access.member.status],
      [rep.partner_id, 'وكالة الضياء', 'active', 'active']);
    assert.equal((await p.by(rep, 'select my_access()')).role, 'none');
    assert.equal(await p.by(rep, 'select count(*)::int from public.products'), 0);
    await assert.rejects(p.by(rep, 'select ads_admin_workspace()'));
    await assert.rejects(p.by(rep, 'select ads_member_workspace()'));
    await assert.rejects(p.by(rep, 'select ads_partner_owner_workspace()'), /لمالك النظام فقط/);
    assert.equal(await p.by(p.who('admin'), 'select ads_partner_access()'), null);
  } finally { await p.db.close(); }
});

test('the partner space answers only an active representative of an active agency, and the owner suspends, restores or revokes at once', async () => {
  const p = await partners('psusp');
  try {
    const rep = await representative(p, 'psusp');
    const space = () => p.by(rep, 'select ads_partner_workspace()');
    assert.deepEqual([(await space()).partner.id, (await space()).accounts], [rep.partner_id, []]);
    await p.owner('suspend_member', { user_id: rep.uid });
    await assert.rejects(space(), /عُلّق دخولك/);
    assert.equal((await p.by(rep, 'select ads_partner_access()')).member.status, 'suspended');
    await p.owner('restore_member', { user_id: rep.uid });
    assert.equal((await space()).partner.status, 'active');
    await p.owner('suspend_partner', { partner_id: rep.partner_id });
    await assert.rejects(space(), /عُلّقت الجهة/);
    await p.owner('restore_partner', { partner_id: rep.partner_id });
    await p.owner('revoke_member', { user_id: rep.uid });
    await assert.rejects(space(), /انتهت عضويتك/);
    await assert.rejects(p.owner('restore_member', { user_id: rep.uid }), /أُلغيت عضويته/);
  } finally { await p.db.close(); }
});

test('a revoked representative invited again completes setup and becomes active again; a suspended one stays refused', async () => {
  const p = await partners('prejoin');
  try {
    const rep = await representative(p, 'prejoin');
    const other = await representative(p, 'prejoin2', { partner_id: rep.partner_id }, 'rep2@prejoin.example');
    await p.owner('revoke_member', { user_id: rep.uid });
    await p.owner('suspend_member', { user_id: other.uid });
    // The owner invites the same address again; the existing auth account proves the mailbox again and sets a new password.
    const again = async who => {
      const { invite } = await p.owner('invite', { partner_id: rep.partner_id, email: who.email });
      await p.service('select ads_partner_invite_send($1)', [hash(invite.token)]);
      await p.service('select ads_partner_invite_sent($1,true,$2)', [invite.id, who.uid]);
      const mailbox = { method: 'invite', timestamp: Math.floor(Date.now() / 1000) + 1 };
      assert.equal((await p.by(who, 'select ads_partner_setup_access()', [], mailbox)).allowed, true);
      await p.raw("update auth.users set encrypted_password = 'reset-' || gen_random_uuid()::text where id = $1", [who.uid]);
      return { invite, run: () => p.by(who, 'select ads_partner_complete_setup()', [], mailbox) };
    };
    const back = await again(rep);
    const done = await back.run();
    assert.deepEqual([done.active, done.partner.id], [true, rep.partner_id]);
    assert.equal((await p.service('select ads_partner_invite_open($1)', [hash(back.invite.token)])).status, 'accepted');
    assert.equal((await p.by(rep, 'select ads_partner_workspace()')).partner.id, rep.partner_id);
    const member = (await p.ownerWorkspace()).members.find(m => m.user_id === rep.uid);
    assert.equal(member.status, 'active');
    const held = await again(other);
    await assert.rejects(held.run(), /مرتبط بجهة أو حساب آخر/);
    assert.equal((await p.ownerWorkspace()).members.find(m => m.user_id === other.uid).status, 'suspended');
  } finally { await p.db.close(); }
});

const origin = 'https://dashboard.nature-care.net';

test('a Meta connect attempt is bound to the representative, the agency, the environment and the return address, and is claimed once', async () => {
  const p = await partners('pclaim');
  try {
    const rep = await representative(p, 'pclaim');
    const state = 'a'.repeat(64);
    const begun = await p.service('select ads_partner_connect_begin($1,$2,$3,$4)', [rep.uid, hash(state), origin, 'production']);
    const claimed = await p.service('select ads_partner_connect_claim($1)', [hash(state)]);
    assert.deepEqual([claimed.attempt_id, claimed.partner_id, claimed.return_origin, claimed.environment],
      [begun.attempt_id, rep.partner_id, origin, 'production']);
    assert.equal(await p.service('select ads_partner_connect_claim($1)', [hash(state)]), null);
    assert.equal(await p.service('select ads_meta_claim($1)', [hash(state)]), null);
    const late = 'b'.repeat(64);
    await p.service('select ads_partner_connect_begin($1,$2,$3,$4)', [rep.uid, hash(late), origin, 'production']);
    await p.raw("update naturecare_private.ads_partner_connect_attempts set expires_at = now() - interval '1 second' where state_hash = $1", [hash(late)]);
    assert.equal(await p.service('select ads_partner_connect_claim($1)', [hash(late)]), null);
    const stranger = await p.person('nobody@pclaim.example');
    await assert.rejects(p.service('select ads_partner_connect_begin($1,$2,$3,$4)', [stranger.uid, hash('c'.repeat(64)), origin, 'production']), /لممثلي وسطاء التمويل/);
  } finally { await p.db.close(); }
});

const vault = p => p.db.exec(`reset role; create schema if not exists vault;
  create table if not exists vault.secrets(id uuid primary key default gen_random_uuid(), name text, description text, secret text);
  create or replace function vault.create_secret(new_secret text, new_name text default null, new_description text default '')
    returns uuid language sql as $$ insert into vault.secrets(secret, name, description) values (new_secret, new_name, new_description) returning id $$;
  create or replace view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets`);
const metaAssets = {
  businesses: [{ id: '880000000001', name: 'Diaa Business' }],
  accounts: [
    { business_id: '880000000001', business_name: 'Diaa Business', account_id: '990000000001', name: 'Diaa Main', currency: 'USD',
      timezone_name: 'Asia/Damascus', account_status: 1, disable_reason: 0, access: 'advertise', billing: 'ready' },
    { business_id: '880000000001', business_name: 'Diaa Business', account_id: '990000000002', name: 'Diaa Reports', currency: 'USD',
      timezone_name: 'Asia/Damascus', account_status: 1, disable_reason: 0, access: 'read_only', billing: 'unknown' }],
};
const grant = { token: 'EAAG' + 'x'.repeat(60), token_type: 'system_user', meta_user_id: '770000000001',
  scopes: ['ads_management', 'ads_read', 'business_management'], expires_at: null };

async function connected(p, rep, state = 'd'.repeat(64)) {
  await vault(p);
  const { attempt_id } = await p.service('select ads_partner_connect_begin($1,$2,$3,$4)', [rep.uid, hash(state), origin, 'production']);
  await p.service('select ads_partner_connect_claim($1)', [hash(state)]);
  await p.service('select ads_partner_connect_finish($1,$2,$3::jsonb,$4::jsonb)', [attempt_id, 'ready', JSON.stringify(metaAssets), JSON.stringify(grant)]);
  return attempt_id;
}

test('a finished Meta login shows the agency the businesses and ad accounts Meta proved, and keeps the token in the vault only', async () => {
  const p = await partners('pfinish');
  try {
    const rep = await representative(p, 'pfinish');
    const attempt = await connected(p, rep);
    const space = await p.by(rep, 'select ads_partner_workspace()');
    assert.deepEqual([space.attempt.id, space.attempt.status], [attempt, 'ready']);
    assert.deepEqual(space.attempt.assets.accounts.map(a => [a.account_id, a.access, a.billing]),
      [['990000000001', 'advertise', 'ready'], ['990000000002', 'read_only', 'unknown']]);
    assert.equal(JSON.stringify(space).includes(grant.token), false);
    assert.equal(await p.count('select count(*) n from vault.secrets where secret = $1', [grant.token]), 1);
    assert.equal(await p.service('select ads_partner_connect_finish($1,$2,$3::jsonb,$4::jsonb)',
      [attempt, 'ready', JSON.stringify(metaAssets), JSON.stringify(grant)]), false);
    assert.equal(await p.count('select count(*) n from vault.secrets'), 1);
  } finally { await p.db.close(); }
});

const pick = (p, rep, attempt, account_id, business_id = '880000000001', request = p.key()) =>
  p.by(rep, "select ads_partner_action('select_account',$1::jsonb,$2)", [JSON.stringify({ attempt_id: attempt, business_id, account_id }), request]);

test('the agency saves an ad account only from what Meta proved, as awaiting NatureCare review, and a read-only one as needing action', async () => {
  const p = await partners('ppick');
  try {
    const rep = await representative(p, 'ppick');
    const attempt = await connected(p, rep);
    const chosen = (await pick(p, rep, attempt, '990000000001')).accounts.find(a => a.account_id === '990000000001');
    assert.deepEqual([chosen.status, chosen.business_id, chosen.currency, chosen.access, chosen.check_ok],
      ['pending_review', '880000000001', 'USD', 'advertise', true]);
    const reading = (await pick(p, rep, attempt, '990000000002')).accounts.find(a => a.account_id === '990000000002');
    assert.equal(reading.status, 'pending_action');
    assert.match(reading.status_reason, /للقراءة فقط/);
    await assert.rejects(pick(p, rep, attempt, '990000000099'), /اختر حسابًا من القائمة التي أثبتتها Meta/);
    await assert.rejects(pick(p, rep, attempt, '990000000001', '880000000009'), /اختر حسابًا من القائمة التي أثبتتها Meta/);
  } finally { await p.db.close(); }
});

test('two agencies stay apart: neither sees nor uses the other\'s accounts or attempts, and one ad account belongs to one agency', async () => {
  const p = await partners('ptwo');
  try {
    const a = await representative(p, 'ptwo', { partner_name: 'وكالة الضياء' }, 'rep@diaa.example');
    const b = await representative(p, 'ptwo', { partner_name: 'وكالة النور' }, 'rep@noor.example');
    const fromA = await connected(p, a, 'e'.repeat(64));
    await pick(p, a, fromA, '990000000001');
    assert.deepEqual((await p.by(b, 'select ads_partner_workspace()')).accounts, []);
    assert.equal((await p.by(b, 'select ads_partner_workspace()')).attempt, null);
    await assert.rejects(pick(p, b, fromA, '990000000001'), /انتهت صلاحية نتيجة الربط/);
    const fromB = await connected(p, b, 'f'.repeat(64));
    await assert.rejects(pick(p, b, fromB, '990000000001'), /مرتبط بجهة أخرى/);
    const mine = (await pick(p, b, fromB, '990000000002')).accounts;
    assert.deepEqual(mine.map(x => [x.partner_id, x.account_id]), [[b.partner_id, '990000000002']]);
  } finally { await p.db.close(); }
});

test('the owner approves a linked account only after a fresh check, and a rejection carries a reason the agency can follow', async () => {
  const p = await partners('preview');
  try {
    const rep = await representative(p, 'preview');
    const attempt = await connected(p, rep);
    const account = (await pick(p, rep, attempt, '990000000001')).accounts[0];
    const listed = (await p.ownerWorkspace()).accounts.find(a => a.id === account.id);
    assert.deepEqual([listed.partner_name, listed.status, listed.updated_by_email], ['وكالة الضياء', 'pending_review', 'rep@preview.example']);
    await p.raw("update naturecare_private.ads_partner_accounts set checked_at = now() - interval '16 minutes' where id = $1", [account.id]);
    await assert.rejects(p.owner('account_approve', { account: account.id }), /أعد التحقق من الحساب أولًا/);
    await p.raw('update naturecare_private.ads_partner_accounts set checked_at = now() where id = $1', [account.id]);
    const approved = (await p.owner('account_approve', { account: account.id })).accounts.find(a => a.id === account.id);
    assert.deepEqual([approved.status, approved.updated_by_email], ['approved', p.who('admin').email]);
    await assert.rejects(p.owner('account_reject', { account: account.id, reason: '' }), /اكتب سبب الرفض/);
    const rejected = (await p.owner('account_reject', { account: account.id, reason: 'الحساب لا يطابق عقد الجهة' })).accounts[0];
    assert.deepEqual([rejected.status, rejected.status_reason], ['rejected', 'الحساب لا يطابق عقد الجهة']);
    assert.equal((await p.by(rep, 'select ads_partner_workspace()')).accounts[0].status_reason, 'الحساب لا يطابق عقد الجهة');
  } finally { await p.db.close(); }
});

const facts = (extra = {}) => ({ account_status: 1, disable_reason: 0, access: 'advertise', billing: 'ready', currency: 'USD',
  business_id: '880000000001', name: 'Diaa Main', timezone_name: 'Asia/Damascus', ...extra });

test('a fresh Meta check keeps an approved account usable, and lost access, a changed identity or a withdrawn grant asks for re-verification', async () => {
  const p = await partners('pcheck');
  try {
    const rep = await representative(p, 'pcheck');
    const account = (await pick(p, rep, await connected(p, rep), '990000000001')).accounts[0];
    await p.owner('account_approve', { account: account.id });
    const state = async () => (await p.by(rep, 'select ads_partner_workspace()')).accounts[0];
    assert.equal(await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify(facts())]), true);
    assert.deepEqual([(await state()).status, (await state()).check_ok], ['approved', true]);
    await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify(facts({ access: 'read_only' }))]);
    assert.deepEqual([(await state()).status, (await state()).check_ok], ['needs_reverify', false]);
    assert.match((await state()).status_reason, /للقراءة فقط/);
    await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify(facts({ currency: 'EUR' }))]);
    assert.match((await state()).status_reason, /تغيّرت حافظة الحساب أو عملته/);
    assert.equal(await p.service('select ads_partner_account_secret($1)', [account.id]), grant.token);
    await assert.rejects(p.by(rep, 'select ads_partner_account_secret($1)', [account.id]), /permission denied/);
    await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify({ error: 'grant_invalid' })]);
    assert.match((await state()).status_reason, /انتهى تفويض Meta أو سُحب/);
    assert.equal(await p.service('select ads_partner_account_secret($1)', [account.id]), null);
  } finally { await p.db.close(); }
});

async function approvedAccount(p, prefix, partner, email, state, account_id = '990000000001') {
  const rep = await representative(p, prefix, partner, email);
  const account = (await pick(p, rep, await connected(p, rep, state), account_id)).accounts.find(a => a.account_id === account_id);
  await p.owner('account_approve', { account: account.id });
  return { rep, account };
}

test('the owner switches the execution account in one step after a fresh check, a stale version loses, and every switch is recorded', async () => {
  const p = await partners('pexec');
  try {
    const { account } = await approvedAccount(p, 'pexec');
    const before = (await p.ownerWorkspace()).execution;
    assert.deepEqual([before.partner_account, before.version], [null, 1]);
    await p.raw("update naturecare_private.ads_partner_accounts set checked_at = now() - interval '16 minutes' where id = $1", [account.id]);
    await assert.rejects(p.owner('set_execution', { account: account.id, expected_version: 1 }), /تحققًا حديثًا/);
    await p.raw('update naturecare_private.ads_partner_accounts set checked_at = now() where id = $1', [account.id]);
    const switched = (await p.owner('set_execution', { account: account.id, expected_version: 1 })).execution;
    assert.deepEqual([switched.partner_account, switched.account_id, switched.partner_name, switched.version],
      [account.id, '990000000001', 'وكالة الضياء', 2]);
    await assert.rejects(p.owner('set_execution', { account: null, expected_version: 1 }), /غيّرت جلسة أخرى حساب التنفيذ/);
    const back = await p.owner('set_execution', { account: null, expected_version: 2 });
    assert.deepEqual([back.execution.partner_account, back.execution.version], [null, 3]);
    assert.deepEqual(back.execution_history.map(h => [h.previous_account_id, h.account_id, h.actor_email]),
      [['990000000001', null, p.who('admin').email], [null, '990000000001', p.who('admin').email]]);
  } finally { await p.db.close(); }
});

const pricing = { enabled: true, fee_rate: '0.2', tax_rate: '0', fx_rate: '10000', provider_currency: 'USD',
  min_daily_budget: '1', quote_minutes: 30, simulation: true, objectives: ['messages', 'traffic', 'reach', 'engagement'] };
const daily = { budget_type: 'daily', provider_budget: '5', duration_days: 7 };

async function marketing(p) {
  await p.marketer('Mira', id(20), id(120), 'Mira', '0900000401', p.teams.A, 'sup');
  await p.raw('update public.commerce_settings set withdrawals_enabled = true where id');
  await p.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify(pricing), p.key()]);
  await p.call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')", [p.key(), p.who('Mira').uid, 2000000]);
  const member = (action, entity, data = {}) =>
    p.call('Mira', 'select ads_member_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), p.key()]);
  const ready = await member('simulate_connect', null, { platform: 'facebook', scenario: 'ready' });
  const page = ready.pages.find(x => x.status === 'verified').id;
  const post = (await p.call('Mira', 'select ads_member_posts($1,0,3)', [page])).posts[0].meta_post_id;
  const price = () => p.call('Mira', 'select ads_member_price($1::jsonb)', [JSON.stringify(daily)]);
  const send = async campaign => {
    await member('save_draft', null, { page_id: page, title: 'ترويج عبوة الورد', creative_type: 'post', creative_url: '',
      post: { meta_post_id: post }, objective: 'reach', destination: '', region: 'سوريا', mode: 'quick', placements: [], ...daily });
    const drafts = (await p.call('Mira', 'select ads_member_workspace()')).campaigns.filter(x => x.status === 'draft');
    const quote = await price();
    const sent = await member('submit', drafts[0].id, { approved_total: quote.total, pricing_version: quote.pricing_version });
    return sent.campaigns.find(x => x.id === drafts[0].id);
  };
  return { member, price, send };
}

test('quotes pin the funding agency, its business, ad account, Meta currency and rate when issued, and keep them after a switch', async () => {
  const p = await partners('ppin');
  try {
    const m = await marketing(p);
    const internal = await m.send();
    assert.deepEqual([internal.status, internal.quote.funding_partner_id, internal.quote.meta_ad_account_id], ['funded', null, null]);
    const { account } = await approvedAccount(p, 'ppin');
    const stale = await m.price();
    await p.owner('set_execution', { account: account.id, expected_version: 1 });
    const fresh = await m.price();
    assert.notEqual(fresh.pricing_version, stale.pricing_version);
    assert.equal(fresh.account_id, '990000000001');
    const funded = await m.send();
    assert.deepEqual([funded.quote.funding_partner_id, funded.quote.funding_partner_account, funded.quote.funding_business_id,
      funded.quote.meta_ad_account_id, funded.quote.currency, Number(funded.quote.fx_rate)],
      [account.partner_id, account.id, '880000000001', '990000000001', 'USD', 10000]);
    await p.owner('set_execution', { account: null, expected_version: 2 });
    const later = (await p.call('Mira', 'select ads_member_workspace()')).campaigns;
    assert.equal(later.find(x => x.id === funded.id).quote.meta_ad_account_id, '990000000001');
    assert.equal(later.find(x => x.id === internal.id).quote.funding_partner_id, null);
  } finally { await p.db.close(); }
});

test('when the execution account loses Meta access, new quotes stop with the reason and the owner sees the open campaigns on it', async () => {
  const p = await partners('plost');
  try {
    const m = await marketing(p);
    const { account } = await approvedAccount(p, 'plost');
    await p.owner('set_execution', { account: account.id, expected_version: 1 });
    const funded = await m.send();
    await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify({ error: 'grant_invalid' })]);
    const price = await m.price().catch(error => error);
    assert.match(price.message, /حساب الوسيط المعتمد للتنفيذ بحاجة إلى مراجعة/);
    const listed = (await p.ownerWorkspace()).accounts.find(a => a.id === account.id);
    assert.equal(listed.status, 'needs_reverify');
    assert.deepEqual(listed.open_campaigns.map(c => [c.id, c.status]), [[funded.id, 'funded']]);
    assert.equal((await p.ownerWorkspace()).execution.partner_account, account.id);
  } finally { await p.db.close(); }
});

test('a re-check of an account is open to the owner and to that agency\'s own representative only', async () => {
  const p = await partners('ptarget');
  try {
    const a = await representative(p, 'ptarget', { partner_name: 'وكالة الضياء' }, 'rep@diaa.example');
    const b = await representative(p, 'ptarget', { partner_name: 'وكالة النور' }, 'rep@noor.example');
    const account = (await pick(p, a, await connected(p, a), '990000000001')).accounts[0];
    const target = await p.by(a, 'select ads_partner_check_target($1)', [account.id]);
    assert.deepEqual([target.account_ref, target.account_id, target.business_id], [account.id, '990000000001', '880000000001']);
    assert.equal((await p.call('admin', 'select ads_partner_check_target($1)', [account.id])).account_id, '990000000001');
    await assert.rejects(p.by(b, 'select ads_partner_check_target($1)', [account.id]), /الحساب غير متاح/);
    await p.owner('suspend_member', { user_id: a.uid });
    await assert.rejects(p.by(a, 'select ads_partner_check_target($1)', [account.id]), /عُلّق دخولك/);
  } finally { await p.db.close(); }
});

const simulate = (p, rep, scenario) =>
  p.by(rep, "select ads_partner_action('simulate_connect',$1::jsonb,$2)", [JSON.stringify({ scenario }), p.key()]);

test('the preview simulates Meta consent, refusal and missing permission, and a simulated account never executes once simulation is off', async () => {
  const p = await partners('psim');
  try {
    const rep = await representative(p, 'psim');
    await assert.rejects(simulate(p, rep, 'ready'), /المحاكاة غير مفعّلة/);
    await p.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify(pricing), p.key()]);
    assert.deepEqual([(await simulate(p, rep, 'denied')).attempt.status, (await simulate(p, rep, 'denied')).attempt.outcome], ['cancelled', 'denied']);
    assert.equal((await simulate(p, rep, 'missing_permission')).attempt.outcome, 'missing_permission');
    await assert.rejects(simulate(p, rep, 'bogus'), /حالة المحاكاة غير معروفة/);
    const ready = await simulate(p, rep, 'ready');
    const chosen = (await pick(p, rep, ready.attempt.id, ready.attempt.assets.accounts[0].account_id,
      ready.attempt.assets.accounts[0].business_id)).accounts[0];
    assert.deepEqual([chosen.status, chosen.simulated], ['pending_review', true]);
    await p.owner('account_approve', { account: chosen.id });
    await p.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify({ simulation: false }), p.key()]);
    await assert.rejects(p.owner('set_execution', { account: chosen.id, expected_version: 1 }), /حساب محاكاة/);
  } finally { await p.db.close(); }
});

test('a simulated account re-checks on the server from its own simulated facts, only while simulation is on', async () => {
  const p = await partners('psimcheck');
  try {
    const rep = await representative(p, 'psimcheck');
    await p.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify(pricing), p.key()]);
    const ready = await simulate(p, rep, 'ready');
    const chosen = (await pick(p, rep, ready.attempt.id, ready.attempt.assets.accounts[0].account_id,
      ready.attempt.assets.accounts[0].business_id)).accounts[0];
    await p.raw("update naturecare_private.ads_partner_accounts set checked_at = now() - interval '1 hour' where id = $1", [chosen.id]);
    assert.equal(await p.service('select ads_partner_simulated_check($1)', [chosen.id]), true);
    const checked = (await p.by(rep, 'select ads_partner_workspace()')).accounts[0];
    assert.ok(Date.now() - new Date(checked.checked_at) < 60000);
    await p.call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', ['update_settings', null, JSON.stringify({ simulation: false }), p.key()]);
    assert.equal(await p.service('select ads_partner_simulated_check($1)', [chosen.id]), false);
  } finally { await p.db.close(); }
});

test('a campaign funded through an agency names its pinned agency account for launch verification', async () => {
  const p = await partners('plaunch');
  try {
    const m = await marketing(p);
    const { account } = await approvedAccount(p, 'plaunch');
    await p.owner('set_execution', { account: account.id, expected_version: 1 });
    const funded = await m.send();
    await p.owner('set_execution', { account: null, expected_version: 2 });
    const target = await p.call('admin', 'select ads_account_campaign_target($1)', [funded.id]);
    assert.deepEqual([target.account_id, target.partner_account], ['990000000001', account.id]);
  } finally { await p.db.close(); }
});

const example = { meta_currency: 'USD', settlement_currency: 'USD', spend: '100', meta_credit: '10', meta_tax: '5',
  spend_includes_tax: false, commission_fixed: '3', commission_rate: '10', commission_base: 'net', commission_tax: '1',
  payment_fees: '2', partner_credit: '4' };
const calculate = (p, terms, user) => user
  ? p.by(user, 'select ads_partner_calculate($1::jsonb)', [JSON.stringify(terms)])
  : p.call('admin', 'select ads_partner_calculate($1::jsonb)', [JSON.stringify(terms)]);

test('the settlement calculator reproduces the agreed example: due 106 from spend 100 with every line shown', async () => {
  const p = await partners('pcalc');
  try {
    const result = await calculate(p, example);
    assert.deepEqual([Number(result.net), Number(result.commission), Number(result.due), result.currency, Number(result.factor)],
      [90, 12, 106, 'USD', 1]);
    assert.deepEqual(result.lines.map(l => [l.key, Number(l.amount), l.effect]), [
      ['net', 90, 'add'], ['meta_tax', 5, 'add'], ['commission', 12, 'add'], ['commission_tax', 1, 'add'],
      ['payment_fees', 2, 'add'], ['partner_credit', 4, 'subtract']]);
  } finally { await p.db.close(); }
});

test('the calculator is for the owner and the NatureCare accountant only, never an agency or an operations-only account', async () => {
  const p = await partners('pcalcperm');
  try {
    const accountant = await p.person('pcalcperm-finance@test'), operator = await p.person('pcalcperm-ops@test');
    await p.raw("insert into public.admins(email, auth_user_id, perms) values($1,$2,'{ads_finance}'),($3,$4,'{ads_operations}')",
      [accountant.email, accountant.uid, operator.email, operator.uid]);
    assert.equal(Number((await calculate(p, example, accountant)).due), 106);
    const rep = await representative(p, 'pcalcperm');
    for (const user of [operator, rep]) await assert.rejects(calculate(p, example, user), /للمالك ومحاسب NatureCare/);
  } finally { await p.db.close(); }
});

test('two currencies need the agreed rate, its direction, date and reference, and each line rounds to the settlement currency', async () => {
  const p = await partners('pfx');
  try {
    const terms = { ...example, settlement_currency: 'JOD', commission_fixed: '2', commission_tax: '0.5', payment_fees: '1',
      partner_credit: '0' };
    await assert.rejects(calculate(p, terms), /سعر الصرف المتفق عليه/);
    const fx = { fx_rate: '0.709', fx_direction: 'meta_to_settlement', fx_date: '2026-12-01', fx_reference: 'عقد الوكالة 2026/12' };
    const result = await calculate(p, { ...terms, ...fx });
    assert.deepEqual([result.currency, Number(result.factor), Number(result.net_converted), Number(result.meta_tax_converted),
      Number(result.commission), Number(result.due)], ['JOD', 0.709, 63.81, 3.545, 8.381, 77.236]);
    assert.deepEqual([result.fx.direction, result.fx.date, result.fx.reference], ['meta_to_settlement', '2026-12-01', 'عقد الوكالة 2026/12']);
    const reverse = await calculate(p, { ...terms, ...fx, fx_rate: '1.41', fx_direction: 'settlement_to_meta' });
    assert.equal(Number(reverse.net_converted), 63.83);
  } finally { await p.db.close(); }
});

test('the server reads Arabic or Latin digits and refuses missing terms, negative amounts, a credit above spend and rates out of range', async () => {
  const p = await partners('pvalid');
  try {
    assert.equal(Number((await calculate(p, { ...example, spend: '١٠٠', meta_tax: '٥٫٠', payment_fees: '2.00' })).due), 106);
    const { commission_tax, ...missing } = example;
    await assert.rejects(calculate(p, missing), /ضريبة العمولة: أدخل قيمة \(صفر إن لم توجد\)/);
    await assert.rejects(calculate(p, { ...example, payment_fees: '' }), /أجور الدفع: أدخل قيمة \(صفر إن لم توجد\)/);
    await assert.rejects(calculate(p, { ...example, spend: '-1' }), /مصروف Meta: أدخل مبلغًا صحيحًا موجبًا/);
    await assert.rejects(calculate(p, { ...example, meta_credit: '150' }), /رصيد Meta المطبّق أكبر من المصروف/);
    await assert.rejects(calculate(p, { ...example, commission_rate: '101' }), /نسبة العمولة بين 0 و100/);
    const fx = { settlement_currency: 'JOD', fx_rate: '0', fx_direction: 'meta_to_settlement', fx_date: '2026-12-01', fx_reference: 'عقد' };
    await assert.rejects(calculate(p, { ...example, ...fx }), /سعر الصرف: أدخل رقمًا أكبر من صفر/);
    await assert.rejects(calculate(p, { ...example, ...fx, fx_rate: '0.7', fx_date: '2099-01-01' }), /تاريخ الصرف في المستقبل/);
    await assert.rejects(calculate(p, { ...example, meta_currency: 'usd' }), /رمز العملة/);
  } finally { await p.db.close(); }
});

test('tax already inside the spend is not added twice, the agreed minimum lifts the commission, and the base may include Meta tax', async () => {
  const p = await partners('pterms');
  try {
    assert.equal(Number((await calculate(p, { ...example, spend: '105', spend_includes_tax: true })).due), 106);
    await assert.rejects(calculate(p, { ...example, spend: '4', meta_credit: '0', spend_includes_tax: true }), /ضريبة Meta أكبر من المصروف/);
    const lifted = await calculate(p, { ...example, commission_min: '15' });
    assert.deepEqual([Number(lifted.commission), lifted.commission_min_applied, Number(lifted.due)], [15, true, 109]);
    const withTax = await calculate(p, { ...example, commission_base: 'net_with_tax' });
    assert.deepEqual([Number(withTax.commission), Number(withTax.due)], [12.5, 106.5]);
    await assert.rejects(calculate(p, { ...example, commission_base: 'gross' }), /أساس العمولة/);
  } finally { await p.db.close(); }
});

const settle = (p, action, payload, request = p.key(), user) => user
  ? p.by(user, 'select ads_partner_settlement($1,$2::jsonb,$3)', [action, JSON.stringify(payload), request])
  : p.call('admin', 'select ads_partner_settlement($1,$2::jsonb,$3)', [action, JSON.stringify(payload), request]);

test('a saved estimate keeps its terms and breakdown for an agency or a named scenario, and never becomes a debt', async () => {
  const p = await partners('pest');
  try {
    const { invite } = await p.owner('invite', { partner_name: 'وكالة الضياء', email: 'rep@diaa.example' });
    const saved = await settle(p, 'save_estimate', { partner_id: invite.partner_id, terms: example });
    const estimate = saved.statements.find(x => x.kind === 'estimate');
    assert.deepEqual([estimate.partner_name, Number(estimate.due), estimate.currency, estimate.status], ['وكالة الضياء', 106, 'USD', 'estimate']);
    const scenario = (await settle(p, 'save_estimate', { scenario: 'حملة رمضان التجريبية', terms: example })).statements
      .find(x => x.scenario === 'حملة رمضان التجريبية');
    assert.equal(scenario.partner_id, null);
    assert.equal(await p.count('select count(*) n from naturecare_private.ads_partner_ledger'), 0);
    assert.deepEqual((await p.call('admin', "select ads_partner_settlement_workspace('{}'::jsonb)")).balances, []);
  } finally { await p.db.close(); }
});

async function agencyCampaign(p, prefix) {
  const m = await marketing(p);
  const { account, rep } = await approvedAccount(p, prefix);
  await p.owner('set_execution', { account: account.id, expected_version: 1 });
  const funded = await m.send();
  await p.raw("update naturecare_private.ads_campaigns set status = 'stopped' where id = $1", [funded.id]);
  return { m, account, rep, campaign: funded };
}
const { meta_currency, ...actualTerms } = example;
const statementOf = (doc, id) => doc.statements.find(x => x.id === id);

test('an actual statement from a stopped agency campaign is approved into an invoice, and payments and refunds move the remainder', async () => {
  const p = await partners('pactual');
  try {
    const { account, campaign } = await agencyCampaign(p, 'pactual');
    const drafted = await settle(p, 'save_actual', { campaign_id: campaign.id, terms: actualTerms,
      meta_invoice_ref: 'META-INV-1001', partner_invoice_ref: 'DIAA-2026-77' });
    const draft = drafted.statements.find(x => x.kind === 'actual');
    assert.deepEqual([draft.status, draft.partner_id, draft.account_id, draft.result.meta_currency, Number(draft.due)],
      ['draft', account.partner_id, '990000000001', 'USD', 106]);
    assert.equal(await p.count('select count(*) n from naturecare_private.ads_partner_ledger'), 0);
    const approved = statementOf(await settle(p, 'approve', { statement_id: draft.id }), draft.id);
    assert.deepEqual([approved.status, Number(approved.remaining), approved.balance_state], ['approved', 106, 'due_to_partner']);
    const paid = statementOf(await settle(p, 'payment', { statement_id: draft.id, amount: '40', reference: 'TRF-1' }), draft.id);
    assert.equal(Number(paid.remaining), 66);
    const refunded = statementOf(await settle(p, 'refund', { statement_id: draft.id, amount: '5', reference: 'RFD-1' }), draft.id);
    assert.deepEqual([Number(refunded.net_paid), Number(refunded.remaining)], [35, 71]);
    assert.equal(statementOf(await settle(p, 'payment', { statement_id: draft.id, amount: '71', reference: 'TRF-2' }), draft.id).balance_state, 'settled');
    const over = await settle(p, 'payment', { statement_id: draft.id, amount: '10', reference: 'TRF-3' });
    assert.deepEqual([Number(statementOf(over, draft.id).remaining), statementOf(over, draft.id).balance_state], [-10, 'credit_to_naturecare']);
    assert.deepEqual(over.balances.map(b => [b.partner_name, b.currency, Number(b.remaining)]), [['وكالة الضياء', 'USD', -10]]);
  } finally { await p.db.close(); }
});

test('a report that differs from the invoice needs a stated reason, an agency invoice shared by two campaigns needs handling, and a reversal keeps the approved invoice auditable', async () => {
  const p = await partners('precon');
  try {
    const { m, campaign } = await agencyCampaign(p, 'precon');
    await p.raw("insert into naturecare_private.ads_reports(campaign_id, spent, provider_spent, provider_currency, note, actor_id) values ($1, 1, 95, 'USD', 'تقرير Meta', $2)",
      [campaign.id, p.who('admin').uid]);
    const invoice = { campaign_id: campaign.id, terms: actualTerms, meta_invoice_ref: 'META-INV-2001', partner_invoice_ref: 'DIAA-2026-90' };
    const draft = (await settle(p, 'save_actual', invoice)).statements.find(x => x.kind === 'actual');
    assert.deepEqual([Number(draft.report_spend), Number(draft.discrepancy)], [95, 5]);
    await assert.rejects(settle(p, 'approve', { statement_id: draft.id }), /مصروف التقرير 95 يختلف عن الفاتورة 100: اكتب سبب الاختلاف قبل الاعتماد/);
    const reason = 'رصيد ترويجي من Meta لم يظهر في التقرير';
    const approved = statementOf(await settle(p, 'approve', { statement_id: draft.id, discrepancy_reason: reason }), draft.id);
    assert.deepEqual([approved.status, approved.discrepancy_reason], ['approved', reason]);

    const second = await m.send();
    await p.raw("update naturecare_private.ads_campaigns set status = 'stopped' where id = $1", [second.id]);
    const shared = (await settle(p, 'save_actual', { ...invoice, campaign_id: second.id, partner_invoice_ref: 'diaa-2026-90' }))
      .statements.find(x => x.campaign_id === second.id);
    assert.equal(shared.needs_handling, true);
    await assert.rejects(settle(p, 'approve', { statement_id: shared.id }), /مسجّلة لحملة أخرى\. تحتاج توزيعًا موثّقًا على الحملات قبل الاعتماد/);
    await assert.rejects(settle(p, 'save_actual', invoice), /لهذه الحملة كشف معتمد\. اعكسه بسبب موثّق/);

    await settle(p, 'payment', { statement_id: draft.id, amount: '50', reference: 'TRF-9' });
    await assert.rejects(settle(p, 'reverse', { statement_id: draft.id, reason: ' ' }), /اكتب سبب العكس/);
    const after = await settle(p, 'reverse', { statement_id: draft.id, reason: 'أصدرت الوكالة فاتورة مصحّحة' });
    const reversed = statementOf(after, draft.id);
    assert.deepEqual([reversed.status, Number(reversed.due), Number(reversed.remaining), reversed.balance_state,
      reversed.entries.map(e => [e.kind, Number(e.amount)])],
      ['reversed', 106, -50, 'credit_to_naturecare', [['invoice', 106], ['payment', 50], ['reversal', 106]]]);
    assert.equal(statementOf(after, shared.id).needs_handling, false);
    await assert.rejects(settle(p, 'payment', { statement_id: draft.id, amount: '1', reference: 'TRF-10' }), /على كشف معتمد فقط/);

    const corrected = (await settle(p, 'save_actual', { ...invoice, partner_invoice_ref: 'DIAA-2026-90-R', terms: { ...actualTerms, spend: '95' } }))
      .statements.find(x => x.campaign_id === campaign.id && x.status === 'draft');
    assert.deepEqual([Number(corrected.due), Number(corrected.discrepancy)], [100.5, 0]);
    const settled = await settle(p, 'approve', { statement_id: corrected.id });
    assert.deepEqual(settled.balances.map(b => [b.currency, Number(b.invoiced), Number(b.net_paid), Number(b.remaining)]), [['USD', 100.5, 50, 50.5]]);
  } finally { await p.db.close(); }
});

test('a resent request records nothing twice, a second session cannot reuse a transfer reference, and refunds stay within what was paid', async () => {
  const p = await partners('ponce');
  try {
    const { campaign } = await agencyCampaign(p, 'ponce');
    const accountant = await p.person('ponce-finance@test');
    await p.raw("insert into public.admins(email, auth_user_id, perms) values($1,$2,'{ads_finance}')", [accountant.email, accountant.uid]);
    const invoice = { campaign_id: campaign.id, terms: actualTerms, meta_invoice_ref: 'META-INV-3001', partner_invoice_ref: 'DIAA-2026-95' };
    const draft = (await settle(p, 'save_actual', invoice, p.key(), accountant)).statements.find(x => x.kind === 'actual');
    assert.equal(draft.created_by_email, accountant.email);
    await assert.rejects(settle(p, 'payment', { statement_id: draft.id, amount: '10', reference: 'TRF-0' }), /تُسجَّل الدفعات على كشف معتمد فقط/);
    const approval = p.key();
    await settle(p, 'approve', { statement_id: draft.id }, approval, accountant);
    await settle(p, 'approve', { statement_id: draft.id }, approval, accountant);
    await assert.rejects(settle(p, 'approve', { statement_id: draft.id }), /يُعتمد الكشف وهو مسودة فقط/);
    const transfer = p.key(), payment = { statement_id: draft.id, amount: '٤٠٫٥٠', reference: 'TRF-77' };
    await settle(p, 'payment', payment, transfer, accountant);
    await settle(p, 'payment', payment, transfer, accountant);
    await assert.rejects(settle(p, 'payment', { ...payment, amount: '41' }, transfer, accountant), /معرّف العملية مستخدم بطلب مختلف/);
    await assert.rejects(settle(p, 'payment', payment), /المرجع TRF-77 مسجّل لهذه الجهة من قبل/);
    await assert.rejects(settle(p, 'payment', { ...payment, reference: ' trf-77' }), /مسجّل لهذه الجهة من قبل/);
    assert.deepEqual(await p.raw("select kind, count(*)::int n from naturecare_private.ads_partner_ledger group by kind order by kind"),
      [{ kind: 'invoice', n: 1 }, { kind: 'payment', n: 1 }]);
    await assert.rejects(settle(p, 'payment', { ...payment, reference: 'TRF-78', amount: '1.005' }), /منازل عشرية على الأكثر لعملة USD/);
    await assert.rejects(settle(p, 'payment', { ...payment, reference: 'TRF-78', amount: '0' }), /أدخل مبلغًا أكبر من صفر/);
    await assert.rejects(settle(p, 'payment', { statement_id: draft.id, amount: '5' }), /أدخل مرجع الدفعة/);
    await assert.rejects(settle(p, 'refund', { statement_id: draft.id, amount: '40.51', reference: 'RFD-9' }), /المبلغ المردود أكبر من صافي ما دُفع على هذا الكشف \(40\.5 USD\)/);
    await assert.rejects(settle(p, 'approve', { statement_id: draft.id }, null), /معرّف العملية مطلوب/);
    const doc = await p.call('admin', "select ads_partner_settlement_workspace('{}'::jsonb)");
    assert.deepEqual([Number(statementOf(doc, draft.id).remaining), statementOf(doc, draft.id).entries.map(e => e.actor_email)],
      [65.5, [accountant.email, accountant.email]]);
  } finally { await p.db.close(); }
});

test('settlement is for the owner and the accountant only, takes the agency from the campaign, and the finance view filters statements and lists campaigns awaiting one', async () => {
  const p = await partners('pfilter');
  try {
    const { m, account, rep, campaign } = await agencyCampaign(p, 'pfilter');
    const view = filters => p.call('admin', 'select ads_partner_settlement_workspace($1::jsonb)', [JSON.stringify(filters)]);
    assert.deepEqual((await view({})).eligible.map(c => [c.campaign_id, c.partner_name, c.account_id, c.meta_currency]),
      [[campaign.id, 'وكالة الضياء', '990000000001', 'USD']]);
    const operator = await p.person('pfilter-ops@test');
    await p.raw("insert into public.admins(email, auth_user_id, perms) values($1,$2,'{ads_operations}')", [operator.email, operator.uid]);
    for (const user of [operator, rep]) {
      await assert.rejects(p.by(user, "select ads_partner_settlement_workspace('{}'::jsonb)"), /للمالك ومحاسب NatureCare/);
      await assert.rejects(settle(p, 'save_estimate', { scenario: 'تجربة', terms: example }, p.key(), user), /للمالك ومحاسب NatureCare/);
    }
    const invoice = { campaign_id: campaign.id, terms: actualTerms, meta_invoice_ref: 'META-INV-4001', partner_invoice_ref: 'DIAA-2026-99' };
    await assert.rejects(settle(p, 'save_actual', { ...invoice, terms: { ...actualTerms, meta_currency: 'EUR' } }), /عملة Meta لهذه الحملة هي USD/);
    await assert.rejects(settle(p, 'save_actual', { ...invoice, partner_invoice_ref: ' ' }), /أدخل مرجع فاتورة الوسيط/);
    await assert.rejects(settle(p, 'save_actual', { ...invoice, meta_invoice_ref: '' }), /أدخل مرجع فاتورة Meta أو دليلها/);
    const running = await m.send();
    await assert.rejects(settle(p, 'save_actual', { ...invoice, campaign_id: running.id }), /بعد توقفها أو انتهائها فقط/);
    await settle(p, 'save_estimate', { scenario: 'حملة العيد', terms: example });
    const saved = await settle(p, 'save_actual', { ...invoice, partner_id: 'b1b1b1b1-0000-4000-8000-000000000001', account_id: '990000000002' });
    const actual = saved.statements.find(x => x.kind === 'actual');
    assert.deepEqual([actual.partner_id, actual.account_id, actual.partner_account, saved.eligible], [account.partner_id, '990000000001', account.id, []]);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Damascus' });
    const count = async filters => (await view(filters)).statements.length;
    assert.deepEqual([await count({}), await count({ kind: 'actual' }), await count({ partner_id: account.partner_id }),
      await count({ campaign_id: campaign.id }), await count({ account_id: '990000000002' }), await count({ status: 'draft' }),
      await count({ status: 'approved' }), await count({ from: today, to: today }), await count({ to: '2026-01-01' }),
      await count({ q: 'diaa-2026' }), await count({ q: 'العيد' })], [2, 1, 1, 1, 0, 1, 0, 2, 0, 1, 1]);
    await assert.rejects(view({ from: 'غدًا' }), /الفترة: اكتب التاريخ بالصيغة/);
    const discarded = await settle(p, 'discard', { statement_id: actual.id });
    assert.deepEqual(discarded.eligible.map(c => c.campaign_id), [campaign.id]);
  } finally { await p.db.close(); }
});

test('two agencies keep separate statements and balances, each campaign keeps its agency after the switch, and member wallets stay untouched', async () => {
  const p = await partners('pbooks');
  try {
    const m = await marketing(p);
    const diaa = await approvedAccount(p, 'pbooks-a', { partner_name: 'وكالة الضياء' }, 'rep@diaa.example', 'a'.repeat(64));
    await p.owner('set_execution', { account: diaa.account.id, expected_version: 1 });
    const first = await m.send();
    const noor = await representative(p, 'pbooks-b', { partner_name: 'وكالة النور' }, 'rep@noor.example');
    const noorAssets = { businesses: [{ id: '880000000002', name: 'Noor Business' }], accounts: [{ ...metaAssets.accounts[0],
      business_id: '880000000002', business_name: 'Noor Business', account_id: '990000000003', name: 'Noor Main' }] };
    const { attempt_id } = await p.service('select ads_partner_connect_begin($1,$2,$3,$4)', [noor.uid, hash('b'.repeat(64)), origin, 'production']);
    await p.service('select ads_partner_connect_claim($1)', [hash('b'.repeat(64))]);
    await p.service('select ads_partner_connect_finish($1,$2,$3::jsonb,$4::jsonb)', [attempt_id, 'ready', JSON.stringify(noorAssets), JSON.stringify(grant)]);
    const noorAccount = (await pick(p, noor, attempt_id, '990000000003', '880000000002')).accounts[0];
    await p.owner('account_approve', { account: noorAccount.id });
    await p.owner('set_execution', { account: noorAccount.id, expected_version: 2 });
    const second = await m.send();
    await p.raw("update naturecare_private.ads_campaigns set status = 'stopped' where id = any($1::uuid[])", [[first.id, second.id]]);
    const books = async () => JSON.stringify([await p.raw('select user_id, kind, amount, ref_id from naturecare_private.ledger_entries order by id'),
      await p.balance('Mira'), (await p.call('Mira', 'select ads_member_workspace()')).wallet]);
    const before = await books();
    const eligible = (await p.call('admin', "select ads_partner_settlement_workspace('{}'::jsonb)")).eligible;
    assert.deepEqual(eligible.map(c => [c.campaign_id, c.partner_name, c.account_id]).sort((a, b) => a[2].localeCompare(b[2])),
      [[first.id, 'وكالة الضياء', '990000000001'], [second.id, 'وكالة النور', '990000000003']]);
    const draftOf = async (campaign, ref) => (await settle(p, 'save_actual', { campaign_id: campaign.id, terms: actualTerms,
      meta_invoice_ref: 'META-INV-5001', partner_invoice_ref: ref })).statements.find(x => x.campaign_id === campaign.id);
    const a = await draftOf(first, 'INV-1'), b = await draftOf(second, 'INV-1');
    assert.deepEqual([a.partner_id, b.partner_id, a.needs_handling, b.needs_handling], [diaa.rep.partner_id, noor.partner_id, false, false]);
    await settle(p, 'approve', { statement_id: a.id });
    await settle(p, 'approve', { statement_id: b.id });
    await settle(p, 'payment', { statement_id: a.id, amount: '40', reference: 'TRF-1' });
    const doc = await settle(p, 'payment', { statement_id: b.id, amount: '106', reference: 'TRF-1' });
    assert.deepEqual(doc.balances.map(x => [x.partner_name, x.currency, Number(x.remaining), x.balance_state]),
      [['وكالة الضياء', 'USD', 66, 'due_to_partner'], ['وكالة النور', 'USD', 0, 'settled']]);
    const onlyNoor = await p.call('admin', 'select ads_partner_settlement_workspace($1::jsonb)', [JSON.stringify({ partner_id: noor.partner_id })]);
    assert.deepEqual([onlyNoor.statements.map(x => x.id), onlyNoor.balances.map(x => x.partner_name)], [[b.id], ['وكالة النور']]);
    for (const rep of [diaa.rep, noor]) await assert.rejects(p.by(rep, "select ads_partner_settlement_workspace('{}'::jsonb)"), /للمالك ومحاسب NatureCare/);
    assert.equal(await books(), before);
  } finally { await p.db.close(); }
});

test('the agency space says whether the preview simulates Meta, so the official login is never replaced on production', async () => {
  const p = await partners('psimflag');
  try {
    const rep = await representative(p, 'psimflag');
    assert.equal((await p.by(rep, 'select ads_partner_workspace()')).simulation, false);
    await p.raw('update naturecare_private.ads_settings set simulation = true where id');
    assert.equal((await p.by(rep, 'select ads_partner_workspace()')).simulation, true);
  } finally { await p.db.close(); }
});

test('a suspended account returns to use only when the owner approves it again after a fresh check', async () => {
  const p = await partners('plift');
  try {
    const { account } = await approvedAccount(p, 'plift');
    await p.owner('account_suspend', { account: account.id, reason: 'مراجعة فاتورة متأخرة' });
    await p.raw("update naturecare_private.ads_partner_accounts set checked_at = now() - interval '1 hour' where id = $1", [account.id]);
    await assert.rejects(p.owner('account_approve', { account: account.id }), /أعد التحقق من الحساب أولًا/);
    await p.service('select ads_partner_store_check($1,$2::jsonb)', [account.id, JSON.stringify(facts())]);
    const lifted = (await p.ownerWorkspace()).accounts.find(a => a.id === account.id);
    assert.equal(lifted.status, 'suspended');
    const approved = (await p.owner('account_approve', { account: account.id })).accounts.find(a => a.id === account.id);
    assert.deepEqual([approved.status, approved.status_reason], ['approved', null]);
  } finally { await p.db.close(); }
});
