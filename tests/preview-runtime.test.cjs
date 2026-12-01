const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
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
}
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
      requestHeaders: { 'expo-channel-name': spec.channel } },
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

test('resolved config pins project, app, fingerprint policy, backend, channel, and the owner-approved Expo OTA mode', () => {
  const changes = [
    config => { config.owner = 'someone-else'; }, config => { config.extra.eas.projectId = 'another-project'; },
    config => { config.android.package = 'net.naturecare.production'; }, config => { config.android.versionCode++; },
    config => { config.runtimeVersion = 'unreviewed-runtime'; }, config => { config.updates.enabled = false; },
    config => { config.updates.url = 'https://u.expo.dev/another-project'; },
    config => { config.updates.requestHeaders['expo-channel-name'] = 'production'; },
    config => { config.updates.codeSigningCertificate = './certs/preview-ota.pem'; },
    config => { config.updates.codeSigningMetadata = { keyid: 'unexpected', alg: 'rsa-v1_5-sha256' }; },
    config => { config.plugins[0][1].url = 'https://production.supabase.co'; },
  ];
  for (const appName of ['marketer', 'captain']) {
    const spec = previewSpec(root, appName, sha);
    assert.deepEqual(validateResolvedConfig(spec, resolvedConfig(spec)), { customOtaSigning: false });
    for (const change of changes) { const config = resolvedConfig(spec); change(config); assert.throws(() => validateResolvedConfig(spec, config)); }
  }
  const captain = previewSpec(root, 'captain', sha), config = resolvedConfig(captain);
  config.extra.delivery.supabaseUrl = 'https://production.supabase.co';
  assert.throws(() => validateResolvedConfig(captain, config), /backend or channel/);
});

test('invalid remote input never reaches Expo config execution; the verified runtime needs no signing files', async () => {
  const spec = previewSpec(root, 'marketer', sha); let calls = 0;
  const options = { env: { EXPO_TOKEN: 'token', OTA_PRIVATE_KEY: 'private-signing' },
    fetch: async () => response(spec), resolveConfig: async (_spec, env) => { calls++; assert.equal(env.OTA_PRIVATE_KEY, undefined); return resolvedConfig(spec); } };
  const result = await verifyPreviewRuntime(spec, options);
  assert.equal(calls, 1);
  assert.equal(result.customOtaSigning, false);
  assert.equal(result.config.updates.codeSigningCertificate, undefined);
  assert.doesNotMatch(JSON.stringify(result), /private-signing|test-only.key/);
  calls = 0;
  await assert.rejects(verifyPreviewRuntime(spec, { ...options, fetch: async () => response(spec, [
    ...rows(spec), { ...rows(spec)[0], name: 'NODE_OPTIONS', value: '--require /evil' },
  ]) }), /unapproved/);
  assert.equal(calls, 0);
});

test('real publication commands keep the preview profile/channel without requiring a private OTA key', () => {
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
    const update = previewPublishCommand(spec, 'update', 'Reviewed update');
    assert.equal(update.includes('--private-key-path'), false);
    assert.equal(update[update.indexOf('--channel') + 1], spec.channel);
    assert.equal(update[update.indexOf('--environment') + 1], 'preview');
    assert.match(update[update.indexOf('--message') + 1], new RegExp(sha.slice(0, 12)));
    const build = previewPublishCommand(spec, 'build');
    assert.equal(build[build.indexOf('--profile') + 1], spec.profile);
    assert.equal(build.includes('--private-key-path'), false);
    assert.equal(previewPublishCommand(spec, 'update')[0], 'update');
    assert.throws(() => previewPublishCommand(spec, 'production'), /only preview/);
  }
});

test('both real app configurations resolve without certificates and retain the isolated preview runtime', () => {
  for (const appName of ['marketer', 'captain']) {
    const spec = previewSpec(repository, appName, sha);
    const expression = appName === 'marketer'
      ? "require('./app.config.js')({config:require('./app.json').expo})"
      : "require('./app.config.js').expo";
    const config = JSON.parse(execFileSync(process.execPath, ['-e', 'console.log(JSON.stringify(' + expression + '))'], {
      cwd: spec.app, env: configEnvironment(spec, process.env), encoding: 'utf8',
    }));
    assert.deepEqual(validateResolvedConfig(spec, config), { customOtaSigning: false });
    assert.equal(config.updates.codeSigningCertificate, undefined);
    assert.equal(config.updates.codeSigningMetadata, undefined);
    assert.equal(fs.existsSync(path.join(spec.app, 'certs/preview-ota.pem')), false);
  }
});
