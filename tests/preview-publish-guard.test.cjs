const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { X509Certificate } = require('node:crypto');
const { assertReviewedMain, validateSigningKey } = require('../scripts/preview-publish-guard.cjs');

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

const opensslAvailable = spawnSync('openssl', ['version'], { encoding: 'utf8' }).status === 0;
function keys(bits = 2048) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-preview-key-'));
  const checkout = path.join(dir, 'checkout'), runner = path.join(dir, 'runner-temp');
  fs.mkdirSync(checkout); fs.mkdirSync(runner, { mode: 0o700 });
  const key = path.join(runner, 'key.pem'), certificate = path.join(checkout, 'certificate.pem');
  run('openssl', ['req', '-x509', '-newkey', 'rsa:' + bits, '-nodes', '-days', '2', '-subj', '/CN=preview-test', '-keyout', key, '-out', certificate], dir);
  fs.chmodSync(key, 0o600);
  return { dir, checkout, runner, key, certificate, options: { root: checkout, env: { RUNNER_TEMP: runner } }, close: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('OTA keys must match the valid public RSA certificate without exposing private material', { skip: !opensslAvailable }, () => {
  const fixture = keys(), other = keys();
  try {
    const result = validateSigningKey(fixture.certificate, fixture.key, fixture.options);
    assert.equal(result.algorithm, 'rsa-v1_5-sha256');
    assert.equal(result.modulusLength, 2048);
    assert.match(result.certificateSha256, /^[a-f0-9]{64}$/);
    assert.match(result.publicKeySha256, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(result), /BEGIN|PRIVATE|key\.pem/);
    assert.throws(() => validateSigningKey(other.certificate, fixture.key, fixture.options), /does not match/);
    assert.throws(() => validateSigningKey(path.join(fixture.dir, 'missing.pem'), fixture.key, fixture.options), /certificate.*unavailable/);
    const broken = new X509Certificate(fs.readFileSync(fixture.certificate)).raw;
    broken[broken.length - 1] ^= 1;
    const tampered = path.join(fixture.checkout, 'tampered.pem');
    fs.writeFileSync(tampered, '-----BEGIN CERTIFICATE-----\n' + broken.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n');
    assert.throws(() => validateSigningKey(tampered, fixture.key, fixture.options), /signature is invalid/);
  } finally { fixture.close(); other.close(); }
});

test('private OTA key location, permissions and link escapes are enforced', { skip: !opensslAvailable }, () => {
  const fixture = keys();
  try {
    fs.chmodSync(fixture.key, 0o644);
    assert.throws(() => validateSigningKey(fixture.certificate, fixture.key, fixture.options), /0600/);
    fs.chmodSync(fixture.key, 0o600);
    const checkoutKey = path.join(fixture.checkout, 'private.pem');
    fs.copyFileSync(fixture.key, checkoutKey); fs.chmodSync(checkoutKey, 0o600);
    assert.throws(() => validateSigningKey(fixture.certificate, checkoutKey, fixture.options), /outside the checkout/);
    assert.throws(() => validateSigningKey(fixture.certificate, checkoutKey, { root: fixture.checkout, env: { RUNNER_TEMP: fixture.dir } }), /outside the checkout/);
    const sibling = path.join(fixture.dir, 'runner-temp-evil'); fs.mkdirSync(sibling);
    const siblingKey = path.join(sibling, 'private.pem'); fs.copyFileSync(fixture.key, siblingKey); fs.chmodSync(siblingKey, 0o600);
    assert.throws(() => validateSigningKey(fixture.certificate, siblingKey, fixture.options), /inside RUNNER_TEMP/);
    const linked = path.join(fixture.runner, 'linked.pem'); fs.symlinkSync(checkoutKey, linked);
    assert.throws(() => validateSigningKey(fixture.certificate, linked, fixture.options), /outside the checkout/);
    fs.unlinkSync(linked); fs.symlinkSync(fixture.key, linked);
    assert.throws(() => validateSigningKey(fixture.certificate, linked, fixture.options), /not a link/);
    fs.unlinkSync(linked); fs.linkSync(fixture.key, linked);
    assert.throws(() => validateSigningKey(fixture.certificate, fixture.key, fixture.options), /single regular file/);
    assert.throws(() => validateSigningKey(fixture.certificate, fixture.key, { root: fixture.checkout, env: {} }), /RUNNER_TEMP.*missing/);
  } finally { fixture.close(); }
});

test('weak or expired OTA certificates are refused', { skip: !opensslAvailable }, () => {
  const weak = keys(1024), fixture = keys();
  try {
    assert.throws(() => validateSigningKey(weak.certificate, weak.key, weak.options), /at least 2048/);
    const csr = path.join(fixture.dir, 'request.csr'), expired = path.join(fixture.checkout, 'expired.pem');
    run('openssl', ['req', '-new', '-key', fixture.key, '-subj', '/CN=expired-preview', '-out', csr], fixture.dir);
    const index = path.join(fixture.dir, 'index'), serial = path.join(fixture.dir, 'serial'), config = path.join(fixture.dir, 'ca.cnf');
    fs.writeFileSync(index, ''); fs.writeFileSync(serial, '01\n');
    fs.writeFileSync(config, `[ca]\ndefault_ca=local\n[local]\ndatabase=${index}\nserial=${serial}\nnew_certs_dir=${fixture.runner}\ndefault_md=sha256\npolicy=names\n[names]\ncommonName=supplied\n`);
    run('openssl', ['ca', '-batch', '-selfsign', '-config', config, '-keyfile', fixture.key, '-cert', fixture.certificate,
      '-in', csr, '-startdate', '20200101000000Z', '-enddate', '20200102000000Z', '-out', expired], fixture.dir);
    assert.throws(() => validateSigningKey(expired, fixture.key, fixture.options), /not currently valid/);
  } finally { weak.close(); fixture.close(); }
});
