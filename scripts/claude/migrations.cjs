'use strict';
// The migration rules of docs/working-rules.ar.md section 3, in one place for the Claude Code hook (hook-guard.cjs), the
// merge check (merge-ready.cjs), the apply scripts (migration-apply.cjs) and the GitHub check of every pull request
// (scripts/ci/migration-check.cjs): a file on main never changes, and a new one is numbered above the last one on main.
const { spawnSync } = require('node:child_process');

const DIRECTORY = 'supabase/migrations/';
const MAIN = 'refs/remotes/origin/main';
const versionOf = file => file.slice(file.lastIndexOf('/') + 1).split('_')[0];

/** Runs git and returns its output; throws with git's own first line when it fails. */
function git(cwd, args, options = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`git ${args[0]}: ${(result.stderr || '').trim().split('\n')[0] || 'failed'}`);
  return result.stdout;
}

/** What is wrong with the name of a new migration (a base name), or null. */
function nameProblem(name) {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_[a-z0-9_]+\.sql$/.exec(name);
  if (!match) return `${name}: the name must be <14 digits>_<lowercase_words>.sql`;
  const [y, mo, d, h, mi, s] = match.slice(1).map(Number);
  const when = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const real = when.getUTCFullYear() === y && when.getUTCMonth() === mo - 1 && when.getUTCDate() === d &&
    when.getUTCHours() === h && when.getUTCMinutes() === mi && when.getUTCSeconds() === s;
  return real ? null : `${name}: ${match[0].slice(0, 14)} is not a real date and time`;
}

/** The migrations of a commit: path -> blob id. */
function migrationsAt(cwd, ref) {
  const files = new Map();
  for (const row of git(cwd, ['ls-tree', '-r', '-z', ref, '--', DIRECTORY]).split('\0')) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+\.sql)$/s.exec(row);
    if (match) files.set(match[2], match[1]);
  }
  return files;
}

/** The migrations of the working tree, untracked files included: path -> blob id. */
function migrationsInWorkTree(root) {
  const list = args => git(root, ['ls-files', '-z', ...args, '--', DIRECTORY]).split('\0').filter(name => name.endsWith('.sql'));
  const deleted = new Set(list(['--deleted']));
  const names = [...new Set([...list([]), ...list(['--others', '--exclude-standard'])])].filter(name => !deleted.has(name));
  if (!names.length) return new Map();
  const ids = git(root, ['hash-object', '--stdin-paths'], { input: names.join('\n') + '\n' }).trim().split('\n');
  return new Map(names.map((name, index) => [name, ids[index]]));
}

/**
 * Compares a branch with main. `base` is where the branch left main, so a branch that is only behind main removes
 * nothing. Returns `changed` (files of main edited, removed or renamed) and `misnumbered` (new files main cannot take).
 */
function compareMigrations({ base, main, head }) {
  const changed = [], misnumbered = [];
  for (const [file, id] of base) {
    if (main.has(file) && head.get(file) !== id && head.get(file) !== main.get(file)) {
      changed.push(`${file} (${head.has(file) ? 'edited' : 'removed or renamed'})`);
    }
  }
  const last = [...main.keys()].map(versionOf).sort().at(-1) ?? '';
  const seen = new Map([...main.keys()].map(file => [versionOf(file), file]));
  for (const file of [...head.keys()].sort()) {
    if (main.has(file) || base.has(file)) continue;
    const name = file.slice(DIRECTORY.length), version = versionOf(file), problem = nameProblem(name);
    if (problem) misnumbered.push(problem);
    else if (seen.has(version)) misnumbered.push(`${name}: ${seen.get(version).slice(DIRECTORY.length)} already has this version`);
    else if (version <= last) misnumbered.push(`${name}: not above ${last}, the last version on main`);
    seen.set(version, file);
  }
  return { changed, misnumbered, last };
}

/** compareMigrations for a commit, or for the working tree when `head` is not given. */
function branchMigrations(root, { main = MAIN, head } = {}) {
  const base = git(root, ['merge-base', main, head ?? 'HEAD']).trim();
  return compareMigrations({
    base: migrationsAt(root, base), main: migrationsAt(root, main),
    head: head ? migrationsAt(root, head) : migrationsInWorkTree(root),
  });
}

module.exports = {
  DIRECTORY, MAIN, git, versionOf, nameProblem, migrationsAt, migrationsInWorkTree, compareMigrations, branchMigrations,
};
