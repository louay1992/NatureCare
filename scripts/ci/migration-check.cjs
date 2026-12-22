#!/usr/bin/env node
'use strict';
// The migration check of every pull request (.github/workflows/migration-check.yml; owner's decision, 21 December 2026).
// The rules are scripts/claude/migrations.cjs, the ones the Claude Code guard and merge-ready use: a migration on main is
// never edited, removed or renamed, and a new one has a plain name, a real date and time, a number no other has, and one
// above the last on main. It reads git only: no secret, no database, and it applies nothing.
//
// A green check says a pull request was fine against main as it was then. So when main gains a migration, `--open` looks at
// every open pull request again and re-runs the passed check of those it made wrong; that run reads main anew and fails.
//
// Usage: node scripts/ci/migration-check.cjs <head commit>    exit 0: fine, 1: a rule is broken, 2: could not be read
//        node scripts/ci/migration-check.cjs --open           on main, with GH_TOKEN (actions: write) and GITHUB_REPOSITORY
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { MAIN, git, branchMigrations } = require('../claude/migrations.cjs');

const root = process.cwd();

function check(head) {
  const { changed, misnumbered, last } = branchMigrations(root, { head });
  const problems = [
    ...changed.map((item) => `A migration that is on main never changes: ${item}. Write a new one instead.`),
    ...misnumbered.map((item) => `Main cannot take this migration: ${item}. Rename it, content unchanged.`),
  ];
  return { problems, last };
}

function report(lines) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}

const gh = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });

function openPulls(api) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const rows = JSON.parse(gh(`${api}/pulls?state=open&per_page=100&page=${page}`));
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

/** The newest check run of a commit; one still running may have read the old main, so wait for it (2 minutes at most). */
function latestRun(api, sha) {
  for (let attempt = 0; ; attempt += 1) {
    const [run] = JSON.parse(gh(`${api}/actions/workflows/migration-check.yml/runs?event=pull_request&head_sha=${sha}&per_page=1`)).workflow_runs;
    if (!run || run.status === 'completed' || attempt === 12) return run;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
  }
}

function recheckOpen() {
  const api = `repos/${process.env.GITHUB_REPOSITORY}`, ref = (pull) => `refs/nc/pull-${pull.number}`;
  const pulls = openPulls(api), lines = [];
  git(root, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/main:${MAIN}`,
    ...pulls.map((pull) => `+refs/pull/${pull.number}/head:${ref(pull)}`)]);
  for (const pull of pulls) {
    const { problems } = check(ref(pull));
    if (!problems.length) continue;
    const run = latestRun(api, pull.head.sha), passed = run?.conclusion === 'success';
    if (passed) gh('-X', 'POST', `${api}/actions/runs/${run.id}/rerun`);
    lines.push(`- #${pull.number} (${passed ? 'its check runs again' : run ? 'its check has not passed' : 'no check on its head yet'}): ${problems.join(' ')}`);
  }
  if (!lines.length) lines.push(`Migrations: none of the ${pulls.length} open pull requests is out of order with main.`);
  console.log(lines.join('\n'));
  report(lines);
  return 0;
}

function main([head]) {
  if (head === '--open') return recheckOpen();
  // Without a commit the shared rules would read the working tree, which here is not the pull request.
  if (!/^[0-9a-f]{40}$/.test(head ?? '')) throw new Error('usage: migration-check.cjs <head commit>');
  git(root, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/main:${MAIN}`]);
  const { problems, last } = check(head);
  for (const problem of problems) console.log(`::error title=Migrations::${problem}`);
  const fine = `Migrations: ok. The last version on main is ${last}.`;
  if (!problems.length) console.log(fine);
  report(problems.length ? problems.map((item) => `- ${item}`) : [fine]);
  return problems.length ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.log(`::error title=Migrations::The migrations could not be read: ${String(error.message).split('\n')[0]}`);
  process.exitCode = 2;
}
