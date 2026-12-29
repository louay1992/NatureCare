const assert = require('node:assert/strict');
const { test } = require('node:test');
const notifications = import('../../scripts/health/notifications.mjs');
const start = '2026-12-28T22:00:00.000Z';
const at = '2026-12-29T05:33:09.464Z';
const incident = (component, reason, startedAt = start) => ({ component, reason, startedAt, observations: 1 });

test('pending v1 mail replays with the same payload for the original idempotency key', async () => {
  const { restoreBatch, renderBatch } = await notifications;
  const old = { at, opened: ['site', 'owner'], recovered: ['web'] };
  assert.deepEqual(restoreBatch({ ...old, untrusted: 'ignored' }), old);
  assert.deepEqual(renderBatch(old), {
    subject: 'NatureCare | خلل في الخدمة',
    text: at + '\nتحتاج متابعة — لوحة الإدارة وفحص الخدمات، لوحة المالك\nتعافت — تطبيق المسوّقة',
  });
});

test('owner mail names the failed check and gives the confirmation interval and local Damascus times', async () => {
  const { makeBatch, renderBatch, restoreBatch } = await notifications;
  const opened = { ...incident('site', 'timeout', '2026-12-29T05:32:59.464Z'), target: 'health', error: 'PRIVATE' };
  const recovered = { ...incident('database', 'high'), observations: 3, headers: 'PRIVATE' };
  const batch = makeBatch(at, [opened], [recovered]);
  assert.doesNotMatch(JSON.stringify(batch), /PRIVATE/);
  const mail = renderBatch(batch);
  assert.deepEqual(renderBatch(restoreBatch(JSON.parse(JSON.stringify(batch)))), mail);
  assert.match(mail.text, /08:33:09 بتوقيت دمشق/);
  assert.match(mail.text, /تأكّد الخلل — فحص الخدمات\nانتهت مهلة/);
  assert.match(mail.text, /00:00:10/);
  assert.match(mail.text, /رُصد التعافي — قاعدة البيانات\nارتفع ضغط/);
  assert.match(mail.text, /29\/12\/2026، 01:00:00/);
  assert.match(mail.text, /07:33:09/);
  assert.match(mail.text, /رصدت الخلل 3/);
  assert.match(mail.text, /لا تثبت استمرار الانقطاع/);
  assert.doesNotMatch(mail.text, /الإدارة|PRIVATE/);
});

test('recovery includes elapsed hours beyond a day and permits pre-upgrade incidents with no cause', async () => {
  const { makeBatch, renderBatch } = await notifications;
  const old = incident('owner', undefined, '2026-12-28T04:33:09.464Z');
  const mail = renderBatch(makeBatch(at, [], [old]));
  assert.match(mail.subject, /تعافي الخدمة/);
  assert.match(mail.text, /25:00:00/);
  assert.match(mail.text, /لم يسجّل/);
});

test('only allowlisted details can enter the queue or body', async () => {
  const { label, makeBatch, renderBatch, restoreBatch } = await notifications;
  const parts = [
    { ...incident('site', 'http-502'), target: 'page' }, incident('owner', 'network'), incident('jobs', 'late'),
    incident('files', 'down'), incident('web', 'invalid'),
  ];
  const batch = makeBatch(at, parts, []);
  const { text } = renderBatch(batch);
  for (const term of ['صفحة الإدارة', 'HTTP 502', 'تعذّر الاتصال', 'تأخّرت', 'غير متاح', 'تعذّرت قراءة']) {
    assert.ok(text.includes(term));
  }
  const first = batch.details[0];
  for (const change of [{ reason: 'constructor' }, { reason: 'http-502\nPRIVATE' }, { reason: 'high' },
    { reason: 'http-999' }, { target: 'PRIVATE' }, { component: 'jobs' }, { observations: -1 },
    { startedAt: '2026-12-29T05:34:09.464Z' }]) {
    const corrupt = { ...batch, details: [{ ...first, ...change }, ...parts.slice(1)] };
    assert.throws(() => restoreBatch(corrupt), /invalid watch data/);
    assert.throws(() => renderBatch(corrupt), /invalid watch data/);
  }
  assert.throws(() => makeBatch(at, parts, [first]));
  assert.throws(() => restoreBatch({ ...batch, details: [] }));
  assert.throws(() => label(['__proto__']));
});
