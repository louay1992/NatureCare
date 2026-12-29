#!/usr/bin/env node
'use strict';
// Runs a hook command of .claude/settings.json with the end of the session's transcript when the whole is too long for it
// (owner's decision, 29 December 2026): node with-transcript-end.cjs npx @nizos/probity --agent claude-code
// Probity refuses to read a transcript over 100 MB, so in a long session it denied every guarded write before its rule had
// looked at it. The rule judges by the last ten events, and the last 32 MB hold hundreds of them.
// Nothing else changes: the command gets the call as it came, and its answer, its words and its exit code are passed on. It
// decides nothing by itself: when the end cannot be cut, the command gets the transcript's own path and answers for itself.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const READ = 100 * 1024 * 1024; // the most Probity reads
const KEPT = 32 * 1024 * 1024;

/** Copies the last whole lines of a transcript over the limit into the folder. Null when it is short enough. */
function cut(transcript, folder) {
  const source = fs.openSync(transcript, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const { size } = fs.fstatSync(source);
    if (size <= READ) return null;
    const end = Buffer.alloc(KEPT), read = fs.readSync(source, end, 0, KEPT, size - KEPT);
    const copy = path.join(folder(), 'transcript.jsonl');
    fs.writeFileSync(copy, end.subarray(end.indexOf('\n') + 1, read), { mode: 0o600, flag: 'wx' });
    return copy;
  } finally { fs.closeSync(source); }
}

const [command, ...args] = process.argv.slice(2);
let input = fs.readFileSync(0), folder = null;
try {
  const call = JSON.parse(input), copy = cut(call.transcript_path, () => folder = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-transcript-')));
  if (copy) input = JSON.stringify({ ...call, transcript_path: copy });
} catch { /* The command reads the transcript itself, and says what is wrong with it. */ }
const { status, error } = spawnSync(command, args, { input, stdio: ['pipe', 'inherit', 'inherit'] });
if (folder) fs.rmSync(folder, { recursive: true, force: true });
if (error) process.stderr.write(`${command}: ${error.message}\n`);
process.exitCode = status ?? 1;
