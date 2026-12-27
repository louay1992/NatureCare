// The production app never runs the shared fixtures or replaces /captain and its offline shell.
import { execFileSync } from 'node:child_process';
import { preparePage, exportEnv } from './export.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const app = path.join(root, 'apps/captain');

export function onPostBuild({ constants }) {
  if (process.env.CONTEXT !== 'production') return;
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const env = exportEnv(process.env, commit);
  const target = path.resolve(constants.PUBLISH_DIR, 'captain-app');
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: app, env, stdio: 'inherit' });
  execFileSync(process.execPath, [path.join(app, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web',
    '--clear', '--output-dir', target, '--max-workers', '2'], { cwd: app, env, stdio: 'inherit' });
  preparePage(target, commit);
  console.log('Verified production captain web at ' + '/captain-app/' + ' for ' + commit);
}
