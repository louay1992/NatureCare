// Admins send marketers one designed invitation: the web app for iPhone and any browser, the Android APK alias, and
// the join code or sign-in number. The password never travels in the message.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('the invitation links, message and WhatsApp address are consistent and shipped with the console and the sales page', async () => {
  const links = await import('../marketer-app-links.js');
  const { MARKETER_WEB_ORIGIN } = await import('../supabase/functions/_shared/app-origins.ts');
  assert.equal(links.MARKETER_WEB_ORIGIN, MARKETER_WEB_ORIGIN);
  assert.match(fs.readFileSync(path.join(root, 'scripts/build-marketer-web.cjs'), 'utf8'), new RegExp(`MARKETER_WEB_ORIGIN = '${MARKETER_WEB_ORIGIN}'`));
  const { marketerAliasPath } = await import('../scripts/marketer-downloads.mjs');
  assert.equal(new URL(links.MARKETER_APK_URL).pathname, marketerAliasPath);

  const team = links.inviteMessage({ kind: 'team', team: 'الياسمين', code: 'JAS-42' });
  for (const part of ['«الياسمين»', 'JAS-42', MARKETER_WEB_ORIGIN, links.MARKETER_APK_URL, 'إضافة إلى الشاشة الرئيسية']) assert.ok(team.includes(part), part);
  const password = links.inviteMessage({ kind: 'password', name: 'سارة', phone: '0999123456' });
  assert.ok(password.includes('0999123456') && password.includes('رسالة منفصلة'));
  const sheet = links.inviteSheet(() => '', { kind: 'password', name: 'سارة', phone: '0999123456', share: true });
  assert.doesNotMatch(sheet, /Temp-Secret/);
  assert.match(sheet, /data-action="mk-copy"/);
  assert.match(sheet, /data-action="mk-share"/);
  assert.doesNotMatch(links.inviteSheet(() => '', { kind: 'team', code: 'A' }), /mk-share/);

  assert.equal(links.whatsappLink('مرحبا', '0999123456'), 'https://wa.me/963999123456?text=' + encodeURIComponent('مرحبا'));
  assert.equal(links.whatsappLink('x', '+963 999 123 456'), 'https://wa.me/963999123456?text=x');
  assert.equal(links.whatsappLink('x', '12345'), 'https://wa.me/?text=x');
  assert.equal(links.inviteMessage({ kind: 'team', team: '<b>', code: 'c' }).includes('<b>'), true);
  assert.doesNotMatch(links.inviteSheet(() => '', { kind: 'team', team: '<img src=x>', code: '<i>' }), /<img src=x>|<i>/);

  const build = fs.readFileSync(path.join(root, 'scripts/build-web.cjs'), 'utf8');
  assert.match(build, /'marketer-app-links\.js'/);
  // The console takes it when a team or an account is opened (console-parts.js).
  for (const [page, taken] of [['console-parts.js', /import\('\.\/marketer-app-links\.js'\)/], ['console-teams.js', /from '\.\/marketer-app-links\.js'/], ['staff-access.js', /from '\.\/marketer-app-links\.js'/]]) {
    assert.match(fs.readFileSync(path.join(root, page), 'utf8'), taken, page);
  }
});

test('the team invitation names the real controls of the marketer app, so the steps cannot drift from its screens', async () => {
  const links = await import('../marketer-app-links.js');
  const auth = fs.readFileSync(path.join(root, 'apps/marketer/src/live/AuthScreen.tsx'), 'utf8');
  const register = fs.readFileSync(path.join(root, 'apps/marketer/src/live/RegisterScreen.tsx'), 'utf8');
  assert.ok(links.APP_LABELS, 'APP_LABELS exported');
  assert.ok(auth.includes(`title="${links.APP_LABELS.register}"`), links.APP_LABELS.register);
  assert.ok(auth.includes(`title="${links.APP_LABELS.forgot}"`), links.APP_LABELS.forgot);
  assert.ok(register.includes(`label="${links.APP_LABELS.teamCode}"`), links.APP_LABELS.teamCode);
  const team = links.inviteMessage({ kind: 'team', team: 'الياسمين', code: 'JAS-42' });
  assert.ok(team.includes(`«${links.APP_LABELS.register}»`));
  assert.ok(team.includes(`«${links.APP_LABELS.teamCode}»: JAS-42`));
  assert.doesNotMatch(team, /«انضمام»/);
});

test('an existing account gets a sign-in message that promises no password', async () => {
  const links = await import('../marketer-app-links.js');
  const signin = links.inviteMessage({ kind: 'signin', name: 'سارة', phone: '0999123456' });
  assert.ok(signin.includes('0999123456'));
  assert.doesNotMatch(signin, /رسالة منفصلة|جاهز/);
  assert.match(signin, /التي اخترتِها/);
  assert.ok(signin.includes(`«${links.APP_LABELS.forgot}»`));
  assert.doesNotMatch(links.inviteMessage({ kind: 'signin', phone: '0999123456' }), /موافقة مشرفة/);
  assert.match(links.inviteMessage({ kind: 'signin', phone: '0999123456', status: 'pending' }), /موافقة مشرفة/);
  const sheet = links.inviteSheet(() => '', { kind: 'signin', name: 'سارة', phone: '0999123456' });
  assert.doesNotMatch(sheet, /الحساب جاهز|وسلّم كلمة المرور/);
  assert.match(sheet, /أرسل طريقة الدخول/);
  // The other kinds keep their own truth: a new account and a temporary password are handed over separately.
  assert.match(links.inviteMessage({ kind: 'account', phone: '0999123456' }), /جاهز[\s\S]*رسالة منفصلة/);
  assert.match(links.inviteMessage({ kind: 'password', phone: '0999123456' }), /المؤقتة.*رسالة منفصلة/);
  assert.match(fs.readFileSync(path.join(root, 'console-app.js'), 'utf8'), /kind:'signin'/);
});

test('a rejected or suspended account, or one without a sign-in, is not offered the sign-in message', async () => {
  const links = await import('../marketer-app-links.js');
  for (const d of [{ user_id: 'u', status: 'approved' }, { user_id: 'u', status: 'pending' }, { user_id: 'u', status: 'no_team' }, { user_id: 'u', suspended: false }]) {
    assert.equal(links.signinInvitable(d), true, JSON.stringify(d));
  }
  for (const d of [{ user_id: 'u', status: 'rejected' }, { user_id: 'u', status: 'suspended' }, { user_id: 'u', suspended: true }, { status: 'approved' }]) {
    assert.equal(links.signinInvitable(d), false, JSON.stringify(d));
  }
  assert.match(fs.readFileSync(path.join(root, 'console-users.js'), 'utf8'), /signinInvitable\(d\)/);
});
