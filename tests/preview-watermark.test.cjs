const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { reservePreviewWatermark, finishPreviewWatermark } = require('../scripts/preview-watermark.cjs');
const { assertReviewedMain } = require('../scripts/preview-publish-guard.cjs');

function git(cwd, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=Watermark Test', '-c', 'user.email=watermark@example.test', ...args], {
    cwd, encoding: 'utf8', timeout: 15000,
  });
  assert.equal(result.status, 0, 'Git fixture setup failed');
  return result.stdout.trim();
}

function repository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-watermark-'));
  const remote = path.join(dir, 'remote.git'), checkout = path.join(dir, 'checkout');
  git(dir, 'init', '--bare', '--initial-branch=main', remote);
  git(dir, 'clone', remote, checkout);
  const commits = [];
  for (const value of ['first', 'second', 'third']) {
    fs.writeFileSync(path.join(checkout, 'source.txt'), value + '\n');
    git(checkout, 'add', 'source.txt'); git(checkout, 'commit', '-m', value);
    commits.push(git(checkout, 'rev-parse', 'HEAD'));
  }
  git(checkout, 'push', '-u', 'origin', 'main');
  function env(sha = commits[2], runId = '1001') {
    return { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REPOSITORY: 'louay1992/NatureCare', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: sha,
      GITHUB_WORKFLOW_SHA: sha, GITHUB_RUN_ID: runId, GH_TOKEN: 'test-private-credential',
      GITHUB_WORKFLOW_REF: 'louay1992/NatureCare/.github/workflows/marketer-preview.yml@refs/heads/main' };
  }
  return { dir, checkout, commits, env, close: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function deployment(id, sha, channel = 'marketer-preview', runId = '1000') {
  return { id, sha, ref: sha, task: 'ota-' + channel, environment: 'naturecare-preview',
    payload: { sha, channel, run_id: runId } };
}

function api(initial = [], intercept) {
  const rows = structuredClone(initial), requests = [], statuses = [];
  let next = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1;
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
  const fetch = async (url, init) => {
    const address = new URL(url), method = init.method;
    assert.equal(address.origin, 'https://api.github.com');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-private-credential');
    assert.equal(init.redirect, 'error');
    const body = init.body ? JSON.parse(init.body) : undefined;
    const entry = { method, path: address.pathname, query: address.searchParams, body };
    requests.push(entry);
    const replacement = await intercept?.(entry, rows);
    if (replacement) return replacement;
    if (method === 'GET' && address.pathname.endsWith('/deployments')) {
      assert.match(address.searchParams.get('task'), /^ota-(marketer|captain)-preview$/);
      assert.equal(address.searchParams.get('environment'), 'naturecare-preview');
      const page = Number(address.searchParams.get('page'));
      // Include unrelated task=deploy fixture records to prove they cannot replace a watermark.
      return json(rows.slice((page - 1) * 100, page * 100));
    }
    const single = /\/deployments\/(\d+)$/.exec(address.pathname);
    if (method === 'GET' && single) return json(rows.find((row) => row.id === Number(single[1])));
    if (method === 'POST' && address.pathname.endsWith('/deployments')) {
      assert.equal(body.auto_merge, false);
      assert.equal(Object.hasOwn(body, 'required_contexts'), false, 'default GitHub checks must not be bypassed');
      assert.deepEqual(Object.keys(body.payload).sort(), ['channel', 'run_id', 'sha']);
      const value = deployment(next++, body.ref, body.payload.channel, body.payload.run_id);
      rows.unshift(value);
      return json(value, 201);
    }
    const status = /\/deployments\/(\d+)\/statuses$/.exec(address.pathname);
    if (method === 'POST' && status) {
      const value = { id: statuses.length + 1, ...body, deploymentId: Number(status[1]) };
      statuses.push(value);
      return json(value, 201);
    }
    throw Error('Unexpected test API request');
  };
  return { fetch, rows, requests, statuses };
}

test('publication reserves a source marker first and records success without disabling another channel', async () => {
  const repo = repository();
  try {
    const channel = 'marketer-preview', env = repo.env(), source = repo.commits[2];
    const remote = api([{ id: 90, task: 'deploy', environment: 'naturecare-preview', payload: {} },
      deployment(89, 'f'.repeat(40), 'captain-preview'), deployment(88, repo.commits[0])]);
    const receipt = await reservePreviewWatermark(repo.checkout, channel, source, { env, fetch: remote.fetch });
    assert.deepEqual(receipt, { id: 91, sha: source, channel, runId: env.GITHUB_RUN_ID });
    assert.deepEqual(remote.statuses.map((value) => value.state), ['in_progress']);
    assert.equal(remote.rows[0].sha, source, 'the durable floor exists before reserve returns to EAS');
    await finishPreviewWatermark(receipt, 'success', { env, fetch: remote.fetch });
    assert.deepEqual(remote.statuses.map((value) => value.state), ['in_progress', 'success']);
    for (const value of remote.statuses) {
      assert.equal(value.auto_inactive, false);
      assert.equal(value.environment, 'naturecare-preview');
    }
  } finally { repo.close(); }
});

test('a failed attempt remains a floor after main is force-pushed backwards', async () => {
  const repo = repository();
  try {
    const remote = api(), current = repo.env();
    const receipt = await reservePreviewWatermark(repo.checkout, 'marketer-preview', current.GITHUB_SHA, { env: current, fetch: remote.fetch });
    await finishPreviewWatermark(receipt, 'failure', { env: current, fetch: remote.fetch });
    git(repo.checkout, 'reset', '--hard', repo.commits[0]);
    git(repo.checkout, 'push', '--force', 'origin', 'main');
    const older = repo.env(repo.commits[0], '1002');
    assert.equal(assertReviewedMain(repo.checkout, older).commit, repo.commits[0], 'current-main alone cannot detect a force rollback');
    const before = remote.requests.filter((request) => request.method === 'POST').length;
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', older.GITHUB_SHA, { env: older, fetch: remote.fetch }), /rollback is blocked/);
    assert.equal(remote.requests.filter((request) => request.method === 'POST').length, before, 'no reservation/EAS can start for the older source');
    assert.equal(remote.statuses.at(-1).state, 'failure');
  } finally { repo.close(); }
});

test('every history page is checked, including a newer failed source behind older markers', async () => {
  const repo = repository();
  try {
    git(repo.checkout, 'checkout', '--detach', repo.commits[0]);
    const env = repo.env(repo.commits[0]);
    const values = Array.from({ length: 100 }, (_, index) => deployment(index + 1, repo.commits[0]));
    values.push({ ...deployment(101, repo.commits[1]), state: 'failure' });
    const remote = api(values);
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', env.GITHUB_SHA, { env, fetch: remote.fetch }), /rollback is blocked/);
    assert.ok(remote.requests.some((request) => request.query.get('page') === '2'));
    assert.equal(remote.requests.some((request) => request.method === 'POST'), false);
  } finally { repo.close(); }
});

test('unknown, malformed and contradictory markers fail closed', async () => {
  const repo = repository();
  try {
    const good = deployment(1, repo.commits[0]);
    for (const value of [
      deployment(1, 'f'.repeat(40)), { ...good, payload: {} }, { ...good, payload: '{broken' },
      { ...good, id: 0 }, { ...good, environment: undefined },
      { ...good, payload: { ...good.payload, sha: repo.commits[1] } },
      { ...good, payload: { ...good.payload, run_id: 'unexpected-identifier' } },
      { ...good, payload: { ...good.payload, extra: true } }, { ...good, ref: 'main' },
    ]) {
      const remote = api([value]);
      await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[2], { env: repo.env(), fetch: remote.fetch }), /Preview watermark refused/);
      assert.equal(remote.requests.some((request) => request.method === 'POST'), false);
    }
    const stringPayload = api([{ ...good, payload: JSON.stringify(good.payload) }]);
    await reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[2], { env: repo.env(), fetch: stringPayload.fetch });
    assert.equal(stringPayload.rows.length, 2, 'both documented GitHub payload encodings are supported');
  } finally { repo.close(); }
});

test('API failures and required status checks stop publication without leaking response text', async () => {
  const repo = repository();
  try {
    const credential = 'test-private-credential';
    for (const [phase, status] of [['list', 403], ['create', 409], ['create', 422], ['create', 202], ['progress', 503]]) {
      const remote = api([], (request) => {
        const match = phase === 'list' ? request.method === 'GET' : phase === 'create' ? request.path.endsWith('/deployments') && request.method === 'POST' : request.path.endsWith('/statuses');
        return match ? new Response(credential, { status }) : undefined;
      });
      await assert.rejects(reservePreviewWatermark(repo.checkout, 'captain-preview', repo.commits[2], { env: repo.env(), fetch: remote.fetch }), (error) => {
        assert.match(error.message, /Preview watermark refused/);
        assert.ok(!error.message.includes(credential));
        return true;
      });
    }
    const malformed = api([], () => new Response('{broken-json', { status: 200 }));
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[2], { env: repo.env(), fetch: malformed.fetch }), /malformed/);
    const unreachable = async () => { throw Error(credential); };
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[2], { env: repo.env(), fetch: unreachable }), (error) => {
      assert.ok(!error.message.includes(credential)); return true;
    });
  } finally { repo.close(); }
});

test('a read survives one dead pooled socket after EAS; a POST is never repeated and only a symbolic code is reported', async () => {
  const repo = repository();
  try {
    const env = repo.env(), remote = api([]);
    const receipt = await reservePreviewWatermark(repo.checkout, 'captain-preview', repo.commits[2], { env, fetch: remote.fetch });
    const socket = () => Object.assign(TypeError('fetch failed ' + env.GH_TOKEN), { cause: { code: 'UND_ERR_SOCKET' } });
    let dropped = 0;
    const onceDead = async (url, init) => {
      if (init.method === 'GET' && !dropped++) throw socket();
      return remote.fetch(url, init);
    };
    await finishPreviewWatermark(receipt, 'success', { env, fetch: onceDead });
    assert.equal(dropped, 2, 'the first read failed and was attempted again');
    assert.deepEqual(remote.statuses.map((value) => value.state), ['in_progress', 'success']);
    const posts = [];
    const deadPost = async (url, init) => {
      if (init.method === 'POST') { posts.push(url); throw socket(); }
      return remote.fetch(url, init);
    };
    const second = await reservePreviewWatermark(repo.checkout, 'captain-preview', repo.commits[2], { env, fetch: remote.fetch });
    await assert.rejects(finishPreviewWatermark(second, 'failure', { env, fetch: deadPost }), (error) => {
      assert.match(error.message, /GitHub API is unavailable; publication is blocked \(UND_ERR_SOCKET\)/);
      assert.ok(!error.message.includes(env.GH_TOKEN), 'no error message or credential is echoed');
      return true;
    });
    assert.equal(posts.length, 1, 'a status POST is never repeated');
  } finally { repo.close(); }
});

test('final statuses cannot be applied to a different run, channel or mutated receipt', async () => {
  const repo = repository();
  try {
    const env = repo.env(), remote = api();
    const receipt = await reservePreviewWatermark(repo.checkout, 'captain-preview', repo.commits[2], { env, fetch: remote.fetch });
    await assert.rejects(finishPreviewWatermark({ ...receipt, runId: '9999' }, 'success', { env, fetch: remote.fetch }), /different workflow run/);
    await assert.rejects(finishPreviewWatermark({ ...receipt, channel: 'marketer-preview' }, 'success', { env, fetch: remote.fetch }), /malformed/);
    remote.rows[0].payload.sha = repo.commits[0];
    await assert.rejects(finishPreviewWatermark(receipt, 'success', { env, fetch: remote.fetch }), /inconsistent/);
    assert.deepEqual(remote.statuses.map((value) => value.state), ['in_progress']);
  } finally { repo.close(); }
});

test('untrusted source, credentials or channel are rejected before API activity', async () => {
  const repo = repository();
  try {
    const remote = api();
    for (const altered of [{ GH_TOKEN: '' }, { GITHUB_REPOSITORY: 'someone/repo' }, { GITHUB_RUN_ID: 'unknown' }, { GITHUB_SHA: repo.commits[0] }]) {
      await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[2], { env: { ...repo.env(), ...altered }, fetch: remote.fetch }), /Preview watermark refused/);
    }
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'production', repo.commits[2], { env: repo.env(), fetch: remote.fetch }), /channel/);
    await assert.rejects(reservePreviewWatermark(repo.checkout, 'marketer-preview', repo.commits[0], { env: repo.env(repo.commits[0]), fetch: remote.fetch }), /checked-out source/);
    assert.equal(remote.requests.length, 0);
  } finally { repo.close(); }
});

for (const app of ['marketer', 'captain']) {
  test(app + ' publisher awaits the failure status before exiting after a synchronous EAS failure', async () => {
    // Run the real entry point with I/O dependencies stubbed, including a delayed status API.
    // Neither an EAS error nor a subsequent status outage may exit before the awaited receipt attempt.
    for (const statusOutage of [false, true]) {
      const events = [], errors = [], sha = 'a'.repeat(40), privateOutput = 'do-not-print-private-output';
      const root = path.resolve(__dirname, '..');
      const receipt = { id: 1, sha, channel: app + '-preview', runId: '1001' };
      const spec = { channel: receipt.channel, versionCode: 10302 };
      let release;
      const waiting = new Promise((resolve) => { release = resolve; });
      const runner = {
        argv: ['node', app + '-preview.cjs', 'update'],
        env: { EXPO_PUBLIC_MARKETER_PREVIEW: '1', EXPO_TOKEN: 'test-expo-token',
          MARKETER_PREVIEW_BUILD_NUMBER: String(spec.versionCode) },
        exit() { assert.fail('process.exit must not interrupt an awaited watermark status'); },
      };
      const imports = {
        'node:path': path,
        'node:fs': { existsSync: () => true, readFileSync: () => JSON.stringify({ expo: {} }) },
        'node:child_process': { spawnSync: () => {
          events.push('eas');
          return { status: 1, stderr: privateOutput, stdout: '', error: Error(privateOutput) };
        } },
        './preview-publish-guard.cjs': {
          assertReviewedMain: () => ({ commit: sha }),
        },
        './shared-preview-config.cjs': { loadPreview: () => ({ supabaseUrl: 'https://preview.test', supabaseAnonKey: 'public-key' }) },
        './verify-preview-runtime.cjs': {
          previewSpec: () => spec, configEnvironment: () => ({}),
          readPreviewEnvironment: async () => [], validateRemoteEnvironment() {}, previewSyncCommands: () => [],
          verifyPreviewRuntime: async () => ({ customOtaSigning: false }),
          previewPublishCommand: () => ['update'],
        },
        './preview-watermark.cjs': {
          reservePreviewWatermark: async () => { events.push('reserve'); return receipt; },
          finishPreviewWatermark: async (saved, state) => {
            assert.equal(saved, receipt);
            assert.equal(state, 'failure', 'failed EAS cannot be marked successful');
            events.push('failure-start');
            await waiting;
            events.push('failure-finished');
            if (statusOutage) throw Error(privateOutput);
          },
        },
        [path.join(root, 'apps/marketer/app.config.js')]: () => ({ version: '1.3.2' }),
      };
      const source = fs.readFileSync(path.join(root, 'scripts', app + '-preview.cjs'), 'utf8');
      const completed = vm.runInNewContext(source, {
        __dirname: path.join(root, 'scripts'), process: runner,
        console: { log() {}, error: (message) => errors.push(String(message)) },
        require: (name) => { assert.ok(Object.hasOwn(imports, name), 'unexpected publisher import: ' + name); return imports[name]; },
      }, { filename: app + '-preview.cjs' });
      try {
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(events, ['reserve', 'eas', 'failure-start']);
        assert.equal(runner.exitCode, undefined, 'failure receipt is still in flight');
      } finally { release(); }
      await completed;
      assert.deepEqual(events, ['reserve', 'eas', 'failure-start', 'failure-finished']);
      assert.equal(runner.exitCode, 1);
      assert.ok(errors.every((message) => !message.includes(privateOutput)), 'neither EAS nor API errors expose their output');
      assert.ok(errors.some((message) => message.includes('Expo preview operation failed')));
      assert.equal(errors.some((message) => message.includes('watermark remains in place')), statusOutage);
    }
  });
}
