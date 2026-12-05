// The hosted Auth emails (invitation and password link) are NatureCare's own Arabic messages, kept in the repository.
// Gmail filed the stock English "You've been invited" mail as spam ("similar to messages identified as spam"), so the
// templates must carry the brand, the reason for the mail and a single action, with nothing loaded from elsewhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const { authEmailPayload } = require('../scripts/auth-email-payload.cjs');

const arabic = /[؀-ۿ]/;

test('the payload sets exactly the invitation and password-link subjects and bodies', () => {
  const payload = authEmailPayload();
  assert.deepEqual(Object.keys(payload).sort(), [
    'mailer_subjects_invite', 'mailer_subjects_recovery', 'mailer_templates_invite_content', 'mailer_templates_recovery_content',
  ]);
  for (const key of ['mailer_subjects_invite', 'mailer_subjects_recovery']) {
    assert.match(payload[key], arabic, key + ' is Arabic');
    assert.match(payload[key], /NatureCare/, key + ' names the sender');
    assert.ok(payload[key].length <= 80, key + ' stays short');
  }
});

test('each body is a right-to-left Arabic message with one link to the confirmation address and no remote content', () => {
  const payload = authEmailPayload();
  for (const key of ['mailer_templates_invite_content', 'mailer_templates_recovery_content']) {
    const html = payload[key];
    assert.match(html, /<html lang="ar" dir="rtl">/, key + ' declares Arabic and RTL');
    assert.match(html, arabic, key + ' is Arabic');
    assert.match(html, /NatureCare/, key + ' carries the brand');
    assert.match(html, /\{\{ \.Email \}\}/, key + ' names the address it was sent to');
    const links = [...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]);
    assert.deepEqual(links, ['{{ .ConfirmationURL }}'], key + ' has one action, the confirmation link');
    assert.doesNotMatch(html, /<img|<script|<link|url\(|@import/i, key + ' loads nothing from elsewhere');
    assert.doesNotMatch(html, /\{\{(?! \.(?:ConfirmationURL|Email) \}\})/, key + ' uses only the two known variables');
  }
});
