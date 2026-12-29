const assert = require('node:assert/strict');
const { test } = require('node:test');
const monitor = import('../../scripts/health/probe.mjs');
const secret = 'never-persist-this';
const names = ['database', 'accounts', 'files', 'functions', 'jobs'];
const endpoints = [
  'https://dashboard.nature-care.net/api/health', 'https://dashboard.nature-care.net/console',
  'https://control.nature-care.net/owner', 'https://web.nature-care.net/',
  'https://shop.nature-care.net/', 'https://downloads.nature-care.net/',
];
const get = (parts, name) => parts.find(p => p.name === name);

function source({ states = {}, fail = {}, body } = {}) {
  return async url => {
    const key = ['health', 'site', 'owner', 'web', 'shop', 'downloads'][endpoints.indexOf(url)];
    if (fail[key] === 'timeout') throw new DOMException(secret, 'TimeoutError');
    if (fail[key] === 'network') throw new Error(secret);
    if (fail[key]) return new Response(secret, { status: fail[key] });
    if (key !== 'health') return new Response(null);
    if (body) return Response.json(body);
    const ok = states.database !== 'down' && states.accounts !== 'down';
    return Response.json({
      ok, detail: secret,
      parts: names.map(name => ({ name, state: states[name] ?? 'ok', ms: 23, details: secret })),
    }, { status: ok ? 200 : 503 });
  };
}

test('healthy probe uses only the six fixed public endpoints, once, without redirects or credentials', async () => {
  const { probe } = await monitor;
  const calls = [];
  const result = await probe((url, init) => {
    calls.push([url, init]);
    return source()(url);
  }, { sleep: assert.fail });
  assert.deepEqual(calls.map(([url]) => url), endpoints);
  for (const [i, [, init]] of calls.entries()) {
    assert.equal(init.method, i === 0 ? 'GET' : 'HEAD');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.headers, undefined);
  }
  assert.equal(result.length, 10);
  assert.ok(result.every(p => p.state === 'ok' && !p.reason && !p.target));
  assert.ok(!JSON.stringify(result).includes(secret));
});

test('one failed attempt recovers after the shared 15-second cache has expired', async () => {
  const { probe } = await monitor;
  const durations = [];
  let round = 0;
  const result = await probe(url => {
    if (url === endpoints[0]) round++;
    return source(round === 1 ? { fail: { owner: 'timeout', health: 499 } } : {})(url);
  }, { sleep: async ms => durations.push(ms) });
  assert.equal(round, 2);
  assert.equal(durations.length, 1);
  assert.ok(durations[0] > 15000);
  assert.ok(result.every(p => p.state === 'ok' && !p.reason));
});

test('confirmed HTTP failure targets health separately from the console, with unknown backend states', async () => {
  const { sample, confirm, needsRetry, readings } = await monitor;
  const sole = await sample(source({ fail: { health: 'timeout', owner: 'network' } }));
  const first = JSON.parse(JSON.stringify(sole));
  assert.ok(!JSON.stringify(first).includes(secret));
  assert.ok(needsRetry(first));
  assert.throws(() => readings(first));
  const second = await sample(source({ fail: { health: 499, owner: 'timeout' } }), { now: () => 100 });
  const result = confirm(first, second);
  assert.deepEqual(get(result, 'site'), { name: 'site', state: 'down', ms: 0, reason: 'http-499', target: 'health' });
  assert.deepEqual(get(result, 'owner'), { name: 'owner', state: 'down', ms: 0, reason: 'timeout' });
  assert.ok(names.every(name => get(result, name).state === 'unknown'));
  const page = await sample(source({ fail: { site: 502 } }));
  assert.equal(get(confirm(page, page), 'site').target, 'page');
  assert.equal(get(confirm(first, page), 'site').state, 'unknown');
  assert.equal(get(confirm(page, first), 'site').state, 'unknown');
});

test('only repeated failures of the same service count, even under a valid 503', async () => {
  const { sample, confirm, needsRetry } = await monitor;
  const first = await sample(source({ states: { database: 'down', files: 'down', jobs: 'late' } }));
  const second = await sample(source({ states: { database: 'down', accounts: 'down', files: 'unknown', jobs: 'late' } }));
  assert.ok(needsRetry(first));
  assert.ok(!JSON.stringify(first).includes(secret));
  const result = confirm(first, second);
  assert.equal(get(result, 'site').state, 'ok');
  assert.equal(get(result, 'database').reason, 'down');
  assert.equal(get(result, 'jobs').reason, 'late');
  assert.equal(get(result, 'accounts').state, 'unknown');
  assert.equal(get(result, 'files').state, 'unknown');
  const high = await sample(source({ states: { database: 'high' } }));
  assert.ok(needsRetry(high));
  assert.equal(get(confirm(high, high), 'database').reason, 'high');
  const absent = await sample(source({ fail: { health: 'network' } }));
  assert.equal(get(confirm(absent, first), 'database').state, 'unknown');
  assert.equal(get(confirm(first, absent), 'database').state, 'unknown');
});

test('invalid public answers and corrupted pending samples cannot forge a reason or count as recovery', async () => {
  const { sample, confirm, needsRetry } = await monitor;
  const clean = await sample(source());
  const parts = clean.health.parts;
  for (const body of [
    { ok: true, parts: [...parts, parts[0]] }, { ok: true, parts: parts.map(() => parts[0]) },
    { ok: false, parts }, { ok: true, parts: [{ ...parts[0], state: secret }, ...parts.slice(1)] },
  ]) {
    const failed = await sample(source({ body }));
    assert.equal(failed.health.reason, 'invalid');
    assert.ok(!JSON.stringify(failed).includes(secret));
    assert.equal(get(confirm(failed, failed), 'site').reason, 'invalid');
  }
  const bad = await sample(source({ fail: { health: 'timeout', web: 'network' } }));
  bad.health.reason = secret;
  assert.throws(() => confirm(bad, clean));
  bad.health.reason = 'network';
  bad.pages[2].reason = 'http-502\n' + secret;
  assert.throws(() => needsRetry(bad));
  assert.throws(() => confirm(clean, bad));
});
