#!/usr/bin/env node
'use strict';
// Claude Code PostToolUse hook (.claude/settings.json; owner's decision, 21 December 2026): after an edit of a TypeScript
// file of an app or the shared kit, runs the app's own `tsc --noEmit` incrementally (3 to 5 seconds once warm) and hands
// the errors to Claude. It stands in for the typescript-lsp plugin, because Claude Code starts no plugin language server
// in cloud sessions. It never blocks an edit: a change of several files is often broken in between.
// In a cloud session it installs an app's packages the first time one is needed (`npm ci`, about 20 seconds).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const APPS = ['captain', 'marketer', 'customer'];
const SHOWN = 15;

function appsOf(file) {
  if (!/\.(?:ts|tsx|mts|cts)$/.test(file)) return [];
  if (/^packages\/[^/]+\//.test(file)) return APPS;
  const app = /^apps\/([^/]+)\//.exec(file)?.[1];
  return APPS.includes(app) ? [app] : [];
}

function run(command, args, cwd) {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    child.on('error', error => resolve({ code: 1, output: error.message }));
    child.on('close', code => resolve({ code, output }));
  });
}

async function install(dir) {
  // Two edits in a row must not install the same app twice at once. A lock older than the hook's limit was left behind.
  const lock = path.join(os.tmpdir(), `nc-typecheck-install-${path.basename(dir)}`);
  if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > 300_000) fs.rmSync(lock, { recursive: true, force: true });
  try { fs.mkdirSync(lock); } catch { return 'its packages are being installed by another check'; }
  try {
    const result = await run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], dir);
    return result.code === 0 ? null : 'npm ci failed';
  } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

async function check(root, app) {
  const dir = path.join(root, 'apps', app), compiler = path.join(dir, 'node_modules/typescript/bin/tsc');
  if (!fs.existsSync(compiler)) {
    const problem = process.env.CLAUDE_CODE_REMOTE === 'true' ? await install(dir) : 'run npm ci in it first';
    if (problem) return `apps/${app}: types not checked (${problem}).`;
  }
  const cache = path.join(dir, 'node_modules/.cache/naturecare-typecheck.tsbuildinfo');
  const { code, output } = await run(process.execPath, [compiler, '--noEmit', '--pretty', 'false', '--incremental', '--tsBuildInfoFile', cache], dir);
  if (code === 0) return null;
  const errors = output.split('\n').filter(line => /error TS\d+/.test(line));
  if (!errors.length) return `apps/${app}: the type check itself failed: ${output.trim().split('\n')[0]}`;
  const more = errors.length > SHOWN ? `\n… and ${errors.length - SHOWN} more` : '';
  return `apps/${app}: ${errors.length} type error(s)\n${errors.slice(0, SHOWN).join('\n')}${more}`;
}

async function main() {
  const { cwd, tool_input: input = {} } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const root = process.env.CLAUDE_PROJECT_DIR || cwd;
  const file = path.relative(root, path.resolve(cwd, String(input.file_path ?? ''))).split(path.sep).join('/');
  const reports = (await Promise.all(appsOf(file).map(app => check(root, app)))).filter(Boolean);
  if (reports.length) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Type check after editing ${file}:\n${reports.join('\n')}` } }));
  }
}

main().catch(error => { process.stderr.write(`Type check hook: ${error.message}\n`); process.exitCode = 1; });
