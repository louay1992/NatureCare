#!/usr/bin/env node
'use strict';
// Claude Code PreToolUse hook (.claude/settings.json; owner's decision, 21 December 2026). JSON of the tool call on stdin.
//   Write, Edit:            a migration that is on main is denied; so is a new one whose name or number main cannot take.
//   git commit, git push:   a changed, removed or renamed migration of main asks the owner; a misnumbered new one is denied.
//   merging a pull request: the same rules on the pull request's own head, and one reminder per head when it adds no entry
//                           to docs/handoff/ (the second try goes through: the entry may come in its own pull request).
// It only stops a call or stays silent; it never approves one, so the usual permissions still apply. It is a net for
// mistakes, not a security boundary: a migration written by a shell command is caught at the commit, not before.
const fs = require('node:fs');
const path = require('node:path');
const { DIRECTORY, MAIN, git, versionOf, nameProblem, migrationsAt, migrationsInWorkTree, branchMigrations } = require('./migrations.cjs');

const REPOSITORY = 'louay1992/naturecare';
const RULE = 'docs/working-rules.ar.md section 3';

function answer(permissionDecision, permissionDecisionReason) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } };
}

/** The nearest directory that exists, so that git can run for a file in a new folder. */
function existing(dir) {
  while (!fs.existsSync(dir)) dir = path.dirname(dir);
  return dir;
}

function checkFile(cwd, filePath) {
  const full = path.resolve(cwd, String(filePath ?? ''));
  if (!full.endsWith('.sql') || !full.split(path.sep).join('/').includes(DIRECTORY)) return null;
  const folder = fs.realpathSync(existing(path.dirname(full)));
  const root = git(folder, ['rev-parse', '--show-toplevel']).trim();
  const file = path.relative(root, path.join(folder, path.basename(full))).split(path.sep).join('/');
  if (!file.startsWith(DIRECTORY)) return null;
  const main = migrationsAt(root, MAIN), name = file.slice(DIRECTORY.length), version = versionOf(file);
  if (main.has(file)) {
    return answer('deny', `${name} is on main and may already be applied, so its text never changes (${RULE}). Write a new migration instead.`);
  }
  const problem = nameProblem(name);
  if (problem) return answer('deny', `${problem} (${RULE}).`);
  const last = [...main.keys()].map(versionOf).sort().at(-1) ?? '';
  if (version <= last) {
    return answer('deny', `${name} is not above ${last}, the last version on main. Number it above that and above the migrations of the open pull requests (${RULE}); rename your own unmerged file with git mv, content unchanged.`);
  }
  const twin = [...migrationsInWorkTree(root).keys()].find(other => other !== file && versionOf(other) === version);
  return twin ? answer('deny', `${twin.slice(DIRECTORY.length)} already has the version ${version}.`) : null;
}

function verdict({ changed, misnumbered }, what) {
  if (misnumbered.length) {
    return answer('deny', `${what} has migrations main cannot take: ${misnumbered.join('; ')}. Renumber them, content unchanged (${RULE}).`);
  }
  if (changed.length) {
    return answer('ask', `${what} changes migrations that are on main: ${changed.join('; ')}. ${RULE} forbids it; only the owner can allow it.`);
  }
  return null;
}

function checkMerge(cwd, number) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trim(), ref = `refs/nc/merge-${number}`;
  try {
    git(root, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/main:${MAIN}`, `+refs/pull/${number}/head:${ref}`], { timeout: 45_000 });
  } catch (error) {
    return answer('ask', `Pull request ${number} could not be read before its merge (${error.message}), so its migrations and handoff entry are unchecked.`);
  }
  const stop = verdict(branchMigrations(root, { head: ref }), `Pull request ${number}`);
  if (stop) return stop;
  const added = git(root, ['diff', '--name-only', '--diff-filter=A', `${MAIN}...${ref}`, '--', 'docs/handoff/']).trim();
  if (added) return null;
  const head = git(root, ['rev-parse', ref]).trim();
  const directory = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']).trim(), 'nc-handoff-reminders');
  const marker = path.join(directory, `${number}-${head}`);
  if (fs.existsSync(marker)) return null;
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(marker, '');
  return answer('deny', `Reminder: pull request ${number} adds no entry to docs/handoff/ (AGENTS.md asks for one with every merge). Add it to the branch; if it comes in its own pull request, run the same merge again and it goes through.`);
}

/** The number of the pull request of this repository that a command merges, or null. */
function mergedPullRequest(command) {
  const api = /\brepos\/([\w.-]+\/[\w.-]+)\/pulls\/(\d+)\/(?:merge|ccr\/auto_merge)\b/i.exec(command);
  if (api && api[1].toLowerCase() === REPOSITORY && /(?:-X|--method)[ =]?PUT\b/i.test(command)) return api[2];
  return /\bgh\s+pr\s+merge\s+(\d+)\b/.exec(command)?.[1] ?? null;
}

const WRITES_HISTORY = /(?:^|[\s;&|(])git(?:\s+-{1,2}[\w-]+(?:[ =](?!commit\b|push\b)[^\s;&|]+)?)*\s+(?:commit|push)\b/;

function check({ cwd, tool_name: tool, tool_input: input = {} }) {
  if (tool === 'Write' || tool === 'Edit') return checkFile(cwd, input.file_path);
  if (tool === 'mcp__github__merge_pull_request') {
    return `${input.owner}/${input.repo}`.toLowerCase() === REPOSITORY ? checkMerge(cwd, Number(input.pullNumber)) : null;
  }
  if (tool !== 'Bash') return null;
  const command = String(input.command ?? ''), number = mergedPullRequest(command);
  if (number) return checkMerge(cwd, number);
  if (!WRITES_HISTORY.test(command)) return null;
  return verdict(branchMigrations(git(cwd, ['rev-parse', '--show-toplevel']).trim()), 'This branch');
}

if (require.main === module) {
  try {
    const result = check(JSON.parse(fs.readFileSync(0, 'utf8')));
    if (result) process.stdout.write(JSON.stringify(result));
  } catch (error) {
    // Outside a repository, or without origin/main, there is nothing to compare with: say so and let the call go on.
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse',
      additionalContext: `The migration guard could not run: ${error.message}` } }));
  }
}

module.exports = { mergedPullRequest, WRITES_HISTORY };
