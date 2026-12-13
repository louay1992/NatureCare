'use strict';
// NC355-98: the supervisor candidate's install check accepts only the supervisor's own sign-in screen, read from a fresh
// UI dump whose nodes belong to its package. The marketer's sign-in (same texts, another subtitle) and any other
// foreground package are refused: a running process does not identify the visible screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.join(__dirname, '..');
const script = path.join(root, 'scripts/ci/supervisor-signin-screen.cjs');
const PKG = 'net.naturecare.supervisor';

const node = (text, pkg = PKG) => `<node index="0" text="${text}" resource-id="" class="android.widget.TextView" package="${pkg}" content-desc="" bounds="[0,0][10,10]" />`;
const tree = (nodes) => `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${nodes.join('')}</hierarchy>`;
const supervisorSignin = (pkg = PKG) => tree([node('مشرفة NatureCare', pkg), node('تطبيق مشرفات الفرق', pkg), node('تسجيل الدخول', pkg), node('رقم الموبايل', pkg)]);

test('the supervisor sign-in under its own package is accepted', () => {
  const { signinShown } = require(script);
  assert.deepEqual(signinShown(supervisorSignin(), PKG), { ok: true, reason: '' });
});

test('the wrong variant, another foreground package, a partial screen or no dump are refused', () => {
  const { signinShown } = require(script);
  const marketerSignin = tree([node('NatureCare'), node('تطبيق المسوّقات'), node('تسجيل الدخول'), node('رقم الموبايل')]);
  const marketer = signinShown(marketerSignin, PKG);
  assert.equal(marketer.ok, false, 'the marketer subtitle under the supervisor package');
  assert.match(marketer.reason, /تطبيق المسوّقات/);
  const other = signinShown(supervisorSignin('net.naturecare.marketer'), PKG);
  assert.equal(other.ok, false, 'the same texts in another foreground package');
  assert.match(other.reason, /net\.naturecare\.marketer/);
  const mixed = signinShown(tree([node('تطبيق مشرفات الفرق', 'com.android.systemui'), node('تسجيل الدخول'), node('رقم الموبايل')]), PKG);
  assert.equal(mixed.ok, false, 'the subtitle must belong to the package too');
  assert.equal(signinShown(tree([node('تسجيل الدخول'), node('رقم الموبايل')]), PKG).ok, false, 'no supervisor subtitle yet');
  assert.equal(signinShown('', PKG).ok, false, 'no dump');
  assert.equal(signinShown('ERROR: null root node returned by UiTestAutomationBridge.', PKG).ok, false, 'a failed dump');
});

test('run on a dump file, the command exits 0 only for the supervisor sign-in', () => {
  const fs = require('node:fs');
  const { spawnSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'supervisor-signin-'));
  const run = (xml) => {
    const file = path.join(dir, 'ui.xml');
    fs.writeFileSync(file, xml);
    return spawnSync(process.execPath, [script, file, PKG], { encoding: 'utf8' });
  };
  assert.equal(run(supervisorSignin()).status, 0);
  const wrong = run(tree([node('تطبيق المسوّقات'), node('تسجيل الدخول'), node('رقم الموبايل')]));
  assert.equal(wrong.status, 1);
  assert.match(wrong.stdout, /تطبيق المسوّقات/);
  assert.equal(spawnSync(process.execPath, [script, path.join(dir, 'missing.xml'), PKG], { encoding: 'utf8' }).status, 1, 'no dump file');
});

test('the install job runs the command on a fresh dump instead of matching texts the marketer screen also has', () => {
  const workflow = require('node:fs').readFileSync(path.join(root, '.github/workflows/supervisor-apk.yml'), 'utf8');
  const install = workflow.slice(workflow.indexOf('\n  install:'));
  assert.match(install, /sparse-checkout: scripts\/ci/, 'the install job has the check');
  assert.match(install, /adb shell rm -f \/sdcard\/supervisor-ui\.xml/, 'the previous dump is removed before each dump');
  assert.match(install, /rm -f "\$RUNNER_TEMP\/signin\.xml"/);
  assert.match(install, /node scripts\/ci\/supervisor-signin-screen\.cjs "\$RUNNER_TEMP\/signin\.xml" "\$pkg"/);
  assert.doesNotMatch(install, /grep -q 'تسجيل الدخول'/, 'no text match that the marketer screen also passes');
});
