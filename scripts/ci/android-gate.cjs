#!/usr/bin/env node
'use strict';
// Decides whether an Android device journey runs for this push (tests/ci-android-gate.test.cjs).
// The journeys take 40 to 60 minutes. A push that changes only documentation since the newest passing run of the
// same journey on the same pull request does not run it again (owner's decision, 4 December 2026). Anything else
// runs it, and so does any doubt: no earlier passing run, history that cannot be fetched, or an API error.
// Usage (in a workflow step with GH_TOKEN): node scripts/ci/android-gate.cjs .github/workflows/<journey>.yml
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

/** Markdown anywhere and the docs directory; no file the apps, the server or the tests read. */
function docsOnly(files) {
  return files.length > 0 && files.every((file) => file.endsWith('.md') || file.startsWith('docs/'));
}

/** The head commit of the newest passing run for another commit, or null. */
function previousPass(runs, head) {
  const passed = runs
    .filter((run) => run.status === 'completed' && run.conclusion === 'success' && run.head_sha !== head)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return passed[0]?.head_sha ?? null;
}

function decide({ event, previous, changed }) {
  if (event !== 'pull_request') return { run: true, reason: `${event} always runs the journey` };
  if (!previous) return { run: true, reason: 'no earlier passing run of this journey on this pull request' };
  if (!changed) return { run: true, reason: `could not compare with ${previous.slice(0, 7)}` };
  if (!docsOnly(changed)) return { run: true, reason: `files other than documentation changed since ${previous.slice(0, 7)}` };
  return { run: false, reason: `only documentation changed since ${previous.slice(0, 7)}, where this journey passed` };
}

function command(name, args) {
  const result = spawnSync(name, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${name} ${args[0]} failed: ${(result.stderr || '').trim().slice(0, 300)}`);
  return result.stdout;
}

function main() {
  const workflow = process.argv[2];
  const event = process.env.GITHUB_EVENT_NAME || '';
  let previous = null;
  let changed = null;
  let note = '';
  try {
    if (!workflow) throw new Error('usage: android-gate.cjs .github/workflows/<journey>.yml');
    if (event === 'pull_request') {
      const pull = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
      const head = pull.head.sha;
      const file = workflow.split('/').pop();
      const query = `event=pull_request&branch=${encodeURIComponent(pull.head.ref)}&per_page=50`;
      const runs = JSON.parse(command('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${file}/runs?${query}`])).workflow_runs || [];
      previous = previousPass(runs, head);
      if (previous) {
        command('git', ['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', previous, head]);
        changed = command('git', ['diff', '--name-only', previous, head]).split('\n').filter(Boolean);
      }
    }
  } catch (error) {
    note = String(error.message || error);
  }
  const decision = decide({ event, previous, changed });
  const lines = [`### Android journey gate`, '', `- ${decision.run ? 'Runs' : 'Skipped'}: ${decision.reason}.`];
  if (note) lines.push(`- Ran to be safe after: ${note}`);
  if (changed && changed.length) lines.push('- Changed files:', ...changed.slice(0, 50).map((name) => `  - \`${name}\``));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `run=${decision.run}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

module.exports = { docsOnly, previousPass, decide };
if (require.main === module) main();
