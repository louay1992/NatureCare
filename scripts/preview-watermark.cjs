// Durable, per-channel rollback protection, independent of a force-pushed main branch.
// API contract: https://docs.github.com/en/rest/deployments/deployments
// Status contract: https://docs.github.com/en/rest/deployments/statuses
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const REPOSITORY = 'louay1992/NatureCare';
const ENVIRONMENT = 'naturecare-preview';
const CHANNELS = new Set(['marketer-preview', 'captain-preview']);
const API = 'https://api.github.com/repos/' + REPOSITORY;
const SHA = /^[a-f0-9]{40}$/;
const RUN = /^[1-9][0-9]{0,19}$/;

function refuse(reason) { throw Error('Preview watermark refused: ' + reason); }

function context(channel, sha, options) {
  const env = options.env || process.env;
  if (!CHANNELS.has(channel) || !SHA.test(sha || '')) refuse('the channel or source commit is invalid.');
  if (env.GITHUB_REPOSITORY !== REPOSITORY || env.GITHUB_SHA !== sha || !RUN.test(env.GITHUB_RUN_ID || ''))
    refuse('the source must match this repository and GitHub workflow run.');
  if (typeof env.GH_TOKEN !== 'string' || !env.GH_TOKEN.trim()) refuse('the protected GitHub deployment credential is unavailable.');
  const fetcher = options.fetch || globalThis.fetch;
  if (typeof fetcher !== 'function') refuse('the GitHub API transport is unavailable.');
  return { env, channel, sha, runId: env.GITHUB_RUN_ID, task: 'ota-' + channel, fetcher };
}

// Only a symbolic transport code (e.g. UND_ERR_SOCKET, ECONNRESET) is reported: never an error message, which may echo
// a header or credential.
function transportCode(error) {
  const code = error && ((error.cause && error.cause.code) || error.code);
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,39}$/.test(code) ? ' (' + code + ')' : '';
}

async function request(ctx, method, resource, body, expectedStatus) {
  // EAS runs through spawnSync and blocks the event loop for its whole publication; the pooled keep-alive socket can be
  // closed by GitHub meanwhile and is then reused dead. A read is safe to repeat once on a fresh attempt. A POST is never
  // repeated: its reservation or status may already exist in GitHub.
  const attempts = method === 'GET' ? 2 : 1;
  for (let attempt = 1; ; attempt++) {
    try { return await attemptRequest(ctx, method, resource, body, expectedStatus); }
    catch (error) {
      if (!error || !error.transport || attempt >= attempts) {
        if (error && error.transport) refuse('the GitHub API is unavailable; publication is blocked' + transportCode(error.transport) + '.');
        throw error;
      }
    }
  }
}

async function attemptRequest(ctx, method, resource, body, expectedStatus) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    let response;
    try {
      response = await ctx.fetcher(API + resource, {
        method, redirect: 'error', signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + ctx.env.GH_TOKEN,
          'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'NatureCare-preview-watermark',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) { throw { transport: error }; }
    if (response.status !== expectedStatus) refuse('the GitHub API rejected verification (HTTP ' + response.status + ').');
    let text;
    try { text = await response.text(); } catch { refuse('the GitHub API response could not be read.'); }
    if (text.length > 2 * 1024 * 1024) refuse('the GitHub API response exceeds the verification limit.');
    let value;
    try { value = JSON.parse(text); } catch { refuse('the GitHub API response is malformed.'); }
    return value;
  } finally { clearTimeout(timeout); }
}

function marker(value, ctx) {
  if (!value || typeof value !== 'object' || !Number.isSafeInteger(value.id) || value.id <= 0 ||
      value.task !== ctx.task || value.environment !== ENVIRONMENT || !SHA.test(value.sha || ''))
    refuse('a channel watermark is malformed; review it before publishing.');
  let payload = value.payload;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { refuse('a channel watermark payload is malformed.'); }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      Object.keys(payload).sort().join(',') !== 'channel,run_id,sha' ||
      payload.channel !== ctx.channel || payload.sha !== value.sha || !RUN.test(payload.run_id || '') ||
      typeof payload.run_id !== 'string' || value.ref !== value.sha)
    refuse('a channel watermark payload is unknown or inconsistent.');
  return { id: value.id, sha: value.sha, channel: ctx.channel, runId: payload.run_id };
}

function git(root, args, env) {
  const gitEnv = { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete gitEnv[key];
  return spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: gitEnv, timeout: 15000, maxBuffer: 1024 * 1024 });
}

function assertSource(root, ctx) {
  const result = git(root, ['rev-parse', '--verify', 'HEAD^{commit}'], ctx.env);
  if (result.error || result.status !== 0 || result.stdout.trim() !== ctx.sha)
    refuse('the checked-out source no longer matches the workflow run.');
}

function assertNotOlder(root, previous, ctx) {
  const known = git(root, ['cat-file', '-e', previous.sha + '^{commit}'], ctx.env);
  if (known.error || known.status !== 0) refuse('a recorded source is unknown locally; fetch complete history and review it.');
  const ancestor = git(root, ['merge-base', '--is-ancestor', previous.sha, ctx.sha], ctx.env);
  if (ancestor.error || ancestor.status !== 0)
    refuse('a recorded source is newer or diverges from this source; rollback is blocked.');
}

async function checkHistory(root, ctx) {
  const ids = new Set(), commits = new Set();
  for (let page = 1; page <= 100; page++) {
    const query = new URLSearchParams({ task: ctx.task, environment: ENVIRONMENT, per_page: '100', page: String(page) });
    const values = await request(ctx, 'GET', '/deployments?' + query, undefined, 200);
    if (!Array.isArray(values)) refuse('the channel watermark history is malformed.');
    for (const value of values) {
      if (!value || typeof value !== 'object' || typeof value.task !== 'string') refuse('the channel watermark history contains an unknown record.');
      // Normal Actions environment deployments have task=deploy and do not define the OTA watermark.
      if (value.task !== ctx.task || (typeof value.environment === 'string' && value.environment !== ENVIRONMENT)) continue;
      const previous = marker(value, ctx);
      if (ids.has(previous.id)) refuse('the channel watermark history changed during verification.');
      ids.add(previous.id);
      if (!commits.has(previous.sha)) {
        assertNotOlder(root, previous, ctx);
        commits.add(previous.sha);
      }
    }
    if (values.length < 100) return;
  }
  refuse('the channel watermark history exceeds the verification limit.');
}

async function writeStatus(receipt, state, ctx) {
  const value = await request(ctx, 'POST', '/deployments/' + receipt.id + '/statuses', {
    state, environment: ENVIRONMENT, auto_inactive: false,
    description: state === 'in_progress' ? 'Preview source reserved before publication.' :
      state === 'success' ? 'Preview publication completed.' : 'Preview publication failed or was interrupted.',
    log_url: 'https://github.com/' + REPOSITORY + '/actions/runs/' + ctx.runId,
  }, 201);
  if (!value || value.state !== state || !Number.isSafeInteger(value.id) || value.id <= 0)
    refuse('the deployment status receipt is malformed.');
}

/** Hold the workflow's per-channel concurrency lock across this reservation, EAS, and finish.
 * Every recorded attempt remains a floor, including failed/pending attempts and older pages.
 * Never retry a failed/uncertain POST here: its reservation may already exist in GitHub. */
async function reservePreviewWatermark(root, channel, sha, options = {}) {
  const ctx = context(channel, sha, options);
  let checkout;
  try { checkout = fs.realpathSync(root); } catch { refuse('the checkout is unavailable.'); }
  assertSource(checkout, ctx);
  await checkHistory(checkout, ctx);
  assertSource(checkout, ctx);
  const value = await request(ctx, 'POST', '/deployments', {
    ref: sha, task: ctx.task, environment: ENVIRONMENT, auto_merge: false,
    transient_environment: false, production_environment: false,
    description: 'NatureCare preview publication watermark.',
    payload: { sha, channel, run_id: ctx.runId },
    // required_contexts is intentionally omitted. GitHub's default checks remain mandatory.
  }, 201);
  const receipt = marker(value, ctx);
  if (receipt.sha !== sha || receipt.runId !== ctx.runId) refuse('the reserved watermark does not match this workflow.');
  await writeStatus(receipt, 'in_progress', ctx);
  return receipt;
}

async function finishPreviewWatermark(receipt, state, options = {}) {
  if (!receipt || !['success', 'failure'].includes(state) || !Number.isSafeInteger(receipt.id) || receipt.id <= 0)
    refuse('the publication result is invalid.');
  const ctx = context(receipt.channel, receipt.sha, options);
  if (receipt.runId !== ctx.runId) refuse('the watermark belongs to a different workflow run.');
  const current = marker(await request(ctx, 'GET', '/deployments/' + receipt.id, undefined, 200), ctx);
  if (current.id !== receipt.id || current.sha !== receipt.sha || current.runId !== receipt.runId)
    refuse('the deployment changed before its final status could be recorded.');
  await writeStatus(receipt, state, ctx);
}

module.exports = { reservePreviewWatermark, finishPreviewWatermark };
