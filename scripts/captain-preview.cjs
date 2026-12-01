// Captain preview publishing shares the marketer workflow and protection boundary.
// App behavior remains owned by Claude; #83 supplies the independent preview variant.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { assertReviewedMain, validateSigningKey } = require('./preview-publish-guard.cjs');
const { reservePreviewWatermark, finishPreviewWatermark } = require('./preview-watermark.cjs');
const { previewSpec, readPreviewEnvironment, validateRemoteEnvironment, configEnvironment,
  verifyPreviewRuntime, previewSyncCommands, previewPublishCommand } = require('./verify-preview-runtime.cjs');

async function main() {
  const root = path.resolve(__dirname, '..'), app = path.join(root, 'apps/captain');
  const command = process.argv[2];
  if (!['build', 'update', 'inspect'].includes(command)) throw Error('Use captain-preview.cjs build|update|inspect');
  if (!fs.existsSync(path.join(app, 'preview-project.json'))) throw Error('Captain preview #83 must be reviewed and integrated before publishing.');
  const sha = command === 'inspect'
    ? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    : assertReviewedMain(root).commit;
  const spec = previewSpec(root, 'captain', sha);
  const env = { ...configEnvironment(spec, process.env), CAPTAIN_PREVIEW: '1',
    ...(process.env.EXPO_TOKEN ? { EXPO_TOKEN: process.env.EXPO_TOKEN } : {}),
  };
  function eas(args, output) {
    const result = spawnSync('npx', ['--yes', 'eas-cli@27.11.0', ...args], { cwd: app, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (result.error || result.status !== 0) throw Error('Expo preview operation failed; no success was recorded.');
    if (output) {
      const dir = path.join(app, 'out/quick-preview');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, output), result.stdout);
      fs.writeFileSync(path.join(dir, 'SOURCE_COMMIT.txt'), sha + '\n');
    } else if (command === 'inspect') process.stdout.write(result.stdout);
  }
  if (command === 'inspect') {
    eas(['build:inspect', '--platform', 'android', '--profile', 'quick-preview', '--stage', 'archive',
      '--output', path.join(root, 'artifacts/captain-preview-archive'), '--force']);
    return;
  }
  const signing = validateSigningKey(spec.certificate, process.env.PREVIEW_SIGNING_KEY_PATH, { root });
  if (!process.env.EXPO_TOKEN) throw Error('The protected preview environment needs EXPO_TOKEN.');
  // Update the known public variant/provenance only; never upload a signing key or server secret.
  validateRemoteEnvironment(spec, await readPreviewEnvironment(spec), { beforeSync: true });
  assertReviewedMain(root);
  for (const args of previewSyncCommands(spec)) eas(args);
  const resolved = await verifyPreviewRuntime(spec);
  if (resolved.certificateSha256 !== signing.certificateSha256) throw Error('The reviewed public certificate changed during verification.');
  assertReviewedMain(root);
  const receipt = await reservePreviewWatermark(root, spec.channel, sha);
  try {
    assertReviewedMain(root);
    validateSigningKey(spec.certificate, process.env.PREVIEW_SIGNING_KEY_PATH, { root });
    eas(previewPublishCommand(spec, command, process.env.PREVIEW_SIGNING_KEY_PATH, process.env.PREVIEW_MESSAGE), command + '.json');
    await finishPreviewWatermark(receipt, 'success');
  } catch (error) {
    try { await finishPreviewWatermark(receipt, 'failure'); }
    catch { console.error('The reserved source watermark remains in place; its failure status could not be recorded.'); }
    throw error;
  }
  console.log('Captain preview result saved with its reviewed source commit and deployment watermark.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
