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
  for (const page of ['console-app.js', 'console-teams.js', 'staff-access.js']) {
    assert.match(fs.readFileSync(path.join(root, page), 'utf8'), /from '\.\/marketer-app-links\.js'/, page);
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
