// Shared preview publication gates. Keep secrets out of every returned value and error.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const REPOSITORY = 'louay1992/NatureCare';
const WORKFLOW = REPOSITORY + '/.github/workflows/marketer-preview.yml@refs/heads/main';

function fail(reason) {
  throw Error('Preview publication refused: ' + reason);
}

function realFilePath(value, description) {
  if (typeof value !== 'string' || !value.trim()) fail(description + ' is missing.');
  try { return fs.realpathSync(value); } catch { fail(description + ' is unavailable.'); }
}

function git(root, args, env) {
  const gitEnv = { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' };
  // A runner's optional git overrides must not redirect validation to a different worktree/index.
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete gitEnv[key];
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8', env: gitEnv, timeout: 45000, maxBuffer: 4 * 1024 * 1024,
  });
  // Git errors can contain credential-bearing remote URLs. Deliberately never echo their output.
  if (result.error || result.status !== 0) fail('Git verification failed; no publication is allowed.');
  return result.stdout.trim();
}

/** Call immediately before every sync/build/update mutation, while holding the channel's CI concurrency lock. */
function assertReviewedMain(root, env = process.env) {
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    fail('only the protected manual GitHub Actions workflow may publish.');
  if (env.GITHUB_REPOSITORY !== REPOSITORY || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_WORKFLOW_REF !== WORKFLOW)
    fail('the repository, main ref and publication workflow must match.');
  if (!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA || '')) fail('the source commit is missing or invalid.');
  if (env.GITHUB_WORKFLOW_SHA && env.GITHUB_WORKFLOW_SHA !== env.GITHUB_SHA)
    fail('the workflow and source must come from the same reviewed main commit.');
  const checkout = realFilePath(root, 'Checkout');
  if (realFilePath(git(checkout, ['rev-parse', '--show-toplevel'], env), 'Git root') !== checkout)
    fail('validation must run against the repository root.');
  const clean = () => {
    if (git(checkout, ['status', '--porcelain=v1', '--untracked-files=all'], env))
      fail('the reviewed source tree must be clean.');
  };
  clean();
  if (git(checkout, ['rev-parse', '--verify', 'HEAD^{commit}'], env) !== env.GITHUB_SHA)
    fail('the checked-out commit does not match this workflow run.');
  // A rerun from an older main commit must not replace a newer update on the same preview channel.
  git(checkout, ['fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'], env);
  const current = git(checkout, ['rev-parse', '--verify', 'refs/remotes/origin/main^{commit}'], env);
  if (current !== env.GITHUB_SHA || git(checkout, ['rev-parse', '--verify', 'HEAD^{commit}'], env) !== current)
    fail('this source is no longer the current main commit; start a new run.');
  clean();
  return { commit: current, repository: REPOSITORY, branch: 'main' };
}

module.exports = { assertReviewedMain };
