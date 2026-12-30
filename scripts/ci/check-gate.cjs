#!/usr/bin/env node
'use strict';
// Decides whether a long check runs for this push (tests/ci-check-gate.test.cjs).
// A check does not run again when none of the files it reads changed since the newest commit where it passed on the
// same pull request. The files it reads are its own `pull_request.paths` filter, the list that already decides whether
// GitHub starts it, read in order with its exclusions; the CI files every check depends on always count. A workflow
// without a filter leaves out documentation only. The comparison is with the tree the earlier run tested (for a pull
// request, its head merged with the base as it was then), from the note that run's gate left on its job. History: docs-only pushes skipped the Android journeys from
// 4 December 2026; every long check from 6 December 2026 (owner's decision). Anything else runs, and so does any doubt:
// no earlier passing run on this pull request, a filter or pattern the gate cannot read, history that cannot be
// fetched, or an API error. The skipped jobs count as passed.
// Usage (a `changes` job with actions: read and checks: read, after actions/checkout, with GH_TOKEN):
//   node scripts/ci/check-gate.cjs .github/workflows/<check>.yml
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const doubt = (what) => new Error(`cannot read ${what}`);

/** GitHub path-filter semantics for the patterns this repository uses: `*` within one directory, `**` across them. */
function matches(pattern, file) {
  if (/[?+[\]{}\\]/.test(pattern) || pattern.startsWith('!')) throw doubt(`the pattern ${pattern}`);
  let source = '';
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern.startsWith('**/', i)) { source += '(?:.*/)?'; i += 2; }
    else if (pattern.startsWith('**', i)) { source += '.*'; i += 1; }
    else if (pattern[i] === '*') source += '[^/]*';
    else source += pattern[i].replace(/[.^$|()]/g, '\\$&');
  }
  return new RegExp(`^${source}$`).test(file);
}

const indent = (line) => line.length - line.trimStart().length;
const meaningful = (line) => line.trim() !== '' && !line.trimStart().startsWith('#');

/** The lines nested under `line` (deeper indentation), up to the next sibling or parent. */
function nested(lines, at) {
  const own = indent(lines[at]);
  const out = [];
  for (let i = at + 1; i < lines.length; i += 1) {
    if (meaningful(lines[i]) && indent(lines[i]) <= own) break;
    out.push(lines[i]);
  }
  return out;
}

function scalar(text) {
  const value = text.trim();
  if (value.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(value)) throw doubt(`the item ${value}`);
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.startsWith('"')) {
    if (!/^"[^"\\]*"$/.test(value)) throw doubt(`the item ${value}`);
    return value.slice(1, -1);
  }
  if (!value || /^[&*!|>%@`]/.test(value) || /\s#|[{}[\]]|\$\{\{/.test(value)) throw doubt(`the item ${value}`);
  return value;
}

/** Splits a one-line YAML flow list into its items, quotes respected. */
function flowList(text) {
  const inner = text.trim();
  if (!inner.startsWith('[') || !inner.endsWith(']')) throw doubt(`the list ${inner}`);
  const items = [];
  let current = '';
  let quote = null;
  for (const char of inner.slice(1, -1)) {
    if (quote) { if (char === quote) quote = null; current += char; }
    else if (char === "'" || char === '"') { quote = char; current += char; }
    else if (char === ',') { items.push(current); current = ''; }
    else current += char;
  }
  if (quote) throw doubt(`the list ${inner}`);
  if (current.trim()) items.push(current);
  return items.map(scalar);
}

/** The workflow's `on.pull_request.paths`, in order; null when it has none; throws on anything it cannot read. */
function readPaths(yml) {
  const lines = String(yml).split(/\r?\n/);
  const end = lines.findIndex((line) => /^jobs:/.test(line));
  const header = end < 0 ? lines : lines.slice(0, end);
  const on = header.findIndex((line) => /^on:\s*(#.*)?$/.test(line));
  if (on < 0) throw doubt('the triggers of this workflow');
  const triggers = nested(header, on);
  const pr = triggers.findIndex((line) => /^ {2}pull_request:\s*(#.*)?$/.test(line));
  if (pr < 0) throw doubt('the pull_request trigger of this workflow');
  const filter = nested(triggers, pr);
  if (filter.some((line) => /^\s*paths-ignore:/.test(line))) throw doubt('paths-ignore');
  const at = filter.findIndex((line) => /^ {4}paths:/.test(line));
  if (at < 0) return null;
  const rest = filter[at].replace(/^ {4}paths:/, '').trim();
  if (rest) return flowList(rest);
  const items = nested(filter, at).filter(meaningful);
  if (!items.length || items.some((line) => !/^\s*- /.test(line))) throw doubt('the paths list');
  return items.map((line) => scalar(line.replace(/^\s*- /, '')));
}

/** What every check depends on, whatever its filter says. */
function alwaysRead(file, workflow) {
  return file === workflow || file.startsWith('scripts/ci/') || file === 'scripts/ci-maven-mirror.gradle'
    || file.startsWith('.github/actions/') || file === 'package.json' || file === 'package-lock.json';
}

const documentation = (file) => file.endsWith('.md') || file.startsWith('docs/');

/** Whether a changed file can change the outcome of this check: the last pattern that matches it decides. */
function relevant(file, paths, workflow) {
  if (alwaysRead(file, workflow)) return true;
  if (paths === null) return !documentation(file);
  let included = false;
  for (const pattern of paths) {
    if (pattern.startsWith('!')) { if (matches(pattern.slice(1), file)) included = false; }
    else if (matches(pattern, file)) included = true;
  }
  return included;
}

/** The newest passing run of this pull request for another head commit, or null. */
function previousRun(runs, head, number) {
  const passed = runs
    .filter((run) => run.status === 'completed' && run.conclusion === 'success' && run.head_sha !== head)
    .filter((run) => Array.isArray(run.pull_requests) && run.pull_requests.some((pull) => pull.number === number))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return passed[0] ?? null;
}

const previousPass = (runs, head, number) => previousRun(runs, head, number)?.head_sha ?? null;

// A pull request run tests the merge of its head with the base as it was then. Each gate leaves this note on its own
// job with the commit under test, and the next gate compares with that tree rather than with the head.
const NOTE = 'check-gate-tested';

/** The commit a run tested, from the note its gate left; null when it left none. */
function testedCommit(annotations) {
  const note = (Array.isArray(annotations) ? annotations : []).find((item) => item && item.title === NOTE);
  const sha = String(note?.message || '').trim();
  return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

function decide({ event, previous, changed, paths, workflow, attempt = 1 }) {
  const run = (reason, files = []) => ({ run: true, reason, relevant: files });
  if (event !== 'pull_request') return run(`${event || 'this event'} always runs the check`);
  if (Number(attempt) > 1) return run('an explicit re-run always runs the check');
  if (paths === undefined) return run('the paths filter of this workflow could not be read');
  if (!previous) return run('no earlier passing run of this check on this pull request');
  const since = previous.slice(0, 7);
  if (!changed) return run(`could not compare with ${since}`);
  if (!changed.length) return { run: false, reason: `the tested tree is identical to ${since}, where it passed`, relevant: [] };
  let files;
  try {
    files = changed.filter((file) => relevant(file, paths, workflow));
  } catch (error) {
    return run(`${error.message}`);
  }
  if (files.length) return run(`${files.length} of the files this check reads changed since ${since}`, files);
  return { run: false, reason: `none of the files this check reads changed since ${since}, where it passed`, relevant: [] };
}

function command(name, args) {
  const result = spawnSync(name, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${name} ${args[0]} failed: ${(result.stderr || '').trim().slice(0, 300)}`);
  return result.stdout;
}

/** The commit a run tested, from the note on its gate job in one list of its jobs. GitHub copies a job that passed into the
 * next attempt of a run without its note, so a run with failed jobs run again keeps it on an earlier attempt; every attempt
 * of a run tests the same commit. */
function noteOf(run, list) {
  const jobs = JSON.parse(command('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${run}/${list}`])).jobs || [];
  const gateJob = jobs.find((job) => job.name === 'changes');
  if (!gateJob || !gateJob.check_run_url) throw new Error(`no gate job in run ${run}`);
  return testedCommit(JSON.parse(command('gh', ['api', `${new URL(gateJob.check_run_url).pathname.slice(1)}/annotations?per_page=100`])));
}

function main() {
  const workflow = process.argv[2];
  const event = process.env.GITHUB_EVENT_NAME || '';
  let paths;
  let previous = null;
  let changed = null;
  let note = '';
  try {
    if (!workflow) throw new Error('usage: check-gate.cjs .github/workflows/<check>.yml');
    if (event === 'pull_request') {
      const filter = readPaths(fs.readFileSync(workflow, 'utf8'));
      for (const pattern of filter || []) matches(pattern.replace(/^!/, ''), '');
      paths = filter;
      const pull = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
      const file = workflow.split('/').pop();
      const query = `event=pull_request&branch=${encodeURIComponent(pull.head.ref)}&per_page=50`;
      const runs = JSON.parse(command('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${file}/runs?${query}`])).workflow_runs || [];
      const earlier = previousRun(runs, pull.head.sha, pull.number);
      if (earlier) {
        previous = noteOf(earlier.id, 'jobs?per_page=100&filter=latest');
        for (let past = (Number(earlier.run_attempt) || 1) - 1; !previous && past > 0; past -= 1) {
          previous = noteOf(earlier.id, `attempts/${past}/jobs?per_page=100`);
        }
        if (!previous) throw new Error(`run ${earlier.id} (head ${String(earlier.head_sha).slice(0, 7)}) left no note of the commit it tested`);
        // HEAD is the commit under test (for a pull request, its merge with the base). --no-renames lists a moved file
        // under its old name as well, and -z keeps names unquoted (git quotes Arabic names otherwise).
        command('git', ['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', previous]);
        changed = command('git', ['diff', '--name-only', '--no-renames', '-z', previous, 'HEAD']).split('\0').filter(Boolean);
      }
    }
  } catch (error) {
    note = String(error.message || error);
  }
  if (event === 'pull_request') {
    try {
      console.log(`::notice title=${NOTE}::${command('git', ['rev-parse', 'HEAD']).trim()}`);
    } catch (error) {
      note = note || String(error.message || error);
    }
  }
  const decision = decide({ event, previous, changed, paths, workflow, attempt: process.env.GITHUB_RUN_ATTEMPT || 1 });
  const lines = [`### Check gate (${workflow || 'no workflow'})`, '', `- ${decision.run ? 'Runs' : 'Skipped'}: ${decision.reason}.`];
  if (note) lines.push(`- Ran to be safe after: ${note}`);
  if (decision.relevant.length) {
    lines.push('- Files this check reads that changed:', ...decision.relevant.slice(0, 50).map((name) => `  - \`${name}\``));
  } else if (changed && changed.length) {
    lines.push('- Changed files, none of them read by this check:', ...changed.slice(0, 50).map((name) => `  - \`${name}\``));
  }
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `run=${decision.run}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

module.exports = { matches, readPaths, relevant, previousRun, previousPass, testedCommit, decide };
if (require.main === module) main();
