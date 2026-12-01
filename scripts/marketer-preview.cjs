// Run from the repository. No production channel, signing key or backend is accepted here.
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const app = path.join(root, 'apps/marketer');
const command = process.argv[2];
if (!['check', 'sync', 'build', 'update'].includes(command)) {
  console.error('Usage: node scripts/marketer-preview.cjs check|sync|build|update');
  process.exit(1);
}
if (process.env.EXPO_PUBLIC_MARKETER_PREVIEW !== '1') throw Error('This command requires EXPO_PUBLIC_MARKETER_PREVIEW=1.');
const base = JSON.parse(fs.readFileSync(path.join(app, 'app.json'), 'utf8')).expo;
const config = require(path.join(app, 'app.config.js'))({ config: base });
if (config.android.package !== 'net.naturecare.marketer.preview' || config.updates.requestHeaders['expo-channel-name'] !== 'marketer-preview')
  throw Error('Refusing a non-preview application or channel.');
console.log('Preview configuration valid: ' + config.version + ', isolated backend, Firebase client and OTA channel.');
if (command === 'check') process.exit(0);
if (!process.env.MARKETER_PREVIEW_BUILD_NUMBER) throw Error('Set the current preview BUILD_NUMBER; increment it only when building another APK.');

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
// JS provenance is preview-scoped and does not change the native configuration fingerprint.
process.env.EXPO_PUBLIC_SOURCE_COMMIT = sha;
if (command !== 'sync' && execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim())
  throw Error('Commit the exact source before building or publishing a preview.');
function eas(args, output) {
  const result = spawnSync('npx', ['--yes', 'eas-cli@27.11.0', ...args], { cwd: app, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || 'Expo operation failed.\n');
    process.exit(result.status || 1);
  }
  if (output) {
    const out = path.join(app, 'out/preview');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, output), result.stdout);
    fs.writeFileSync(path.join(out, 'SOURCE_COMMIT.txt'), sha + '\n');
  }
}
// Interactive work can use Expo's normal device-login session. CI uses its protected EXPO_TOKEN.
eas(['whoami']);
if (command === 'sync') {
  // One configuration source: the protected GitHub environment. Expo receives only preview-scoped copies.
  for (const name of ['EXPO_PUBLIC_SOURCE_COMMIT', 'EXPO_PUBLIC_MARKETER_PREVIEW', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY', 'MARKETER_PREVIEW_EXPO_PROJECT_ID', 'MARKETER_PREVIEW_EXPO_OWNER', 'MARKETER_PREVIEW_BUILD_NUMBER']) {
    const value = process.env[name];
    if (value) eas(['env:set', 'preview', '--scope', 'project', '--name', name, '--value', value, '--visibility', 'plaintext', '--non-interactive']);
  }
  eas(['env:set', 'preview', '--scope', 'project', '--name', 'GOOGLE_SERVICES_FILE', '--type', 'file', '--value', config.android.googleServicesFile, '--visibility', 'sensitive', '--non-interactive']);
  console.log('Only the Expo preview environment was synchronized.');
} else if (command === 'build') {
  eas(['build', '--profile', 'preview', '--platform', 'android', '--non-interactive', '--wait', '--json'], 'build.json');
  console.log('Preview build result saved with its source commit.');
} else {
  const message = (process.env.PREVIEW_MESSAGE || 'Marketer preview').slice(0, 180) + ' · ' + sha.slice(0, 12);
  eas(['update', '--channel', 'marketer-preview', '--environment', 'preview', '--platform', 'android', '--message', message, '--non-interactive', '--json'], 'update.json');
  console.log('Compatible update published only to marketer-preview.');
}
