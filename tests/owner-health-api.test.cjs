// Everything crossing a network boundary is simulated. No service role, real project token, or live endpoint.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const api = import('../netlify/owner-health.mjs');
const leak = 'PRIVATE_SAMPLE';
const session = 'Bearer owner.test.token';
const anon = 'PUBLIC_TEST_KEY';
const secrets = {
  NC_HEALTH_METRICS_TOKEN: 'METRICS_TEST_TOKEN', NC_HEALTH_B2_READ_ID: 'B2_READER_TEST',
  NC_HEALTH_B2_READ_KEY: 'B2_KEY_TEST', NC_HEALTH_B2_BUCKET: 'private-test-bucket',
};
const json = (value, status = 200) => Response.json(value, { status });
const project = letter => ({ supabaseUrl: 'https://' + letter.repeat(20) + '.supabase.co', supabaseAnonKey: anon });
const request = (token = session, method = 'GET') => new Request('https://test.invalid/api/owner-health',
  { method, headers: token ? { authorization: token } : {} });
const rpc = p => p.supabaseUrl + '/rest/v1/rpc/owner_has_strong_session';
const metrics = letter => 'https://api.supabase.com/v1/projects/' + letter.repeat(20) + '/analytics/metrics';
const authorize = 'https://api.backblazeb2.com/b2api/v4/b2_authorize_account';
const object = 'https://f001.backblazeb2.com/file/private-test-bucket/naturecare-health/watch.json';

async function inspect(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('netlify-cdn-cache-control'), 'no-store');
  assert.equal(response.headers.get('vary'), 'Authorization');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const body = await response.text();
  const visible = body + JSON.stringify([...response.headers]);
  for (const value of [session, anon, leak, ...Object.values(secrets), 'https://', 'supabase_project_ref', 'pending']) {
    assert.equal(visible.includes(value), false, 'Unexpected information in owner response');
  }
  if (status === 200) return JSON.parse(body);
  assert.equal(body, '');
}

function storeAuth() {
  return json({ authorizationToken: 'simulated-read', apiInfo: { storageApi: {
    downloadUrl: 'https://f001.backblazeb2.com', allowed: { namePrefix: 'naturecare-health/', capabilities: ['readFiles'],
      buckets: [{ name: secrets.NC_HEALTH_B2_BUCKET, id: 'watch-only' }] },
  } } });
}

function history() {
  const checkedAt = '2026-01-01T00:05:00.000Z';
  const startedAt = '2026-01-01T00:00:00.000Z';
  const names = ['site','owner','shop','web','downloads','accounts','database','files','jobs','functions'];
  return json({ version: 1, checkedAt, pending: [{ note: leak }], detail: leak,
    components: names.map(name => ({ name, state: 'ok', ms: 4, detail: leak })),
    incidents: [{ id: 'web-' + Date.parse(startedAt), component: 'web', state: 'resolved',
      startedAt, endedAt: checkedAt, observations: 1, detail: leak }],
  });
}

test('metrics are numeric only, scoped to database hosts, excluding guest time and loopback traffic', async () => {
  const { counters } = await api;
  const body = [
    '# TYPE node_cpu_seconds_total counter',
    'node_cpu_seconds_total{cpu="0",mode="idle",supabase_project_ref="target",service_type="db"} 4.5e2',
    'node_cpu_seconds_total{cpu="1",mode="idle",service_type="db"} 50 1670000000000',
    'node_cpu_seconds_total{cpu="0",mode="user"} 75.5',
    'node_cpu_seconds_total{cpu="1",mode="system"} 24.5',
    'node_cpu_seconds_total{cpu="0",mode="guest"} 600',
    'node_cpu_seconds_total{cpu="0",mode="guest_nice"} 600',
    'node_cpu_seconds_total{mode="idle",supabase_project_ref="other"} 999',
    'node_cpu_seconds_total{mode="idle",service_type="auth"} 999',
    'node_memory_MemTotal_bytes{host="PRIVATE_SAMPLE"} 1024',
    'node_memory_MemAvailable_bytes{} 600',
    'node_memory_MemAvailable_bytes{supabase_project_ref="other"} 13',
    'node_filesystem_size_bytes{mountpoint="/"} 8192',
    'node_filesystem_avail_bytes{mountpoint="/"} 8191',
    'node_filesystem_size_bytes{mountpoint="/var/lib/postgresql/data"} 4096',
    'node_filesystem_avail_bytes{mountpoint="/var/lib/postgresql/data"} 1024',
    'node_network_transmit_bytes_total{device="eth0"} 1e4',
    'node_network_transmit_bytes_total{device="eth1"} 1.25e3',
    'node_network_transmit_bytes_total{device="lo"} 80000',
    'node_network_transmit_bytes_total{device="eth0",service_type="edge"} 999',
    'pg_stat_statements_calls_total{query="PRIVATE_SAMPLE"} 70',
  ];
  assert.deepEqual(counters(body.join('\n'), 'target'), {
    cpu: { idle: 500, total: 600 }, ram: { size: 1024, available: 600 },
    disk: { size: 4096, available: 1024 }, transmitted: 11250,
  });
});

test('incomplete or impossible resource readings stay unknown, a real zero remains valid', async () => {
  const { counters } = await api;
  const bad = [
    'node_cpu_seconds_total{mode="user"} 12',
    'node_memory_MemTotal_bytes{} 100',
    'node_memory_MemAvailable_bytes{} 150',
    'node_filesystem_size_bytes{mountpoint="/data"} 300',
    'node_filesystem_avail_bytes{mountpoint="/"} 10',
    'node_network_transmit_bytes_total{device="eth0"} -1',
    'node_network_transmit_bytes_total{device="eth0"} 1e999',
    'node_network_transmit_bytes_total{device="eth0"} NaN',
  ].join('\n');
  assert.deepEqual(counters(bad, 'target'), { cpu: null, ram: null, disk: null, transmitted: null });
  assert.equal(counters('node_network_transmit_bytes_total{device="eth0"} 0', 'target').transmitted, 0);
});

test('rejects a wrong method and absent, malformed or ambiguous tokens without requesting any service', async () => {
  const { ownerHealth } = await api;
  let calls = 0;
  const options = { project: project('a'), env: secrets, fetch: async () => { calls++; throw Error(leak); } };
  await inspect(await ownerHealth(request(session, 'POST'), options), 405);
  for (const value of ['', 'Basic token', 'Bearer ', 'Bearer one, Bearer two', 'Bearer xx yy']) {
    await inspect(await ownerHealth(request(value), options), 401);
  }
  assert.equal(calls, 0);
});

test('only an explicit true from the live owner + AAL2 RPC unlocks private providers', async () => {
  const { ownerHealth } = await api;
  const p = project('b');
  for (const [answer, expected] of [
    [json(false), 403], [json(null), 403], [json('true'), 403], [json({ ok: true }), 403],
    [json(leak, 401), 401], [json(leak, 403), 403], [json(leak, 429), 503],
    [new Response(leak), 503], [null, 503],
  ]) {
    const calls = [];
    const response = await ownerHealth(request(), { project: p, env: secrets, fetch: async (url, options) => {
      calls.push({ url, options });
      if (!answer) throw Error(leak);
      return answer;
    } });
    await inspect(response, expected);
    assert.deepEqual(calls.map(c => c.url), [rpc(p)]);
    const { options } = calls[0];
    const headers = new Headers(options.headers);
    assert.equal(options.method, 'POST');
    assert.equal(options.body, '{}');
    assert.equal(headers.get('authorization'), session);
    assert.equal(headers.get('apikey'), anon);
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.doesNotMatch(JSON.stringify(options), /METRICS_TEST_TOKEN|B2_KEY_TEST/);
  }
});

test('independent providers, protected history after recovery, and no credential forwarding between providers', async () => {
  const { ownerHealth } = await api;
  for (const [letter, metricsState, watchState] of [
    ['c','ready','ready'], ['d','unavailable','ready'], ['e','ready','unavailable'], ['f','unavailable','unavailable'],
  ]) {
    const p = project(letter);
    const calls = [];
    const response = await ownerHealth(request(), { project: p, env: secrets, fetch: async (url, options) => {
      calls.push({ url, options });
      if (url === rpc(p)) return json(true);
      if (url === metrics(letter)) return metricsState === 'ready'
        ? new Response('node_network_transmit_bytes_total{device="eth0",host="' + leak + '"} 42')
        : new Response(leak, { status: 503 });
      if (url === authorize) return storeAuth();
      if (url === object && watchState === 'ready') return history();
      throw Error(leak);
    } });
    const data = await inspect(response, 200);
    assert.equal(data.metrics.state, metricsState);
    assert.equal(data.watch.state, watchState);
    if (metricsState === 'ready') assert.equal(data.metrics.transmitted, 42);
    else assert.deepEqual(data.metrics, { state: 'unavailable' });
    if (watchState === 'ready') assert.equal(data.watch.incidents[0].state, 'resolved');
    else assert.deepEqual(data.watch.incidents, []);
    assert.equal(calls[0].url, rpc(p));
    const expected = new Map([
      [rpc(p), session], [metrics(letter), 'Bearer ' + secrets.NC_HEALTH_METRICS_TOKEN],
      [authorize, 'Basic ' + Buffer.from('B2_READER_TEST:B2_KEY_TEST').toString('base64')], [object, 'simulated-read'],
    ]);
    assert.deepEqual(calls.map(c => c.url).sort(), [...expected.keys()].sort());
    for (const { url, options } of calls) {
      const headers = new Headers(options.headers);
      assert.equal(headers.get('authorization'), expected.get(url));
      if (url !== rpc(p)) assert.equal(headers.get('apikey'), null);
      assert.equal(options.redirect, 'error');
      assert.ok(options.signal instanceof AbortSignal);
    }
  }
});

test('coalesces simultaneous metric reads but checks every session, including revoked and cached requests', async () => {
  const { ownerHealth } = await api;
  const p = project('g');
  let authorized = true, checks = 0, samples = 0;
  const options = { project: p, env: { NC_HEALTH_METRICS_TOKEN: secrets.NC_HEALTH_METRICS_TOKEN }, fetch: async url => {
    if (url === rpc(p)) { checks++; return json(authorized); }
    if (url === metrics('g')) { samples++; return new Response('node_network_transmit_bytes_total{device="eth0"} 100'); }
    throw Error(leak);
  } };
  const [one, two] = await Promise.all([ownerHealth(request(), options), ownerHealth(request(), options)]);
  const result = await inspect(one, 200);
  assert.equal(result.metrics.state, 'ready');
  assert.deepEqual(await inspect(two, 200), result);
  authorized = false;
  await inspect(await ownerHealth(request(), options), 403);
  assert.equal(checks, 3);
  assert.equal(samples, 1);
});

test('empty, unrelated or malformed metrics never become a healthy resource reading', async () => {
  const { ownerHealth } = await api;
  const p = project('h');
  const result = await inspect(await ownerHealth(request(), { project: p, env: { NC_HEALTH_METRICS_TOKEN: 'test' },
    fetch: async url => url === rpc(p) ? json(true) : new Response('pg_statement{note="PRIVATE_SAMPLE"} 1'),
  }), 200);
  assert.equal(result.metrics.state, 'unavailable');
  assert.equal(result.watch.state, 'disabled');
});

test('Netlify preview and local contexts cannot read production metrics, history or credentials', async t => {
  const original = { fetch: globalThis.fetch, config: globalThis.DELIVERY_CONFIG };
  const saved = Object.fromEntries(Object.keys(secrets).map(k => [k, process.env[k]]));
  t.after(() => {
    globalThis.fetch = original.fetch;
    globalThis.DELIVERY_CONFIG = original.config;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { default: handler, config } = await import('../netlify/functions/owner-health.mjs');
  const preview = require('../config/shared-preview.public.json');
  assert.equal(config.path, '/api/owner-health');
  assert.deepEqual(config.method, ['GET']);
  assert.ok(config.rateLimit.windowSize > 0 && config.rateLimit.windowLimit > 0);
  assert.deepEqual(config.rateLimit.aggregateBy, ['ip']);
  const production = project('i');
  globalThis.DELIVERY_CONFIG = production;
  Object.assign(process.env, secrets);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url === rpc(preview) || url === rpc(production)) return json(true);
    if (url === metrics('i')) return new Response('node_network_transmit_bytes_total{device="eth0"} 77');
    if (url === authorize) return storeAuth();
    if (url === object) return history();
    throw Error(leak);
  };
  const live = await inspect(await handler(request(), { deploy: { context: 'production' } }), 200);
  assert.equal(live.metrics.transmitted, 77);
  assert.equal(live.watch.state, 'ready');
  assert.equal(calls[0].url, rpc(production));
  for (const context of ['deploy-preview', 'branch-deploy', 'dev', undefined]) {
    calls.length = 0;
    const result = await inspect(await handler(request(), { deploy: { context } }), 200);
    assert.equal(result.metrics.state, 'disabled');
    assert.equal(result.watch.state, 'disabled');
    assert.deepEqual(calls.map(c => c.url), [rpc(preview)]);
    assert.ok(new Headers(calls[0].options.headers).get('apikey') === preview.supabaseAnonKey);
  }
});
