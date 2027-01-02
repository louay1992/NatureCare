const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const modules = Promise.all([import('../scripts/health/watch.mjs'), import('../scripts/health/watch-reader.mjs')]);
const env = {
  NC_HEALTH_B2_BUCKET: 'nc-watch-test', NC_HEALTH_B2_WRITE_ID: 'write', NC_HEALTH_B2_WRITE_KEY: 'writer',
  NC_HEALTH_B2_READ_ID: 'read', NC_HEALTH_B2_READ_KEY: 'reader', NC_HEALTH_RESEND_KEY: 'mailer',
  NC_HEALTH_OWNER_EMAIL: 'owner@example.test', NC_HEALTH_FROM: 'alerts@example.test',
};
const file = 'naturecare-health/watch.json';
const secret = 'NOT_FOR_LOGS';
const date = minute => new Date(Date.UTC(2026, 0, 1, 2, minute)).toISOString();
const parts = ['database', 'accounts', 'files', 'functions', 'jobs'];
const json = (body, status = 200) => Response.json(body, { status });

// All I/O injected. Unknown calls and unexpected destinations are recorded even if the monitor catches a failure.
function simulation(t) {
  const calls = [], mails = [], errors = [];
  const s = { calls, mails, status: {}, failures: [], stored: null };
  t.after(() => assert.deepEqual(errors, []));
  s.fetch = async (url, init) => {
    calls.push(String(url));
    const { hostname, pathname } = new URL(url);
    const headers = new Headers(init.headers);
    try {
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
      if (hostname.endsWith('.nature-care.net')) {
        assert.equal(headers.get('authorization'), null);
        assert.equal(JSON.stringify(init).includes('mailer'), false);
        if (s.failures.includes(hostname.split('.')[0])) throw Error(secret);
        if (pathname !== '/api/health') {
          assert.equal(init.method, 'HEAD');
          return new Response(null, { status: s.pageStatus ?? 200 });
        }
        assert.equal(hostname, 'dashboard.nature-care.net');
        if (s.malformed) return new Response(secret);
        const ok = !['database', 'accounts'].some(name => s.status[name] === 'down');
        return json({ ok, maintenance: false, leak: secret,
          parts: parts.map(name => ({ name, ms: 23, state: s.status[name] || 'ok', detail: secret })),
        }, ok ? 200 : 503);
      }
      if (hostname === 'api.backblazeb2.com') {
        assert.equal(pathname, '/b2api/v4/b2_authorize_account');
        const who = Buffer.from(headers.get('authorization').slice(6), 'base64').toString();
        assert.ok(['read:reader', 'write:writer'].includes(who));
        if (s.storageDown) throw Error(secret);
        if (s.authRejected) return json({ message: secret }, 401);
        return json({ authorizationToken: 'auth', apiInfo: { storageApi: {
          apiUrl: 'https://api001.backblazeb2.com', downloadUrl: s.downloadUrl ?? 'https://f001.backblazeb2.com',
          allowed: { buckets: [{ name: env.NC_HEALTH_B2_BUCKET, id: 'bucket' }], namePrefix: 'naturecare-health/',
            capabilities: who.startsWith('read') ? ['readFiles'] : ['readFiles', 'writeFiles'], ...s.allowed },
        } } });
      }
      if (hostname === 'f001.backblazeb2.com') {
        assert.equal(headers.get('authorization'), 'auth');
        assert.equal(pathname, '/file/nc-watch-test/' + file);
        if (s.bad404) return json({ code: 'no_such_bucket' }, 404);
        return s.stored ? json(s.stored) : json({ code: 'file_not_present' }, 404);
      }
      if (hostname === 'api001.backblazeb2.com') {
        assert.equal(headers.get('authorization'), 'auth');
        assert.equal(pathname, '/b2api/v4/b2_get_upload_url');
        return json({ uploadUrl: 'https://pod-000.backblaze.com/upload', authorizationToken: 'upload' });
      }
      if (hostname === 'pod-000.backblaze.com') {
        assert.equal(headers.get('authorization'), 'upload');
        assert.equal(headers.get('x-bz-file-name'), file);
        const contentSha1 = createHash('sha1').update(init.body).digest('hex');
        assert.equal(headers.get('x-bz-content-sha1'), contentSha1);
        assert.doesNotMatch(String(init.body), /NOT_FOR_LOGS|example\.test|mailer/);
        s.stored = JSON.parse(init.body);
        return json({ fileName: file, contentSha1 });
      }
      if (url === 'https://api.resend.com/emails') {
        assert.equal(headers.get('authorization'), 'Bearer mailer');
        const key = headers.get('idempotency-key');
        assert.ok(key);
        const body = JSON.parse(init.body);
        assert.deepEqual(body.to, [env.NC_HEALTH_OWNER_EMAIL]);
        assert.equal(body.from, env.NC_HEALTH_FROM);
        assert.doesNotMatch(body.text, /NOT_FOR_LOGS|https:|example\.test|mailer/);
        mails.push({ key, body });
        return s.mailDown ? json({ message: secret }, 429) : json({ id: 'sent' });
      }
      assert.fail('Unexpected host');
    } catch (error) {
      if (error.message !== secret) errors.push(error.message);
      throw error;
    }
  };
  s.run = async minute => (await modules)[0].runWatch({ env, fetch: s.fetch, sleep: async () => {}, now: () => Date.parse(date(minute)) });
  s.read = async () => (await modules)[1].readWatch({ env, fetch: s.fetch });
  return s;
}

test('one alert for concurrent outages, one recovery, with history available on a later owner read', async t => {
  const s = simulation(t);
  await s.run(0);
  assert.equal(s.mails.length, 0);
  s.status = { database: 'down', functions: 'down', jobs: 'unknown' };
  await s.run(5);
  await s.run(10);
  assert.equal(s.mails.length, 1);
  assert.match(s.mails[0].body.text, /قاعدة البيانات/);
  const open = await s.read();
  assert.equal(open.state, 'ready');
  assert.equal(open.components.length, 10);
  assert.equal(open.components.find(c => c.name === 'site').state, 'ok');
  assert.deepEqual(open.incidents.map(i => i.component).sort(), ['database', 'functions']);
  assert.ok(open.incidents.every(i => i.state === 'open' && i.endedAt === null && i.observations === 2));
  s.status = {};
  await s.run(15);
  await s.run(20);
  assert.equal(s.mails.length, 2);
  assert.notEqual(s.mails[1].key, s.mails[0].key);
  assert.match(s.mails[1].body.text, /تعاف/);
  const result = await s.read();
  assert.equal(result.checkedAt, date(20));
  assert.ok(result.incidents.every(i => i.startedAt === date(5) && i.endedAt === date(15) && i.state === 'resolved'));
  assert.deepEqual(result.incidents.map(i => i.id), open.incidents.map(i => i.id));
  assert.doesNotMatch(JSON.stringify(result), /NOT_FOR_LOGS|mail|notification|pending|auth|writer/);
});

test('site unreachable or invalid cannot clear database incident, independent hosts still checked', async t => {
  const s = simulation(t);
  s.status = { database: 'high', jobs: 'late' };
  await s.run(0);
  s.failures = ['dashboard', 'web', 'downloads', 'shop'];
  await s.run(5);
  let result = await s.read();
  assert.deepEqual(result.incidents.map(i => i.component).sort(), ['database','downloads','jobs','shop','site','web']);
  assert.equal(result.components.find(c => c.name === 'database').state, 'unknown');
  s.failures = [];
  s.malformed = true;
  await s.run(10);
  result = await s.read();
  assert.deepEqual(result.incidents.filter(i => i.state === 'open').map(i => i.component).sort(), ['database','jobs','site']);
  s.malformed = false;
  s.status = { jobs: 'unknown' };
  await s.run(15);
  assert.deepEqual((await s.read()).incidents.filter(i => i.state === 'open').map(i => i.component), ['jobs']);
});

test('mail retry uses the original batch even if the service recovered between runs', async t => {
  const s = simulation(t);
  s.mailDown = true;
  s.status = { files: 'down' };
  await assert.rejects(s.run(0), /notification/);
  assert.equal((await s.read()).incidents[0].state, 'open');
  s.mailDown = false;
  s.status = {};
  await s.run(5);
  assert.deepEqual(s.mails[0], s.mails[1]);
  assert.equal(s.mails.length, 3);
  assert.equal((await s.read()).incidents[0].state, 'resolved');
  await s.run(10);
  assert.equal(s.mails.length, 3);
});

test('an unavailable store never resets history or exposes details, owner receives a fallback alert', async t => {
  const s = simulation(t);
  await s.run(0);
  const snapshot = structuredClone(s.stored);
  s.storageDown = true;
  s.failures = ['dashboard'];
  await assert.rejects(s.run(5), /storage/);
  assert.match(s.mails[0].body.text, /لوحة/);
  assert.deepEqual(await s.read(), { state: 'unavailable', checkedAt: null, components: [], incidents: [] });
  s.storageDown = false;
  s.bad404 = true;
  await assert.rejects(s.run(10), /storage/);
  assert.deepEqual(s.stored, snapshot);
  s.bad404 = false;
  s.stored.incidents = [{ id: secret }];
  await assert.rejects(s.run(15), /storage/);
  assert.equal((await s.read()).state, 'unavailable');
});

test('reader refuses broader credentials, wrong bucket, cross-origin redirect or missing configuration', async t => {
  const s = simulation(t);
  const { readWatch } = (await modules)[1];
  assert.equal((await readWatch({ env: {}, fetch: s.fetch })).state, 'disabled');
  assert.equal((await readWatch({ env: { NC_HEALTH_B2_READ_ID: 'read' }, fetch: s.fetch })).state, 'unavailable');
  assert.equal(s.calls.length, 0);
  await s.run(0);
  for (const allowed of [{ buckets: [] }, { buckets: [{ name: 'backup', id: 'wrong' }] },
    { namePrefix: '' }, { capabilities: ['readFiles','writeFiles'] }]) {
    s.allowed = allowed;
    assert.equal((await s.read()).state, 'unavailable');
  }
  s.allowed = {};
  s.downloadUrl = 'https://f001.backblazeb2.com.evil.test';
  assert.equal((await s.read()).state, 'unavailable');
});

test('exactly one approved owner address, no request if unsafe or incomplete', async t => {
  const s = simulation(t);
  const { runWatch } = (await modules)[0];
  for (const value of ['', 'a@b.test,owner@example.test', 'owner@example.test\r\nBcc: a@b.test', 'x@bad']) {
    await assert.rejects(runWatch({ env: { ...env, NC_HEALTH_OWNER_EMAIL: value }, fetch: s.fetch }), /configuration/);
  }
  assert.equal(s.calls.length, 0);
});

test('opt in on canonical main only, no PR or push, read-only checkout, no artifacts', () => {
  const yml = readFileSync(join(__dirname, '../.github/workflows/owner-health-watch.yml'), 'utf8');
  assert.match(yml, /github\.repository == 'louay1992\/NatureCare'/);
  assert.match(yml, /github\.ref == 'refs\/heads\/main'/);
  assert.match(yml, /vars\.NC_HEALTH_WATCH_ENABLED == 'true'/);
  assert.match(yml, /environment: owner-health-monitor/);
  assert.match(yml, /permissions:\n  contents: read/);
  assert.match(yml, /persist-credentials: false/);
  assert.match(yml, /cancel-in-progress: false/);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /schedule:/);
  assert.doesNotMatch(yml, /pull_request|push:|write\b|inputs:|BACKUP_|SUPABASE_|upload-artifact|cache:/);
  for (const action of yml.matchAll(/uses: (\S+)/g)) assert.match(action[1], /@[a-f0-9]{40}$/);
});

test('owner page is probed at its documented path, separately from the admin console', async t => {
  const s = simulation(t);
  s.failures = ['control'];
  await s.run(0);
  assert.ok(s.calls.includes('https://control.nature-care.net/owner'));
  assert.ok(s.calls.includes('https://dashboard.nature-care.net/console'));
  const { incidents } = await s.read();
  assert.deepEqual(incidents.map(i => i.component), ['owner']);
  assert.match(s.mails[0].body.text, /المالك/);
  assert.doesNotMatch(s.mails[0].body.text, /الإدارة/);
});

test('newest recoveries retained even after a very long incident, active incidents never evicted', async t => {
  const s = simulation(t);
  for (let i = 0; i < 24; i++) {
    s.status = { database: 'down', accounts: 'down', files: 'down', jobs: 'late', functions: 'down' };
    s.failures = ['control', 'web', 'downloads', 'shop'];
    await s.run(i * 10);
    s.status = {};
    s.failures = ['control'];
    await s.run(i * 10 + 5);
  }
  const opened = (await s.read()).incidents;
  assert.equal(opened.length, 101);
  assert.equal(opened.find(i => i.component === 'owner').observations, 48);
  s.failures = [];
  await s.run(240);
  const resolved = (await s.read()).incidents;
  assert.equal(resolved.length, 100);
  assert.equal(resolved[0].component, 'owner');
  assert.equal(resolved[0].endedAt, date(240));
});

test('non-production CLI invocations stop before any network or secret access', () => {
  const { spawnSync } = require('node:child_process');
  const command = join(__dirname, '../scripts/health/watch.mjs');
  const production = { GITHUB_ACTIONS: 'true', NC_HEALTH_WATCH_ENABLED: 'true', GITHUB_REPOSITORY: 'louay1992/NatureCare',
    GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'schedule' };
  for (const override of [{ GITHUB_REF: 'refs/heads/draft' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { NC_HEALTH_WATCH_ENABLED: '' }, { GITHUB_REPOSITORY: 'other/NatureCare' }, { GITHUB_ACTIONS: '' }]) {
    const result = spawnSync(process.execPath, ['--import=data:text/javascript,globalThis.fetch=()=>process.exit(8)', command], {
      env: { ...env, ...production, ...override }, encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout + result.stderr, '');
  }
});

require('./health/notifications.cjs');
require('./health/probe.cjs');

function clock(t) {
  const s = simulation(t);
  let version = 0, data;
  const store = {
    getWithMetadata: async () => data ? { data: structuredClone(data), etag: String(version) } : null,
    async setJSON(_, value, options) {
      if (data ? options.onlyIfMatch !== String(version) : !options.onlyIfNew) return { modified: false };
      data = structuredClone(value);
      return { modified: true, etag: String(++version) };
    },
  };
  s.store = store;
  s.step = async (minute, role, delay = 0) => (await import('../scripts/health/cadence.mjs')).cycle({
    role, slot: Date.parse(date(minute)), env, fetch: s.fetch, store,
    now: () => Date.parse(date(minute)) + (role === 'tick' ? 0 : 120000) + delay,
  });
  s.sentinel = async minute => (await modules)[0].watchdog({
    env, fetch: s.fetch, now: () => Date.parse(date(minute)),
  });
  return s;
}

test('scheduler covers every five-minute slot for a day with one writer, no second healthy probe', async t => {
  const s = clock(t);
  await s.run(-5);
  s.calls.length = 0;
  for (let i = 0; i < 1440; i += 5) {
    const race = await Promise.all([s.step(i, 'tick'), s.step(i, 'tick')]);
    assert.deepEqual(race.sort(), ['complete', 'duplicate']);
    assert.equal(s.stored.checkedAt, date(i));
    assert.equal(await s.step(i, 'confirm'), 'verified');
    assert.equal(await s.step(i, 'confirm'), 'duplicate');
  }
  assert.equal(s.mails.length, 0);
  assert.equal(s.calls.filter(url => url.endsWith('/api/health')).length, 288);
  assert.equal(s.calls.filter(url => url.endsWith('/upload')).length, 288);
  assert.equal(await s.step(0, 'tick'), 'late');
  assert.equal(await s.step(1440, 'tick', 70000), 'late');
});

test('a transient failure clears in the second invocation, a sustained one carries its cause through recovery', async t => {
  const s = clock(t);
  await s.run(-5);
  s.failures = ['control'];
  assert.equal(await s.step(0, 'tick'), 'pending');
  assert.equal(s.stored.checkedAt, date(-5));
  s.failures = [];
  assert.equal(await s.step(0, 'confirm'), 'confirmed');
  assert.equal(s.mails.length, 0);
  s.failures = ['control'];
  assert.equal(await s.step(5, 'tick'), 'pending');
  const results = await Promise.all([s.step(5, 'confirm'), s.step(5, 'confirm')]);
  assert.deepEqual(results.sort(), ['confirmed', 'duplicate']);
  assert.equal(s.mails.length, 1);
  assert.match(s.mails[0].body.text, /00:02:00/);
  assert.equal(s.stored.incidents[0].reason, 'network');
  assert.equal(s.stored.incidents[0].startedAt, date(5));
  s.failures = [];
  assert.equal(await s.step(10, 'tick'), 'complete');
  assert.match(s.mails[1].body.text, /00:05:00/);
  assert.match(s.mails[1].body.text, /تعذّر الاتصال/);
  assert.equal(s.stored.incidents[0].state, 'resolved');
});

test('each timer detects its missing peer, and GitHub verifies freshness without writing or probing', async t => {
  const s = clock(t);
  await s.run(-5);
  await s.step(0, 'tick');
  await s.step(0, 'confirm');
  assert.equal(await s.step(5, 'confirm'), 'missed');
  const first = s.mails[0];
  assert.match(first.body.subject, /المراقبة/);
  const before = structuredClone(s.stored);
  s.calls.length = 0;
  await s.sentinel(8);
  assert.equal(s.mails.length, 1);
  await s.sentinel(9);
  assert.deepEqual(s.mails[1], first);
  assert.deepEqual(s.stored, before);
  assert.ok(s.calls.every(url => /backblazeb2\.com|resend\.com/.test(url)));
  await s.step(10, 'tick');
  await s.step(15, 'tick');
  assert.match(s.mails.at(-1).body.text, /تأخّر فحص تأكيد/);
  assert.equal(s.stored.checkedAt, date(15));
});

test('a failed handoff must never overwrite a missing history, and a failed notification stays queued', async t => {
  const s = clock(t);
  await assert.rejects(s.step(0, 'tick'), /storage/);
  assert.equal(s.stored, null);
  await s.run(1);
  await s.step(0, 'confirm');
  s.failures = ['shop'];
  await s.step(5, 'tick');
  s.mailDown = true;
  await assert.rejects(s.step(5, 'confirm'), /notification/);
  const rejected = s.mails.at(-1);
  assert.equal(s.stored.pending.length, 1);
  s.failures = [];
  s.mailDown = false;
  await s.step(10, 'tick');
  assert.deepEqual(s.mails.at(-2), rejected);
  assert.match(s.mails.at(-1).body.subject, /تعافي/);
  assert.equal(s.stored.pending.length, 0);
});

test('production site and enable switch required for both isolated scheduled functions', async () => {
  const { scheduled } = await import('../scripts/health/cadence.mjs');
  const tick = await import('../ops/owner-monitor/functions/health-tick.mjs');
  const confirm = await import('../ops/owner-monitor/functions/health-confirm.mjs');
  assert.deepEqual(tick.config, { schedule: '*/5 * * * *' });
  assert.deepEqual(confirm.config, { schedule: '2-59/5 * * * *' });
  for (const role of ['tick', 'confirm']) {
    for (const [kind, id, enabled] of [['deploy-preview', 'one', 'true'], ['production', 'two', 'true'], ['production', 'one', 'false']]) {
      const config = { ...env, NC_HEALTH_SITE_ID: 'one', NC_HEALTH_WATCH_ENABLED: enabled };
      await scheduled(role, null, { site: { id }, deploy: { context: kind } }, () => assert.fail('store access'), config);
    }
  }
});

test('scheduled handler accepts the observed start offsets and records a result distinct from an idle 204', async t => {
  const { scheduled, scheduledSlot } = await import('../scripts/health/cadence.mjs');
  const s = clock(t);
  await s.run(-5);
  s.calls.length = 0;
  const epoch = Date.parse(date(0));
  let now = epoch + 25724;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', s.fetch);
  const invoke = (role, next) => scheduled(role, json({ next_run: next }),
    { site: { id: 'one' }, deploy: { context: 'production' } }, () => s.store,
    { ...env, NC_HEALTH_SITE_ID: 'one', NC_HEALTH_WATCH_ENABLED: 'true' });
  assert.equal((await invoke('tick', date(5))).status, 200);
  assert.equal(s.stored.checkedAt, new Date(now).toISOString());
  assert.equal((await invoke('tick', date(5))).status, 208);
  now = epoch + 120000 + 34788;
  assert.equal((await invoke('confirm', new Date(epoch + 420000 + 34000).toISOString())).status, 200);
  assert.equal((await invoke('tick', date(5))).status, 409);
  assert.equal(s.calls.filter(x => x.endsWith('/api/health')).length, 1);
  assert.equal(s.calls.filter(x => x.endsWith('/upload')).length, 1);
  assert.equal(s.mails.length, 0);
  assert.equal(scheduledSlot('confirm', date(62)), Date.parse(date(55)));
  for (const next of [null, 'invalid', date(5), date(6)]) {
    assert.throws(() => scheduledSlot('confirm', next));
  }
});

test('the full minute and a bounded cold start fit before a separate retry with fresh data', async t => {
  const s = clock(t);
  await s.run(-5);
  assert.equal(await s.step(0, 'tick', -1), 'late');
  s.failures = ['control'];
  assert.equal(await s.step(0, 'tick', 69999), 'pending');
  assert.equal(await s.step(0, 'confirm', -1), 'late');
  s.failures = [];
  assert.equal(await s.step(0, 'confirm'), 'confirmed');
  assert.equal(s.stored.checkedAt, date(2));
  assert.equal(await s.step(5, 'tick', 59999), 'complete');
  assert.equal(await s.step(5, 'confirm', 69999), 'verified');
  assert.equal(await s.step(5, 'confirm', 70000), 'late');
  assert.equal(s.mails.length, 0);
  assert.equal(await s.step(15, 'tick'), 'complete');
  assert.equal(s.mails.length, 1);
  assert.match(s.mails[0].body.text, /لم تصل قراءة/);
  assert.equal(s.stored.checkedAt, date(15));
});

test('storage diagnostics distinguish authorization, restrictions and history without logging provider data', async t => {
  const { settings } = (await modules)[0];
  assert.deepEqual(settings({ ...env, NC_HEALTH_B2_WRITE_ID: ' write ', NC_HEALTH_B2_WRITE_KEY: 'writer\r\n' }),
    { bucket: env.NC_HEALTH_B2_BUCKET, id: 'write', key: 'writer' });
  const s = clock(t);
  const lines = [];
  t.mock.method(console, 'error', (...args) => lines.push(args));
  s.authRejected = true;
  await assert.rejects(s.step(0, 'tick'), /storage/);
  s.authRejected = false;
  s.allowed = { capabilities: ['readFiles'] };
  await assert.rejects(s.step(5, 'tick'), /storage/);
  s.allowed = {};
  await assert.rejects(s.step(10, 'tick'), /storage/);
  assert.deepEqual(lines, [
    ['Health storage', 'authorization', 401], ['Health storage', 'authorization', 200],
    ['Health storage', 'history-missing', 404],
  ]);
  assert.equal(s.stored, null);
  assert.equal(s.calls.filter(x => x.endsWith('/upload')).length, 0);
});
