// All publishing is from the protected main workflow. Expo receives only public preview inputs.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { assertReviewedMain, validateSigningKey } = require('./preview-publish-guard.cjs');
const { reservePreviewWatermark, finishPreviewWatermark } = require('./preview-watermark.cjs');
const { previewSpec, readPreviewEnvironment, validateRemoteEnvironment, configEnvironment,
  verifyPreviewRuntime, previewSyncCommands, previewPublishCommand } = require('./verify-preview-runtime.cjs');

async function main() {
  const root = path.resolve(__dirname, '..'), app = path.join(root, 'apps/marketer');
  const command = process.argv[2];
  if (!['check', 'sync', 'build', 'update'].includes(command)) throw Error('Use marketer-preview.cjs check|sync|build|update');
  if (process.env.EXPO_PUBLIC_MARKETER_PREVIEW !== '1') throw Error('This command requires EXPO_PUBLIC_MARKETER_PREVIEW=1.');
  const backend = require('./shared-preview-config.cjs').loadPreview();
  process.env.EXPO_PUBLIC_SUPABASE_URL ||= backend.supabaseUrl;
  process.env.EXPO_PUBLIC_SUPABASE_KEY ||= backend.supabaseAnonKey;
  const base = JSON.parse(fs.readFileSync(path.join(app, 'app.json'), 'utf8')).expo;
  const config = require(path.join(app, 'app.config.js'))({ config: base });
  if (command === 'check') {
    console.log('Preview configuration valid: ' + config.version + ', isolated backend, Firebase client and signed OTA configuration.');
    return;
  }
  const sha = assertReviewedMain(root).commit, spec = previewSpec(root, 'marketer', sha);
  const signing = validateSigningKey(spec.certificate, process.env.PREVIEW_SIGNING_KEY_PATH, { root });
  if (!process.env.EXPO_TOKEN) throw Error('The protected preview environment needs EXPO_TOKEN.');
  if (process.env.MARKETER_PREVIEW_BUILD_NUMBER !== String(spec.versionCode)) throw Error('The preview build number must match the reviewed app.json source.');
  // GH_TOKEN, signing material, and unrelated runner variables never enter the Expo subprocess.
  const env = { ...configEnvironment(spec, process.env), EXPO_TOKEN: process.env.EXPO_TOKEN };
  function eas(args, output) {
    const result = spawnSync('npx', ['--yes', 'eas-cli@27.11.0', ...args], { cwd: app, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (result.error || result.status !== 0) throw Error('Expo preview operation failed; no success was recorded.');
    if (output) {
      const out = path.join(app, 'out/preview');
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, output), result.stdout);
      fs.writeFileSync(path.join(out, 'SOURCE_COMMIT.txt'), sha + '\n');
    }
  }
  if (command === 'sync') {
    validateRemoteEnvironment(spec, await readPreviewEnvironment(spec), { beforeSync: true });
    assertReviewedMain(root);
    for (const args of previewSyncCommands(spec)) eas(args);
    await verifyPreviewRuntime(spec);
    console.log('The public, project-scoped Expo preview environment was synchronized and verified.');
    return;
  }
  const resolved = await verifyPreviewRuntime(spec);
  if (resolved.certificateSha256 !== signing.certificateSha256) throw Error('The reviewed public certificate changed during verification.');
  assertReviewedMain(root);
  const receipt = await reservePreviewWatermark(root, spec.channel, sha);
  try {
    // Recheck main after the network reservation, before either EAS mutation.
    assertReviewedMain(root);
    validateSigningKey(spec.certificate, process.env.PREVIEW_SIGNING_KEY_PATH, { root });
    eas(previewPublishCommand(spec, command, process.env.PREVIEW_SIGNING_KEY_PATH, process.env.PREVIEW_MESSAGE), command + '.json');
    await finishPreviewWatermark(receipt, 'success');
  } catch (error) {
    try { await finishPreviewWatermark(receipt, 'failure'); }
    catch { console.error('The reserved source watermark remains in place; its failure status could not be recorded.'); }
    throw error;
  }
  console.log('Preview result saved with its reviewed source commit and deployment watermark.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
