'use strict';
// What a gated check reads beyond its own paths filter (tests/ci-check-gate.test.cjs). The check gate
// (scripts/ci/check-gate.cjs) skips a check when no file in its filter changed, so a file the check reads but the filter
// leaves out would be skipped. This scan starts from every tracked file the filter includes and every file the workflow
// names (globs included), follows imports, requires, workspace packages (@naturecare/…), the package scripts it runs
// (`npm run …`, `npm test`), relative paths written in strings, paths built in template literals (`icon-${id}.png`)
// and strings that name a tracked file from the root (a build script's list of files to copy), and returns the tracked
// files it reaches outside the filter. It is a static scan: a path computed at run time in any other way is not seen, so a check
// that reads such a file lists it in its filter by hand.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readPaths, relevant, matches } = require('./check-gate.cjs');

const CODE = /\.(?:[cm]?js|jsx|tsx?|py|gradle|kts|sh)$/;
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs', '.json', '/index.ts', '/index.tsx', '/index.js', '/package.json'];

function tracked(root) {
  const result = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ls-files failed: ${result.stderr}`);
  return new Set(result.stdout.split('\0').filter(Boolean));
}

/** Workspace packages by name: @naturecare/ui → packages/naturecare-ui/package.json. */
function workspacePackages(root, files) {
  const byName = new Map();
  for (const file of files) {
    if (!/^packages\/[^/]+\/package\.json$/.test(file)) continue;
    try {
      const name = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).name;
      if (name) byName.set(name, file);
    } catch { /* an unreadable manifest names no package */ }
  }
  return byName;
}

/**
 * The steps of a workflow's jobs, each with its text and the directory it runs in (the step's working-directory, else
 * the job's defaults.run.working-directory, else the root). A directory written with an expression counts as the root.
 */
function workflowSteps(text) {
  const lines = String(text).split(/\r?\n/);
  const steps = [];
  let jobDir = '';
  let inSteps = false;
  let step = null;
  const clean = (dir) => (/\$\{\{/.test(dir) ? '' : path.posix.normalize(dir).replace(/^\.\/?$/, '').replace(/\/$/, ''));
  for (const line of lines.slice(lines.findIndex((l) => /^jobs:/.test(l)) + 1)) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*(#.*)?$/.test(line)) { jobDir = ''; inSteps = false; step = null; continue; }
    if (/^ {4}steps:/.test(line)) { inSteps = true; step = null; continue; }
    if (/^ {4}\S/.test(line)) { inSteps = false; step = null; }
    const dir = /^ {8}working-directory:\s*['"]?([^'"\s#]+)/.exec(line);
    if (inSteps && /^ {6}- /.test(line)) { step = { text: '', dir: jobDir, own: false }; steps.push(step); }
    if (dir && !inSteps) jobDir = clean(dir[1]);
    if (dir && step) { step.dir = clean(dir[1]); step.own = true; }
    if (step && (/^ {6}- /.test(line) || /^ {8}/.test(line))) step.text += line + '\n';
  }
  return steps;
}

function missingReads(root, workflow) {
  const files = tracked(root);
  const text = fs.readFileSync(path.join(root, workflow), 'utf8');
  const paths = readPaths(text);
  const inFilter = (file) => relevant(file, paths, workflow);
  const packages = workspacePackages(root, files);
  const resolve = (base, ref) => {
    const joined = path.posix.normalize(path.posix.join(base, ref));
    if (joined.startsWith('..')) return null;
    for (const ending of EXTENSIONS) if (files.has(joined + ending)) return joined + ending;
    return null;
  };
  const reached = new Set();
  const queue = [];
  // Documentation never makes a check run on its own (owner's decision, 4 December 2026), so a Markdown file named in a
  // string (the console's AI reports list docs as sources) is not followed. A check that reads one puts it in its filter.
  const reach = (file) => { if (file && !file.endsWith('.md') && !reached.has(file)) { reached.add(file); queue.push(file); } };
  const FILE_TOKEN = /[A-Za-z0-9_.\/-]*[A-Za-z0-9_-]\.(?:[cm]?js|ts|py|json|toml|gradle|sh|sql|txt|ya?ml)\b/g;
  const GLOB_TOKEN = /[A-Za-z0-9_.\/-]*\*[A-Za-z0-9_.\/*-]*/g;
  const NPM = /\bnpm\s+(?:run(?:-script)?\s+([\w:.-]+)|(test|start)\b)/g;
  /** Every file a command names from `base` (plain names also from the root), globs included. */
  const named = (line, base) => {
    for (const m of String(line).matchAll(FILE_TOKEN)) {
      const hit = resolve(base, m[0]) || resolve('', m[0]);
      if (hit && hit !== workflow) reach(hit);
    }
    for (const m of String(line).matchAll(GLOB_TOKEN)) {
      // A repository glob names a directory before its first star (tests/captain-peer-*.test.cjs); a bare `*` or
      // "$RUNNER_TEMP"/*.txt is a shell glob over run-time files.
      if (!/^[A-Za-z0-9_.][^*]*\/[^/]*\*/.test(m[0]) && !/^[A-Za-z0-9_.][^*]*\//.test(m[0])) continue;
      const pattern = path.posix.normalize(path.posix.join(base, m[0]));
      if (pattern.startsWith('..')) continue;
      try { for (const file of files) if (matches(pattern, file)) reach(file); } catch { /* a glob it cannot read */ }
    }
  };
  /** The package scripts a command runs (`npm run …`, `npm test`) in `base`, with the scripts they run in turn. */
  const scriptsRun = (line, base) => {
    const manifest = path.posix.join(base, 'package.json');
    if (!files.has(manifest)) return;
    let scripts = {};
    try { scripts = JSON.parse(fs.readFileSync(path.join(root, manifest), 'utf8')).scripts || {}; } catch { return; }
    const todo = [...String(line).matchAll(NPM)].map((m) => m[1] || m[2]);
    const done = new Set();
    while (todo.length) {
      const name = todo.shift();
      if (done.has(name) || typeof scripts[name] !== 'string') continue;
      done.add(name);
      named(scripts[name], base);
      for (const m of scripts[name].matchAll(NPM)) todo.push(m[1] || m[2]);
    }
  };

  for (const file of files) if (inFilter(file)) reach(file);
  // What each step runs, from its own working directory.
  for (const step of workflowSteps(text)) {
    named(step.text, step.dir);
    scriptsRun(step.text, step.dir);
  }

  while (queue.length) {
    const file = queue.shift();
    const dir = path.posix.dirname(file);
    // The CI scripts count for every check already; their own examples and fixtures are not what the check reads.
    if (!CODE.test(file) || file.startsWith('scripts/ci/')) continue;
    let source;
    try { source = fs.readFileSync(path.join(root, file), 'utf8'); } catch { continue; }
    // import … from '…', import '…', export … from '…', require('…'), import('…'), require.resolve('…').
    for (const m of source.matchAll(/(?:\bfrom\s+|\bimport\s+|\brequire(?:\.resolve)?\(\s*|\bimport\(\s*)['"]([^'"\n]+)['"]/g)) {
      const ref = m[1];
      if (ref.startsWith('.')) reach(resolve(dir, ref));
      else {
        const name = ref.startsWith('@') ? ref.split('/').slice(0, 2).join('/') : ref.split('/')[0];
        if (packages.has(name)) reach(packages.get(name));
      }
    }
    // Relative paths written in any string: '../../config/x.json', "../gradle/shared.gradle".
    for (const m of source.matchAll(/['"`](\.{1,2}\/[^'"`\s$]+)['"`]/g)) reach(resolve(dir, m[1]) || resolve('', m[1]));
    // A path built in a template literal, `../../../console-assets/captain-icon-${id}.png`: every tracked file its fixed
    // parts match, from the file's folder when it starts with a dot, else from the root. It needs a folder before its
    // first placeholder, so `${a}/${b}` names nothing.
    for (const m of source.matchAll(/`([A-Za-z0-9_.\/-]*\$\{[^`\n]*)`/g)) {
      const glob = m[1].replace(/\$\{[^}]*\}/g, '*');
      if (!/^[A-Za-z0-9_.\/*-]+$/.test(glob) || !/^[^*]*\/[^/]*\*/.test(glob)) continue;
      const pattern = path.posix.normalize(glob.startsWith('.') ? path.posix.join(dir, glob) : glob);
      if (pattern.startsWith('..')) continue;
      try { for (const tracked of files) if (matches(pattern, tracked)) reach(tracked); } catch { /* a pattern it cannot read */ }
    }
    // A string that is exactly a tracked file's path from the root: 'vendor/supabase.js', 'console-app.js'.
    for (const m of source.matchAll(/['"`]([A-Za-z0-9_][A-Za-z0-9_.\/-]*\.[A-Za-z0-9]+)['"`]/g)) if (files.has(m[1])) reach(m[1]);
    // Python: import helper, from helper import x (a module beside the file).
    if (file.endsWith('.py')) {
      for (const m of source.matchAll(/^\s*(?:from|import)\s+([A-Za-z_]\w*)/gm)) {
        const sibling = path.posix.join(dir, `${m[1]}.py`);
        if (files.has(sibling)) reach(sibling);
      }
    }
  }
  return [...reached].filter((file) => !inFilter(file)).sort();
}

module.exports = { missingReads, workflowSteps };
