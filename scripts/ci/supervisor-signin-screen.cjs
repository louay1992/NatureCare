#!/usr/bin/env node
'use strict';
// NC355-98: decides from a fresh uiautomator dump whether the supervisor's own sign-in screen is in front.
// A running process does not identify the visible screen, and the marketer's sign-in shares its texts. The dump must be
// a complete document (its XML header and closing </hierarchy>, so a dump cut off midway never counts), must not show
// the marketer's subtitle, and must hold, on nodes of the supervisor's package: her subtitle, the two sign-in fields
// (EditText labelled exactly «رقم الموبايل» and «كلمة المرور») and the sign-in action itself, clickable and enabled,
// labelled exactly «تسجيل الدخول» (AuthAction.tsx). The registration screen's link «لديّ حساب — تسجيل الدخول» is
// not that action.
const SUPERVISOR_SUBTITLE = 'تطبيق مشرفات الفرق';
const MARKETER_SUBTITLE = 'تطبيق المسوّقات';
const FIELDS = ['رقم الموبايل', 'كلمة المرور'];
const ACTION = 'تسجيل الدخول';

function nodes(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<node\b([^>]*?)\/?>/g)) {
    const a = {};
    for (const x of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) a[x[1]] = x[2];
    out.push({ pkg: a.package ?? '', cls: a.class ?? '', text: a.text ?? '', desc: a['content-desc'] ?? '', hint: a.hint ?? '',
      clickable: a.clickable === 'true', enabled: a.enabled !== 'false' });
  }
  return out;
}

function signinShown(xml, pkg) {
  const doc = String(xml).trim();
  if (!doc.startsWith('<?xml') || !doc.endsWith('</hierarchy>'))
    return { ok: false, reason: 'No complete UI dump: the screen was not read in full.' };
  const all = nodes(doc);
  if (!all.length) return { ok: false, reason: 'The UI dump holds no node.' };
  const says = (n, text) => n.text.includes(text) || n.desc.includes(text);
  if (all.some((n) => says(n, MARKETER_SUBTITLE)))
    return { ok: false, reason: `The marketer's sign-in («${MARKETER_SUBTITLE}») is shown, not the supervisor's.` };
  const own = all.filter((n) => n.pkg === pkg);
  if (!own.some((n) => says(n, SUPERVISOR_SUBTITLE))) {
    const elsewhere = all.find((n) => says(n, SUPERVISOR_SUBTITLE));
    return { ok: false, reason: elsewhere ? `«${SUPERVISOR_SUBTITLE}» is shown by ${elsewhere.pkg || 'an unknown package'}, not by ${pkg}.`
      : `«${SUPERVISOR_SUBTITLE}» is not on the screen of ${pkg} yet.` };
  }
  for (const label of FIELDS)
    if (!own.some((n) => n.cls === 'android.widget.EditText' && (n.desc === label || n.hint === label)))
      return { ok: false, reason: `No «${label}» field on the screen of ${pkg}: not the sign-in screen.` };
  if (!own.some((n) => n.clickable && n.enabled && (n.desc === ACTION || n.text === ACTION)))
    return { ok: false, reason: `No enabled «${ACTION}» action on the screen of ${pkg}: not the sign-in screen.` };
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
