// Prepare an isolated source directory for the monitor's Netlify build. No deploy or credentials.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

const root = realpathSync(join(import.meta.dirname, '../..'));
const destination = process.argv[2] && resolve(process.argv[2]);
if (process.argv.length !== 3 || !destination) throw Error('Usage: node scripts/health/stage.mjs NEW_DIRECTORY');
const parent = realpathSync(dirname(destination));
if (parent === root || parent.startsWith(root + sep)) throw Error('Stage outside the repository');

// Explicit files only. Do not package other functions, the dashboard, environment files or tests.
const sources = new Map();
for (const name of [
  'ops/owner-monitor/netlify.toml',
  'ops/owner-monitor/functions/health-tick.mjs',
  'ops/owner-monitor/functions/health-confirm.mjs',
  ...['cadence', 'notifications', 'probe', 'watch', 'watch-reader'].map(s => 'scripts/health/' + s + '.mjs'),
]) {
  const file = join(root, name);
  if (realpathSync(file) !== file) throw Error('Unexpected symlink in monitor sources');
  const data = readFileSync(file);
  if (name.endsWith('.mjs')) execFileSync(process.execPath, ['--check', '--input-type=module'], { input: data });
  sources.set(name.endsWith('.toml') ? 'netlify.toml' : name, data);
}
sources.set('public/404.html', '404\n');

// Prune the repository lock offline. Reject any change in package origin, version or integrity.
const locked = readFileSync(join(root, 'package-lock.json'));
const { packages } = JSON.parse(locked);
const manifest = {
  name: 'naturecare-health-watch', version: '1.0.0', private: true, type: 'module',
  dependencies: { '@netlify/blobs': packages['node_modules/@netlify/blobs'].version },
};
const work = mkdtempSync(join(tmpdir(), 'monitor-lock-'));
try {
  sources.set('package.json', JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(work, 'package.json'), sources.get('package.json'));
  writeFileSync(join(work, 'package-lock.json'), locked);
  execFileSync('npm', ['install', '--offline', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: work });
  const lock = readFileSync(join(work, 'package-lock.json'));
  for (const [path, entry] of Object.entries(JSON.parse(lock).packages)) {
    if (!path) continue;
    const pinned = packages[path];
    if (!pinned || !entry.integrity || !entry.resolved?.startsWith('https://registry.npmjs.org/') ||
        ['version', 'integrity', 'resolved'].some(key => entry[key] !== pinned[key])) {
      throw Error('Unpinned dependency in monitor build');
    }
  }
  sources.set('package-lock.json', lock);
} finally {
  rmSync(work, { recursive: true, force: true });
}

// Refuse even an empty existing directory so a previous deploy cannot contribute extra files.
mkdirSync(destination, { mode: 0o700 });
for (const [name, data] of sources) {
  const file = join(destination, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data, { flag: 'wx' });
}
console.log('Prepared', sources.size, 'files for the isolated owner monitor.');
