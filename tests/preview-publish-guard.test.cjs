const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { assertReviewedMain } = require('../scripts/preview-publish-guard.cjs');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, command + ' fixture setup failed');
  return result.stdout.trim();
}
const git = (cwd, ...args) => run('git', ['-c', 'user.name=Preview Guard Test', '-c', 'user.email=preview-guard@example.test', ...args], cwd);
function repository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-preview-guard-'));
  const remote = path.join(dir, 'remote.git'), checkout = path.join(dir, 'checkout');
  git(dir, 'init', '--bare', '--initial-branch=main', remote);
  git(dir, 'clone', remote, checkout);
  fs.writeFileSync(path.join(checkout, 'source.txt'), 'reviewed source\n');
  git(checkout, 'add', 'source.txt');
  git(checkout, 'commit', '-m', 'reviewed source');
  git(checkout, 'push', '-u', 'origin', 'main');
  const commit = git(checkout, 'rev-parse', 'HEAD');
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REPOSITORY: 'louay1992/NatureCare',
    GITHUB_REF: 'refs/heads/main', GITHUB_SHA: commit, GITHUB_WORKFLOW_SHA: commit,
    GITHUB_WORKFLOW_REF: 'louay1992/NatureCare/.github/workflows/marketer-preview.yml@refs/heads/main',
  };
  return { dir, remote, checkout, commit, env, close: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('preview mutations accept only a clean current-main checkout of the protected dispatch', () => {
  const repo = repository();
  try {
    assert.deepEqual(assertReviewedMain(repo.checkout, repo.env), { commit: repo.commit, repository: 'louay1992/NatureCare', branch: 'main' });
    git(repo.checkout, 'checkout', '--detach', 'HEAD');
    assert.equal(assertReviewedMain(repo.checkout, repo.env).commit, repo.commit, 'normal detached GitHub checkout works');
    for (const changed of [
      { GITHUB_ACTIONS: 'false' }, { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_REF: 'refs/heads/feature' },
      { GITHUB_REPOSITORY: 'someone/NatureCare' }, { GITHUB_SHA: 'a'.repeat(40), GITHUB_WORKFLOW_SHA: 'a'.repeat(40) },
      { GITHUB_WORKFLOW_REF: 'louay1992/NatureCare/.github/workflows/other.yml@refs/heads/main' },
      { GITHUB_WORKFLOW_REF: 'louay1992/NatureCare/.github/workflows/marketer-preview.yml@refs/heads/feature' },
      { GITHUB_WORKFLOW_SHA: 'b'.repeat(40) },
    ]) assert.throws(() => assertReviewedMain(repo.checkout, { ...repo.env, ...changed }), /Preview publication refused/);
    fs.writeFileSync(path.join(repo.checkout, 'source.txt'), 'unreviewed source\n');
    assert.throws(() => assertReviewedMain(repo.checkout, repo.env), /clean/);
    git(repo.checkout, 'restore', 'source.txt');
    fs.writeFileSync(path.join(repo.checkout, 'untracked.txt'), 'unreviewed file\n');
    assert.throws(() => assertReviewedMain(repo.checkout, repo.env), /clean/);
  } finally { repo.close(); }
});

test('fetching real remote main refuses a stale rerun even when origin/main was previously cached', () => {
  const repo = repository();
  try {
    const next = path.join(repo.dir, 'next');
    git(repo.dir, 'clone', repo.remote, next);
    fs.writeFileSync(path.join(next, 'source.txt'), 'new reviewed source\n');
    git(next, 'commit', '-am', 'newer source');
    git(next, 'push', 'origin', 'main');
    assert.equal(git(repo.checkout, 'rev-parse', 'origin/main'), repo.commit, 'old runner cache starts stale');
    assert.throws(() => assertReviewedMain(repo.checkout, repo.env), /no longer the current main/);
    const current = git(next, 'rev-parse', 'HEAD');
    assert.equal(git(repo.checkout, 'rev-parse', 'origin/main'), current, 'guard fetched actual remote main');
    git(repo.checkout, 'checkout', '--detach', current);
    assert.equal(assertReviewedMain(repo.checkout, { ...repo.env, GITHUB_SHA: current, GITHUB_WORKFLOW_SHA: current }).commit, current);
  } finally { repo.close(); }
});

test('missing remote verification fails closed without echoing remote credentials', () => {
  const repo = repository();
  try {
    const secretMarker = 'private-credential-marker';
    git(repo.checkout, 'remote', 'set-url', 'origin', path.join(repo.dir, secretMarker, 'missing.git'));
    assert.throws(() => assertReviewedMain(repo.checkout, repo.env), (error) => {
      assert.match(error.message, /Git verification failed/);
      assert.ok(!error.message.includes(secretMarker));
      return true;
    });
  } finally { repo.close(); }
});
