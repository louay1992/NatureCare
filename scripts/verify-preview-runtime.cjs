// Read-only preflight for the environment EAS CLI 27.11.0 actually resolves.
// Mirrors EnvironmentVariablesQuery.byAppIdWithSensitiveAsync, without env:exec
// (which executes remote PATH/NODE_OPTIONS) or env:pull (which writes remote files).
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash, X509Certificate } = require('node:crypto');

const ENDPOINT = 'https://api.expo.dev/graphql';
const QUERY = `query EnvironmentVariablesIncludingSensitiveByAppId(
  $appId: String!, $environment: EnvironmentVariableEnvironment, $includeFileContent: Boolean!
) { app { byId(appId: $appId) { id environmentVariablesIncludingSensitive(environment: $environment) {
  id name value environments scope visibility type
  valueWithFileContent: value(includeFileContent: $includeFileContent) @include(if: $includeFileContent)
} } } }`;
const SHA = /^[a-f0-9]{40}$/;
const PINNED = {
  marketer: { owner: 'louaydars-team', slug: 'louay-darweesh', projectId: '65234e7b-9d0b-4d9d-b3c1-f68b2b71dee4', package: 'net.naturecare.marketer.preview', profile: 'preview' },
  captain: { owner: 'louaydars-team', slug: 'naturecare-captain-preview', projectId: '1e881b16-eab1-4f47-953a-2445d24a176f', package: 'net.naturecare.delivery.captain.preview', profile: 'quick-preview' },
};

function refuse(reason) { throw Error('Preview runtime refused: ' + reason); }
function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { refuse('a reviewed preview configuration file is missing or invalid.'); }
}
function digest(value) { return createHash('sha256').update(value).digest('hex'); }
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}

function previewSpec(root, appName, sha) {
  if (!Object.hasOwn(PINNED, appName) || !SHA.test(sha || '')) refuse('the app or reviewed source commit is invalid.');
  const app = path.join(root, 'apps', appName), pins = PINNED[appName];
  const project = readJSON(path.join(app, 'preview-project.json'));
  for (const name of ['owner', 'slug', 'projectId']) if (project[name] !== pins[name]) refuse('the preview project does not match its reviewed identity.');
  const backend = require('./shared-preview-config.cjs').validatePreview(readJSON(path.join(root, 'config/shared-preview.public.json')));
  const version = appName === 'marketer' ? readJSON(path.join(app, 'app.json')).expo : { version: project.version, android: { versionCode: project.versionCode } };
  if (typeof version.version !== 'string' || !Number.isSafeInteger(version.android?.versionCode)) refuse('the source version is invalid.');
  const required = appName === 'marketer' ? {
    EXPO_PUBLIC_MARKETER_PREVIEW: '1', EXPO_PUBLIC_SOURCE_COMMIT: sha,
    EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl, EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey,
    MARKETER_PREVIEW_EXPO_PROJECT_ID: project.projectId, MARKETER_PREVIEW_EXPO_OWNER: project.owner,
    MARKETER_PREVIEW_BUILD_NUMBER: String(version.android.versionCode),
  } : {
    CAPTAIN_QUICK_PREVIEW: '1', EXPO_PUBLIC_CAPTAIN_SOURCE_COMMIT: sha,
    EXPO_PUBLIC_CAPTAIN_PREVIEW_REVISION: sha.slice(0, 12),
  };
  const optional = {
    EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_ACCEPTANCE_LOCAL: '0',
    ...(appName === 'marketer' ? { EXPO_PUBLIC_PREVIEW_REVISION: sha.slice(0, 12) } : {
      CAPTAIN_PREVIEW: '1', NATURECARE_SHARED_PREVIEW: '0', EXPO_PUBLIC_SOURCE_COMMIT: sha,
      EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl, EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey,
    }),
  };
  return { root, app, appName, sha, ...pins, channel: appName + '-preview', backend,
    version: version.version, versionCode: version.android.versionCode, required, optional,
    certificate: path.join(app, 'certs/preview-ota.pem'),
    metadata: { keyid: appName + '-preview-20261201', alg: 'rsa-v1_5-sha256' },
    googleFile: appName === 'marketer' ? path.join(app, 'firebase-preview.public.json') : null,
  };
}

async function readPreviewEnvironment(spec, { env = process.env, fetch: fetcher = globalThis.fetch } = {}) {
  if (!env.EXPO_TOKEN || typeof fetcher !== 'function') refuse('the protected Expo credential or API transport is unavailable.');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
  try {
    let response;
    try {
      response = await fetcher(ENDPOINT, { method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { Authorization: 'Bearer ' + env.EXPO_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: QUERY, variables: { appId: spec.projectId, environment: 'preview', includeFileContent: true } }),
      });
    } catch { refuse('the Expo environment could not be read; publication is blocked.'); }
    if (response.status !== 200) refuse('the Expo environment API rejected verification.');
    let raw, body;
    try { raw = await response.text(); } catch { refuse('the Expo environment response could not be read.'); }
    if (raw.length > 2 * 1024 * 1024) refuse('the Expo environment response is too large.');
    try { body = JSON.parse(raw); } catch { refuse('the Expo environment response is malformed.'); }
    const app = body?.data?.app?.byId;
    if (body?.errors?.length || app?.id !== spec.projectId || !Array.isArray(app.environmentVariablesIncludingSensitive))
      refuse('the Expo environment response is incomplete or belongs to another project.');
    return app.environmentVariablesIncludingSensitive;
  } finally { clearTimeout(timer); }
}

function validateRemoteEnvironment(spec, rows, { beforeSync = false } = {}) {
  if (!Array.isArray(rows)) refuse('the remote environment is malformed.');
  const resolved = {}, seen = new Set(), approved = { ...spec.required, ...spec.optional };
  for (const row of rows) {
    if (!row || typeof row.name !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(row.name) || seen.has(row.name))
      refuse('the remote environment contains an invalid or ambiguous variable.');
    seen.add(row.name);
    // A shared value, unreadable secret, or variable reused outside preview cannot be safely synchronized.
    if (row.scope !== 'PROJECT' || !Array.isArray(row.environments) || row.environments.length !== 1 || row.environments[0] !== 'preview' || !['PUBLIC', 'SENSITIVE'].includes(row.visibility))
      refuse('remote variables must be readable, project-scoped, and exclusive to preview.');
    if (row.name === 'GOOGLE_SERVICES_FILE' && spec.googleFile) {
      if (row.type !== 'FILE_BASE64' || row.value || typeof row.valueWithFileContent !== 'string')
        refuse('the remote Firebase client must be a readable file variable.');
      let firebase;
      try { firebase = JSON.parse(Buffer.from(row.valueWithFileContent, 'base64').toString('utf8')); }
      catch { refuse('the remote Firebase client is invalid.'); }
      if (canonical(firebase) !== canonical(readJSON(spec.googleFile))) refuse('the remote Firebase client differs from the reviewed public file.');
      // EAS exposes file contents only on its build server. Use the identical reviewed file locally.
      continue;
    }
    if (!Object.hasOwn(approved, row.name) || row.type !== 'STRING' || typeof row.value !== 'string')
      refuse('the remote environment contains an unapproved variable; review its name and scope in Expo.');
    const staleProvenance = beforeSync && Object.hasOwn(spec.required, row.name) && (
      (['EXPO_PUBLIC_SOURCE_COMMIT', 'EXPO_PUBLIC_CAPTAIN_SOURCE_COMMIT'].includes(row.name) && SHA.test(row.value)) ||
      (['EXPO_PUBLIC_PREVIEW_REVISION', 'EXPO_PUBLIC_CAPTAIN_PREVIEW_REVISION'].includes(row.name) && /^[a-f0-9]{12}$/.test(row.value)) ||
      (row.name === 'MARKETER_PREVIEW_BUILD_NUMBER' && /^[1-9][0-9]{0,9}$/.test(row.value) && Number(row.value) <= spec.versionCode)
    );
    if (row.value !== approved[row.name] && !staleProvenance) refuse('a remote variable changes the reviewed preview identity, source, or environment.');
    resolved[row.name] = row.value;
  }
  if (!beforeSync) for (const name of Object.keys(spec.required)) if (!seen.has(name)) refuse('the remote preview environment is missing required public configuration.');
  return resolved;
}

// Secrets stay in the calling GitHub step. Config evaluation/export needs only public runtime inputs.
function configEnvironment(spec, env, remote = {}) {
  const result = {};
  for (const name of ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'LANG']) if (env[name]) result[name] = env[name];
  return { ...result, CI: '1', EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1',
    ...spec.required, ...remote, ...(spec.googleFile ? { GOOGLE_SERVICES_FILE: spec.googleFile } : {}),
  };
}

function resolveExpoConfig(spec, env) {
  try {
    const cli = require.resolve('expo/bin/cli', { paths: [spec.app] });
    return JSON.parse(execFileSync(process.execPath, [cli, 'config', '--json'], {
      cwd: spec.app, env, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 60000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch { refuse('the resolved Expo configuration could not be verified.'); }
}

function validateResolvedConfig(spec, config) {
  if (!config || config.owner !== spec.owner || config.slug !== spec.slug || config.extra?.eas?.projectId !== spec.projectId ||
      config.android?.package !== spec.package || config.ios?.bundleIdentifier !== spec.package ||
      config.version !== spec.version || config.android?.versionCode !== spec.versionCode ||
      canonical(config.runtimeVersion) !== canonical({ policy: 'fingerprint' }))
    refuse('the resolved Expo identity, source version, or runtime policy changed.');
  const updates = config.updates;
  if (updates?.enabled !== true || updates.url !== 'https://u.expo.dev/' + spec.projectId || updates.checkAutomatically !== 'NEVER' ||
      canonical(updates.requestHeaders) !== canonical({ 'expo-channel-name': spec.channel }) ||
      updates.codeSigningCertificate !== './certs/preview-ota.pem' || canonical(updates.codeSigningMetadata) !== canonical(spec.metadata))
    refuse('the resolved OTA channel or signing configuration changed.');
  if (spec.appName === 'marketer') {
    if (config.extra?.marketerPreview !== true || config.extra?.firebaseConfigured !== true ||
        path.resolve(spec.app, config.android.googleServicesFile || '') !== spec.googleFile)
      refuse('the resolved marketer preview or Firebase client changed.');
  } else if (config.extra?.delivery?.quickPreview !== true || config.extra.delivery.preview !== true ||
      config.extra.delivery.previewChannel !== spec.channel || config.extra.delivery.supabaseUrl !== spec.backend.supabaseUrl ||
      config.extra.delivery.supabaseAnonKey !== spec.backend.supabaseAnonKey || config.extra.delivery.appOrigin !== spec.backend.appOrigin)
    refuse('the resolved captain preview backend or channel changed.');
  const diagnostics = config.plugins?.find(item => Array.isArray(item) && item[0] === '../../packages/diagnostics-native/plugin.cjs')?.[1];
  if (diagnostics?.environment !== 'preview' || diagnostics.url !== spec.backend.supabaseUrl || diagnostics.key !== spec.backend.supabaseAnonKey)
    refuse('the resolved native diagnostics environment changed.');
  let certificate;
  try { certificate = new X509Certificate(fs.readFileSync(spec.certificate)); }
  catch { refuse('the reviewed public signing certificate is missing or invalid.'); }
  return { certificateSha256: digest(certificate.raw), metadata: { ...spec.metadata } };
}

async function verifyPreviewRuntime(spec, { env = process.env, fetch, resolveConfig = resolveExpoConfig } = {}) {
  const rows = await readPreviewEnvironment(spec, { env, fetch });
  const remote = validateRemoteEnvironment(spec, rows);
  const config = await resolveConfig(spec, configEnvironment(spec, env, remote));
  const signing = validateResolvedConfig(spec, config);
  return { config, ...signing };
}

function previewSyncCommands(spec) {
  const commands = Object.entries(spec.required).map(([name, value]) => [
    'env:set', 'preview', '--scope', 'project', '--name', name, '--value', value, '--visibility', 'plaintext', '--non-interactive',
  ]);
  if (spec.googleFile) commands.push(['env:set', 'preview', '--scope', 'project', '--name', 'GOOGLE_SERVICES_FILE',
    '--type', 'file', '--value', spec.googleFile, '--visibility', 'sensitive', '--non-interactive']);
  return commands;
}

function previewPublishCommand(spec, operation, keyPath, message) {
  if (operation === 'build') return ['build', '--profile', spec.profile, '--platform', 'android', '--non-interactive', '--wait', '--json'];
  if (operation !== 'update' || !keyPath) refuse('a signed update requires its local private key.');
  return ['update', '--private-key-path', keyPath, '--channel', spec.channel, '--environment', 'preview',
    '--platform', 'android', '--message', String(message || 'NatureCare preview').slice(0, 180) + ' · ' + spec.sha.slice(0, 12), '--non-interactive', '--json'];
}

module.exports = { previewSpec, readPreviewEnvironment, validateRemoteEnvironment, configEnvironment, resolveExpoConfig,
  validateResolvedConfig, verifyPreviewRuntime, previewSyncCommands, previewPublishCommand };
