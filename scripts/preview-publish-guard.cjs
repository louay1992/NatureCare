// Shared preview publication gates. Keep secrets out of every returned value and error.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { X509Certificate, createPrivateKey, createHash, randomBytes, sign, verify, constants } = require('node:crypto');

const REPOSITORY = 'louay1992/NatureCare';
const WORKFLOW = REPOSITORY + '/.github/workflows/marketer-preview.yml@refs/heads/main';

function fail(reason) {
  throw Error('Preview publication refused: ' + reason);
}

function realFilePath(value, description) {
  if (typeof value !== 'string' || !value.trim()) fail(description + ' is missing.');
  try { return fs.realpathSync(value); } catch { fail(description + ' is unavailable.'); }
}

function inside(directory, file) {
  const relative = path.relative(directory, file);
  return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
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

/** The private OTA key exists only in RUNNER_TEMP, with mode 0600, and is never returned or logged. */
function validateSigningKey(certFile, keyPath, { root = process.cwd(), env = process.env } = {}) {
  const checkout = realFilePath(root, 'Checkout');
  const runnerTemp = realFilePath(env.RUNNER_TEMP, 'RUNNER_TEMP');
  let directory;
  try { directory = fs.statSync(runnerTemp); } catch { fail('RUNNER_TEMP is unavailable.'); }
  if (!directory.isDirectory()) fail('RUNNER_TEMP must be a directory.');
  const privatePath = realFilePath(keyPath, 'Private signing key');
  if (!inside(runnerTemp, privatePath) || inside(checkout, privatePath) || privatePath === checkout)
    fail('the private signing key must be outside the checkout and inside RUNNER_TEMP.');
  let keyStat;
  try {
    const entry = fs.lstatSync(keyPath);
    if (entry.isSymbolicLink()) fail('the private signing key must be a regular file, not a link.');
    keyStat = fs.statSync(privatePath);
  } catch (error) {
    if (error.message.startsWith('Preview publication refused:')) throw error;
    fail('the private signing key is unavailable.');
  }
  if (!keyStat.isFile() || keyStat.nlink !== 1 || (keyStat.mode & 0o7777) !== 0o600)
    fail('the private signing key must be a single regular file with permissions 0600.');
  const certificatePath = realFilePath(certFile, 'Public signing certificate');
  let certificate, privateKey;
  try {
    certificate = new X509Certificate(fs.readFileSync(certificatePath));
    privateKey = createPrivateKey(fs.readFileSync(privatePath));
  } catch { fail('the certificate or private signing key is invalid.'); }
  const now = Date.now(), validFrom = Date.parse(certificate.validFrom), validTo = Date.parse(certificate.validTo);
  if (!Number.isFinite(validFrom) || !Number.isFinite(validTo) || now < validFrom || now >= validTo)
    fail('the signing certificate is not currently valid.');
  const publicKey = certificate.publicKey;
  if (certificate.subject === certificate.issuer && !certificate.verify(publicKey))
    fail('the public signing certificate signature is invalid.');
  if (privateKey.asymmetricKeyType !== 'rsa' || publicKey.asymmetricKeyType !== 'rsa' ||
      (privateKey.asymmetricKeyDetails?.modulusLength || 0) < 2048 || (publicKey.asymmetricKeyDetails?.modulusLength || 0) < 2048)
    fail('OTA signing requires an RSA key of at least 2048 bits.');
  try {
    const challenge = randomBytes(32);
    const signature = sign('sha256', challenge, { key: privateKey, padding: constants.RSA_PKCS1_PADDING });
    if (!verify('sha256', challenge, { key: publicKey, padding: constants.RSA_PKCS1_PADDING }, signature))
      fail('the private signing key does not match the public certificate.');
  } catch (error) {
    if (error.message.startsWith('Preview publication refused:')) throw error;
    fail('the signing certificate and key could not be verified.');
  }
  return {
    certificateSha256: createHash('sha256').update(certificate.raw).digest('hex'),
    publicKeySha256: createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex'),
    algorithm: 'rsa-v1_5-sha256', modulusLength: publicKey.asymmetricKeyDetails.modulusLength,
    validTo: new Date(validTo).toISOString(),
  };
}

module.exports = { assertReviewedMain, validateSigningKey };
