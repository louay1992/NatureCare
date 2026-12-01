const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { X509Certificate, createHash } = require('node:crypto');
const { previewSpec, readPreviewEnvironment, validateRemoteEnvironment, configEnvironment,
  validateResolvedConfig, verifyPreviewRuntime, previewSyncCommands, previewPublishCommand } = require('../scripts/verify-preview-runtime.cjs');

const repository = path.resolve(__dirname, '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-runtime-test-'));
const sha = 'a'.repeat(40), oldSha = 'b'.repeat(40);
const json = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };
json(path.join(root, 'config/shared-preview.public.json'), require('../config/shared-preview.public.json'));
for (const appName of ['marketer', 'captain']) {
  const app = path.join(root, 'apps', appName);
  const project = appName === 'marketer' ? require('../apps/marketer/preview-project.json') : {
    owner: 'louaydars-team', slug: 'naturecare-captain-preview', projectId: '1e881b16-eab1-4f47-953a-2445d24a176f',
    channel: 'captain-preview', version: '3.5.90', versionCode: 35090,
  };
  json(path.join(app, 'preview-project.json'), project);
  if (appName === 'marketer') {
    json(path.join(app, 'app.json'), require('../apps/marketer/app.json'));
    json(path.join(app, 'firebase-preview.public.json'), require('../apps/marketer/firebase-preview.public.json'));
  }
  fs.mkdirSync(path.join(app, 'certs'));
}
// This short-lived certificate belongs only to an OS temporary test fixture, never to an app/release.
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=preview-test-only',
  '-keyout', path.join(root, 'test-only.key'), '-out', path.join(root, 'test-only.pem')], { stdio: 'ignore' });
for (const appName of ['marketer', 'captain']) fs.copyFileSync(path.join(root, 'test-only.pem'), path.join(root, 'apps', appName, 'certs/preview-ota.pem'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

function rows(spec) {
  return Object.entries(spec.required).map(([name, value], index) => ({ id: 'id-' + index, name, value,
    type: 'STRING', scope: 'PROJECT', visibility: 'PUBLIC', environments: ['preview'] }));
}
function response(spec, values = rows(spec)) {
  return { status: 200, text: async () => JSON.stringify({ data: { app: { byId: {
    id: spec.projectId, environmentVariablesIncludingSensitive: values,
  } } } }) };
}
function resolvedConfig(spec) {
  return {
    owner: spec.owner, slug: spec.slug, version: spec.version,
    android: { package: spec.package, versionCode: spec.versionCode, ...(spec.googleFile ? { googleServicesFile: spec.googleFile } : {}) },
    ios: { bundleIdentifier: spec.package }, runtimeVersion: { policy: 'fingerprint' },
    updates: { enabled: true, url: 'https://u.expo.dev/' + spec.projectId, checkAutomatically: 'NEVER',
      requestHeaders: { 'expo-channel-name': spec.channel }, codeSigningCertificate: './certs/preview-ota.pem', codeSigningMetadata: { ...spec.metadata } },
    extra: { eas: { projectId: spec.projectId }, ...(spec.appName === 'marketer' ? { marketerPreview: true, firebaseConfigured: true } : {
      delivery: { quickPreview: true, preview: true, previewChannel: spec.channel, ...spec.backend },
    }) },
    plugins: [['../../packages/diagnostics-native/plugin.cjs', { environment: 'preview', url: spec.backend.supabaseUrl, key: spec.backend.supabaseAnonKey }]],
  };
}

test('the environment query is data-only, preview-scoped, authenticated, and never sends signing or GitHub secrets', async () => {
  const spec = previewSpec(root, 'marketer', sha);
  let request;
  const values = await readPreviewEnvironment(spec, { env: { EXPO_TOKEN: 'expo-test-token', GH_TOKEN: 'github-private', OTA_PRIVATE_KEY: 'signing-private' },
    fetch: async (url, options) => { request = { url, options }; return response(spec); } });
  assert.equal(values.length, Object.keys(spec.required).length);
  assert.equal(request.url, 'https://api.expo.dev/graphql');
  assert.equal(request.options.redirect, 'error');
  assert.equal(request.options.headers.Authorization, 'Bearer expo-test-token');
  const payload = JSON.parse(request.options.body);
  assert.deepEqual(payload.variables, { appId: spec.projectId, environment: 'preview', includeFileContent: true });
  assert.match(payload.query, /environmentVariablesIncludingSensitive/);
  assert.doesNotMatch(request.options.body, /github-private|signing-private/);
});

test('API failures and malformed/wrong-project responses block without echoing returned secret values', async () => {
  const spec = previewSpec(root, 'marketer', sha);
  for (const fetch of [
    async () => { throw Error('hidden-server-secret'); },
    async () => ({ status: 403, text: async () => 'hidden-server-secret' }),
    async () => ({ status: 200, text: async () => 'hidden-server-secret' }),
    async () => ({ status: 200, text: async () => JSON.stringify({ errors: [{ message: 'hidden-server-secret' }] }) }),
    async () => response({ ...spec, projectId: 'wrong-project' }),
  ]) await assert.rejects(readPreviewEnvironment(spec, { env: { EXPO_TOKEN: 'test' }, fetch }), error => {
    assert.doesNotMatch(error.message, /hidden-server-secret/); return true;
  });
  await assert.rejects(readPreviewEnvironment(spec, { env: {}, fetch: async () => { throw Error('must not be called'); } }), /credential/);
});

test('both apps reject stale sources and changed identity/backend/build before configuration execution', () => {
  for (const appName of ['marketer', 'captain']) {
    const spec = previewSpec(root, appName, sha), good = rows(spec);
    assert.deepEqual(validateRemoteEnvironment(spec, good), spec.required);
    for (const row of good) {
      const changed = good.map(value => value.name === row.name ? { ...value, value: 'unreviewed-value' } : value);
      assert.throws(() => validateRemoteEnvironment(spec, changed), /changes the reviewed/);
    }
    assert.throws(() => validateRemoteEnvironment(spec, good.slice(1)), /missing/);
  }
});

test('unknown executable variables, private keys, shared variables, hidden secrets, and duplicates fail closed', () => {
  const spec = previewSpec(root, 'marketer', sha), good = rows(spec), row = good[0];
  for (const name of ['NODE_OPTIONS', 'PATH', 'BASH_ENV', 'EXPO_API_BASE_URL', 'PREVIEW_SIGNING_KEY_PATH', 'OTA_PRIVATE_KEY', 'EXPO_PUBLIC_SIGNING_KEY', 'CAPTAIN_OTA_URL']) {
    assert.throws(() => validateRemoteEnvironment(spec, [...good, { ...row, name, value: 'must-stay-private' }]), /unapproved/);
  }
  for (const changes of [{ scope: 'SHARED' }, { visibility: 'SECRET', value: null }, { environments: ['preview', 'production'] }, { type: 'FILE_BASE64' }])
    assert.throws(() => validateRemoteEnvironment(spec, [{ ...row, ...changes }, ...good.slice(1)]));
  assert.throws(() => validateRemoteEnvironment(spec, [...good, row]), /ambiguous/);
});

test('pre-sync permits older provenance only, and never changes variables linked to production', () => {
  const spec = previewSpec(root, 'marketer', sha), values = rows(spec).map(row => row.name === 'EXPO_PUBLIC_SOURCE_COMMIT' ? { ...row, value: oldSha } : row);
  assert.throws(() => validateRemoteEnvironment(spec, values), /changes the reviewed/);
  assert.doesNotThrow(() => validateRemoteEnvironment(spec, values, { beforeSync: true }));
  assert.doesNotThrow(() => validateRemoteEnvironment(spec, [], { beforeSync: true }));
  const linked = values.map(row => row.name === 'EXPO_PUBLIC_SOURCE_COMMIT' ? { ...row, environments: ['preview', 'production'] } : row);
  assert.throws(() => validateRemoteEnvironment(spec, linked, { beforeSync: true }), /exclusive to preview/);
  const changed = values.map(row => row.name === 'MARKETER_PREVIEW_EXPO_OWNER' ? { ...row, value: 'other-owner' } : row);
  assert.throws(() => validateRemoteEnvironment(spec, changed, { beforeSync: true }), /changes the reviewed/);
});

test('Firebase file variables must match the reviewed public client without writing remote files', () => {
  const spec = previewSpec(root, 'marketer', sha), good = rows(spec);
  const file = { id: 'firebase', name: 'GOOGLE_SERVICES_FILE', value: null, type: 'FILE_BASE64', scope: 'PROJECT',
    visibility: 'SENSITIVE', environments: ['preview'], valueWithFileContent: fs.readFileSync(spec.googleFile).toString('base64') };
  assert.deepEqual(validateRemoteEnvironment(spec, [...good, file]), spec.required);
  assert.equal(fs.existsSync(path.join(spec.app, '.eas')), false);
  assert.throws(() => validateRemoteEnvironment(spec, [...good, { ...file, valueWithFileContent: Buffer.from('{}').toString('base64') }]), /differs/);
  assert.throws(() => validateRemoteEnvironment(spec, [...good, { ...file, value: '/unreviewed/local/path' }]), /readable file/);
});

test('config evaluation receives public inputs only, with no runner credentials, dotenv loading, or node execution overrides', () => {
  const spec = previewSpec(root, 'marketer', sha);
  const env = configEnvironment(spec, { PATH: '/bin', HOME: '/tmp', EXPO_TOKEN: 'secret', GH_TOKEN: 'secret',
    OTA_PRIVATE_KEY: 'secret', PREVIEW_SIGNING_KEY_PATH: '/private/key', NODE_OPTIONS: '--require /evil', EXPO_PUBLIC_UNKNOWN: 'secret' });
  assert.equal(env.PATH, '/bin');
  assert.equal(env.EXPO_NO_DOTENV, '1');
  assert.equal(env.EXPO_PUBLIC_SOURCE_COMMIT, sha);
  for (const name of ['EXPO_TOKEN', 'GH_TOKEN', 'OTA_PRIVATE_KEY', 'PREVIEW_SIGNING_KEY_PATH', 'NODE_OPTIONS', 'EXPO_PUBLIC_UNKNOWN']) assert.equal(env[name], undefined);
});

test('resolved config pins project, app, fingerprint policy, backend, channel, certificate path, and signing metadata', () => {
  const changes = [
    config => { config.owner = 'someone-else'; }, config => { config.extra.eas.projectId = 'another-project'; },
    config => { config.android.package = 'net.naturecare.production'; }, config => { config.android.versionCode++; },
    config => { config.runtimeVersion = 'unreviewed-runtime'; }, config => { config.updates.enabled = false; },
    config => { config.updates.url = 'https://u.expo.dev/another-project'; },
    config => { config.updates.requestHeaders['expo-channel-name'] = 'production'; },
    config => { delete config.updates.codeSigningCertificate; }, config => { config.updates.codeSigningCertificate = '/tmp/other.pem'; },
    config => { config.updates.codeSigningMetadata.keyid = 'another-key'; }, config => { config.updates.codeSigningMetadata.alg = 'none'; },
    config => { config.plugins[0][1].url = 'https://production.supabase.co'; },
  ];
  for (const appName of ['marketer', 'captain']) {
    const spec = previewSpec(root, appName, sha);
    assert.match(validateResolvedConfig(spec, resolvedConfig(spec)).certificateSha256, /^[a-f0-9]{64}$/);
    for (const change of changes) { const config = resolvedConfig(spec); change(config); assert.throws(() => validateResolvedConfig(spec, config)); }
    assert.throws(() => validateResolvedConfig({ ...spec, certificate: path.join(root, 'missing.pem') }, resolvedConfig(spec)), /certificate is missing/);
  }
  const captain = previewSpec(root, 'captain', sha), config = resolvedConfig(captain);
  config.extra.delivery.supabaseUrl = 'https://production.supabase.co';
  assert.throws(() => validateResolvedConfig(captain, config), /backend or channel/);
});

test('invalid remote input never reaches Expo config execution; verified config returns only public certificate metadata', async () => {
  const spec = previewSpec(root, 'marketer', sha); let calls = 0;
  const options = { env: { EXPO_TOKEN: 'token', OTA_PRIVATE_KEY: 'private-signing' },
    fetch: async () => response(spec), resolveConfig: async (_spec, env) => { calls++; assert.equal(env.OTA_PRIVATE_KEY, undefined); return resolvedConfig(spec); } };
  const result = await verifyPreviewRuntime(spec, options);
  assert.equal(calls, 1);
  assert.deepEqual(result.metadata, spec.metadata);
  assert.equal(result.certificateSha256, createHash('sha256').update(new X509Certificate(fs.readFileSync(spec.certificate)).raw).digest('hex'));
  assert.doesNotMatch(JSON.stringify(result), /private-signing|test-only.key/);
  calls = 0;
  await assert.rejects(verifyPreviewRuntime(spec, { ...options, fetch: async () => response(spec, [
    ...rows(spec), { ...rows(spec)[0], name: 'NODE_OPTIONS', value: '--require /evil' },
  ]) }), /unapproved/);
  assert.equal(calls, 0);
});

test('real publication command builders always select the preview project profile/channel and local signing key', () => {
  for (const appName of ['marketer', 'captain']) {
    const spec = previewSpec(root, appName, sha);
    const commands = previewSyncCommands(spec);
    for (const args of commands) {
      assert.equal(args[0], 'env:set'); assert.equal(args[1], 'preview');
      assert.equal(args[args.indexOf('--scope') + 1], 'project');
      const name = args[args.indexOf('--name') + 1];
      assert.ok(Object.hasOwn(spec.required, name) || (name === 'GOOGLE_SERVICES_FILE' && appName === 'marketer'));
      assert.doesNotMatch(name, /PRIVATE|SIGNING|TOKEN|SECRET/);
    }
    const update = previewPublishCommand(spec, 'update', '/runner-temp/key.pem', 'Reviewed update');
    assert.equal(update[update.indexOf('--private-key-path') + 1], '/runner-temp/key.pem');
    assert.equal(update[update.indexOf('--channel') + 1], spec.channel);
    assert.equal(update[update.indexOf('--environment') + 1], 'preview');
    assert.match(update[update.indexOf('--message') + 1], new RegExp(sha.slice(0, 12)));
    const build = previewPublishCommand(spec, 'build');
    assert.equal(build[build.indexOf('--profile') + 1], spec.profile);
    assert.equal(build.includes('--private-key-path'), false);
    assert.throws(() => previewPublishCommand(spec, 'update'), /local private key/);
  }
});

test('repository contains no test certificate or key provisioned as a deployment identity', () => {
  for (const appName of ['marketer', 'captain']) {
    const cert = path.join(repository, 'apps', appName, 'certs/preview-ota.pem');
    if (fs.existsSync(cert)) assert.doesNotMatch(new X509Certificate(fs.readFileSync(cert)).subject, /preview-test-only/);
  }
});
