#!/usr/bin/env node
'use strict';
// Says whether a pull request may be merged by the owner's rules (CLAUDE.md «Merging», AGENTS.md, docs/working-rules.ar.md):
// open and not a draft, no conflict, main already in the branch, every check and workflow run of its head green, migrations
// main can take, and a handoff entry. It only reads; the merge itself is the merge-ready skill's last step.
// Usage: node scripts/claude/merge-ready.cjs <number>    exit 0: ready, 1: not ready, 2: could not be read
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { MAIN, DIRECTORY, git, versionOf, branchMigrations, migrationsAt } = require('./migrations.cjs');

const repository = path.resolve(__dirname, '../..');
const API = 'repos/louay1992/naturecare';
const PASSED = new Set(['success', 'neutral', 'skipped']);

/**
 * `runs`: check runs of the head; `statuses`: its commit statuses; `workflows`: its workflow runs [{id, workflow, event,
 * number, name, status, conclusion}]; `behind`: commits of main it lacks; `migrations`: compareMigrations; `added`: its
 * new migrations; `others`: [{number, added}] of the other open pull requests.
 */
function evaluate({ pull, runs, statuses, workflows, behind, migrations, added, others, handoff }) {
  const blockers = [], notes = [];
  if (pull.state !== 'open') blockers.push(`it is ${pull.merged ? 'already merged' : pull.state}`);
  if (pull.draft) blockers.push('it is a draft: its author or the owner is holding it');
  if (pull.base !== 'main') blockers.push(`it targets ${pull.base}, not main`);
  if (pull.mergeable === false) blockers.push('it conflicts with main');
  else if (pull.mergeable !== true) blockers.push('GitHub has not computed yet whether it conflicts; run this again');
  if (behind) blockers.push(`main has ${behind} commit(s) it lacks: merge origin/main into it and wait for its checks`);
  const items = [
    ...runs.map(run => ({ name: run.name, state: run.status !== 'completed' ? 'pending' : PASSED.has(run.conclusion) ? 'passed' : 'failed' })),
    ...statuses.map(item => ({ name: item.context, state: item.state === 'success' ? 'passed' : item.state === 'pending' ? 'pending' : 'failed' })),
  ];
  const named = state => [...new Set(items.filter(item => item.state === state).map(item => item.name))];
  if (!items.length) blockers.push('no check has run on its head');
  if (named('failed').length) blockers.push(`failed: ${named('failed').join(', ')} (re-run only the failed jobs)`);
  if (named('pending').length) blockers.push(`still running: ${named('pending').join(', ')}`);
  // A run that waits behind an older one, or ends before its first job, has no check on the head: its own state counts too.
  const latest = workflows.filter(run => !workflows.some(other => other.workflow === run.workflow && other.event === run.event && other.number > run.number));
  const unfinished = latest.filter(run => run.status !== 'completed');
  const unpassed = latest.filter(run => run.status === 'completed' && !PASSED.has(run.conclusion));
  if (unfinished.length) blockers.push(`not finished: ${unfinished.map(run => `${run.name} (run ${run.id})`).join(', ')}`);
  if (unpassed.length) blockers.push(`did not pass: ${unpassed.map(run => `${run.name} (run ${run.id}, ${run.conclusion})`).join(', ')}`);
  if (migrations.changed.length) blockers.push(`it changes migrations of main (owner's decision only): ${migrations.changed.join('; ')}`);
  if (migrations.misnumbered.length) blockers.push(`renumber: ${migrations.misnumbered.join('; ')}`);
  for (const other of others) {
    const taken = other.added.filter(file => added.some(mine => mine !== file && versionOf(mine) === versionOf(file)));
    if (taken.length) blockers.push(`#${other.number} uses the same migration version: ${taken.map(versionOf).join(', ')}`);
    const lower = added.length ? other.added.filter(file => versionOf(file) < added.map(versionOf).sort().at(-1)) : [];
    if (lower.length) notes.push(`after this merge #${other.number} must renumber: ${lower.map(versionOf).join(', ')}`);
  }
  if (added.length) notes.push(`migrations to apply after the merge: ${added.map(file => file.slice(DIRECTORY.length)).join(', ')}`);
  if (!handoff) notes.push('no entry in docs/handoff/: add one here or in its own pull request');
  return { ready: !blockers.length, blockers, notes, passed: named('passed').length };
}

const gh = route => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }));

/** Every page of a list (`--paginate` can stop silently after the first). */
function pages(route, pick = body => body) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const rows = pick(gh(`${route}${route.includes('?') ? '&' : '?'}per_page=100&page=${page}`));
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

function addedMigrations(ref) {
  const main = migrationsAt(repository, MAIN), base = migrationsAt(repository, git(repository, ['merge-base', MAIN, ref]).trim());
  return [...migrationsAt(repository, ref).keys()].filter(file => !main.has(file) && !base.has(file));
}

function read(number) {
  const pull = gh(`${API}/pulls/${number}`);
  const others = pages(`${API}/pulls?state=open`).map(item => item.number).filter(item => item !== pull.number);
  const ref = item => `refs/nc/pull-${item}`;
  git(repository, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/main:${MAIN}`,
    ...[pull.number, ...others].map(item => `+refs/pull/${item}/head:${ref(item)}`)], { timeout: 120_000 });
  const head = git(repository, ['rev-parse', ref(pull.number)]).trim();
  if (head !== pull.head.sha) throw new Error('its head moved while it was read; run this again');
  return {
    pull: { state: pull.state, merged: pull.merged, draft: pull.draft, base: pull.base.ref, mergeable: pull.mergeable, head, branch: pull.head.ref, title: pull.title },
    runs: pages(`${API}/commits/${head}/check-runs?filter=latest`, body => body.check_runs),
    statuses: pages(`${API}/commits/${head}/status`, body => body.statuses),
    workflows: pages(`${API}/actions/runs?head_sha=${head}`, body => body.workflow_runs).map(run => ({
      id: run.id, workflow: run.workflow_id, event: run.event, number: run.run_number, name: run.name, status: run.status, conclusion: run.conclusion,
    })),
    behind: Number(git(repository, ['rev-list', '--count', `${head}..${MAIN}`])),
    migrations: branchMigrations(repository, { head }), added: addedMigrations(head),
    others: others.map(item => ({ number: item, added: addedMigrations(ref(item)) })),
    handoff: git(repository, ['diff', '--name-only', '--diff-filter=A', `${MAIN}...${head}`, '--', 'docs/handoff/']).trim() !== '',
  };
}

if (require.main === module) {
  try {
    if (!/^\d+$/.test(process.argv[2] ?? '')) throw new Error('usage: merge-ready.cjs <pull request number>');
    const facts = read(process.argv[2]), result = evaluate(facts);
    console.log(`#${process.argv[2]} ${facts.pull.title}\nbranch ${facts.pull.branch}, head ${facts.pull.head}`);
    console.log(result.ready ? `READY (${result.passed} checks passed)` : 'NOT READY');
    for (const item of result.blockers) console.log(`- ${item}`);
    for (const item of result.notes) console.log(`note: ${item}`);
    process.exitCode = result.ready ? 0 : 1;
  } catch (error) {
    console.error(`Could not be read: ${String(error.message).split('\n')[0]}`);
    process.exitCode = 2;
  }
}

module.exports = { evaluate };
