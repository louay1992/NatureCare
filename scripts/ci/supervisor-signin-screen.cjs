#!/usr/bin/env node
'use strict';
// NC355-98: decides from a fresh uiautomator dump whether the supervisor's own sign-in screen is in front.
// A running process does not identify the visible screen, and the marketer's sign-in shares its texts: the dump must
// hold the sign-in texts and the supervisor's own subtitle, each on a node of the supervisor's package, and must not
// show the marketer's subtitle anywhere.
const SUPERVISOR_SUBTITLE = 'تطبيق مشرفات الفرق';
const MARKETER_SUBTITLE = 'تطبيق المسوّقات';
const SIGNIN = ['تسجيل الدخول', 'رقم الموبايل'];

function nodes(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<node\b([^>]*?)\/?>/g)) {
    const attrs = {};
    for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    out.push({ pkg: attrs.package ?? '', text: `${attrs.text ?? ''}\n${attrs['content-desc'] ?? ''}` });
  }
  return out;
}

function signinShown(xml, pkg) {
  const all = nodes(xml);
  if (!all.length) return { ok: false, reason: 'No UI dump: the screen was not read.' };
  if (all.some((n) => n.text.includes(MARKETER_SUBTITLE)))
    return { ok: false, reason: `The marketer's sign-in («${MARKETER_SUBTITLE}») is shown, not the supervisor's.` };
  const own = all.filter((n) => n.pkg === pkg);
  for (const text of [...SIGNIN, SUPERVISOR_SUBTITLE]) {
    if (!own.some((n) => n.text.includes(text))) {
      const elsewhere = all.find((n) => n.text.includes(text));
      return { ok: false, reason: elsewhere
        ? `«${text}» is shown by ${elsewhere.pkg || 'an unknown package'}, not by ${pkg}.`
        : `«${text}» is not on the screen of ${pkg} yet.` };
    }
  }
  return { ok: true, reason: '' };
}

module.exports = { signinShown };

// Usage: node scripts/ci/supervisor-signin-screen.cjs <ui.xml> <package>   (exit 0 only when it is shown)
if (require.main === module) {
  const [file, pkg] = process.argv.slice(2);
  if (!file || !pkg) {
    console.error('usage: supervisor-signin-screen.cjs <ui.xml> <package>');
    process.exit(2);
  }
  let xml = '';
  try { xml = require('node:fs').readFileSync(file, 'utf8'); } catch { /* no dump: refused below */ }
  const r = signinShown(xml, pkg);
  console.log(r.ok ? `The supervisor's sign-in is shown by ${pkg}.` : r.reason);
  process.exit(r.ok ? 0 : 1);
}
