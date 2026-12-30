#!/usr/bin/env node
'use strict';
// See TURN.md. Only reserve writes, and only by replacing QUEUE.md at its exact previous blob SHA.
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const repo = 'louay1992/NatureCare';
const lane = 'coordination/ci';
const file = '/contents/QUEUE.md';
const readFile = file + '?ref=' + encodeURIComponent(lane);
const sha = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x) && !/^0+$/.test(x);
const tag = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x);
const ok = (value, message) => { if (!value) throw Error(message); };
const usage = 'node turn.cjs preflight|reserve|check push|draft|retry owner session id branch PR|- baseSHA headSHA queueBlobSHA [runID]';
function integer(value) {
  ok(typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)), usage);
  return Number(value);
}
function options(argv) {
  const [command, action, owner, session, id, branch, number, base, head, blob, run] = argv;
  ok(['preflight','reserve','check'].includes(command) && ['push','draft','retry'].includes(action)
    && argv.length === (action === 'retry' ? 11 : 10), usage);
  const pr = number === '-' ? null : integer(number);
  ok(['chatgpt','claude'].includes(owner) && tag(session) && tag(id) && sha(base) && sha(head) && head !== base && sha(blob), usage);
  ok(typeof branch === 'string' && /^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(branch)
    && !branch.includes('..') && !branch.split('/').some(s => !s || s.startsWith('.') || s.endsWith('.lock') || s.endsWith('.'))
    && !/^(?:main$|coordination\/)/i.test(branch), 'Invalid work branch');
  ok(!(owner === 'chatgpt' ? /^claude\//i : /^(chatgpt|codex)\//i).test(branch), 'Other agent branch');
  ok(!(action === 'draft' && pr !== null) && !(action === 'retry' && pr === null), usage);
  return {command, action, owner, session, id, branch, pr, base, head, blob, run: run ? integer(run) : null};
}
function load(api, expected) {
  const f = api(readFile);
  ok(f.sha === expected && f.type === 'file' && f.encoding === 'base64' && typeof f.content === 'string', 'Stale or unreadable QUEUE.md');
  const bytes = Buffer.from(f.content, 'base64');
  const text = bytes.toString('utf8');
  ok(bytes.length === f.size && !text.includes('\uFFFD'), 'Incomplete QUEUE.md');
  const blocks = [...text.matchAll(/^\x60{3}json[ \t]*\r?\n([\s\S]*?)^\x60{3}[ \t]*\r?$/gm)];
  ok(blocks.length === 1 && (text.match(/^\x60{3}json\b/gm) || []).length === 1, 'Expected one JSON block');
  const block = blocks[0];
  const q = JSON.parse(block[1]);
  const start = block.index + block[0].indexOf('\n') + 1;
  return {q, render: () => text.slice(0,start) + JSON.stringify(q,null,2) + (text.includes('\r\n')?'\r\n':'\n') + text.slice(start+block[1].length)};
}
function validate(q, o) {
  ok(q?.protocol === 'NC-CI/1' && q.frozen === false && Number.isSafeInteger(q.revision)
    && q.revision >= 0 && q.revision < Number.MAX_SAFE_INTEGER && Array.isArray(q.plan), 'Frozen or invalid queue');
  const h = q.handshake;
  ok(tag(h?.round) && h.chatgpt === h.round && h.claude === h.round, 'Both agents must acknowledge this round');
  ok(h.echo === h.round && q.transport?.confirmed === h.round, 'Coordination handshake not confirmed');
  const checking = o.command === 'check';
  ok(checking ? q.active?.state === 'reserved' || q.active?.state === 'running' : q.active === null, 'No matching slot available');
  const all = checking ? [q.active,...q.plan] : q.plan;
  ok(q.plan.every(p => p?.state === 'proposed' && tag(p.id)) && new Set(all.map(p=>p.id)).size === all.length, 'Ambiguous plan');
  ok(Array.isArray(q.history) && !q.history.some(x=>x.id === o.id || x.session === o.session), 'Invalid history or reused reservation');
  const p = all[0];
  ok(p && ['owner','session','id','branch','pr','base','head'].every(k => p[k] === o[k]), 'Wrong turn, session or target');
  ok(p.approvals?.chatgpt === o.id && p.approvals.claude === o.id, 'Two matching approvals required');
  if (checking) {
    ok(p.round === h.round, 'Reservation belongs to a previous round');
    ok(p.state === 'reserved' || o.action === 'retry', 'Already running');
    ok(p.action === o.action || (p.action === 'push' && o.action === 'draft' && o.pr === null), 'Wrong reserved action');
  }
  return p;
}
function idle(api) {
  // Repository-wide, across old heads and all pages. Even one active run blocks entry.
  for (const status of ['requested','waiting','pending','queued','in_progress']) {
    const data = api('/actions/runs?status=' + status + '&per_page=1');
    ok(data.total_count === 0 && Array.isArray(data.workflow_runs) && data.workflow_runs.length === 0, 'Actions busy or unknown: ' + status);
  }
}
function target(o, api) {
  // Do not write to the coordination branch if somebody opened a PR from it.
  for (const branch of [lane,o.branch]) {
    const list = api('/pulls?state=open&head=' + encodeURIComponent('louay1992:' + branch) + '&per_page=2');
    const expected = branch === lane ? null : o.pr;
    ok(Array.isArray(list) && list.length === (expected === null ? 0 : 1), 'Unexpected open PR on ' + branch);
    if (expected !== null) {
      const p = list[0];
      ok(p.number === expected && p.state === 'open' && p.base.ref === 'main' && p.base.sha === o.base
        && p.head.ref === o.branch && p.head.repo.full_name === repo && sha(p.head.sha), 'PR target changed');
      return p.head.sha;
    }
  }
  const ref = 'refs/heads/' + o.branch;
  const refs = api('/git/matching-refs/heads/' + o.branch);
  ok(Array.isArray(refs) && refs.length < 100 && refs.every(r => r.ref?.startsWith(ref)), 'Cannot resolve branch safely');
  const match = refs.find(r => r.ref === ref);
  if (!match) return null;
  ok(sha(match.object.sha), 'Unknown remote commit');
  return match.object.sha;
}
function inspect(o, p, api, git) {
  const remote = target(o, api);
  let attempt = null;
  if (o.action === 'push') {
    ok(git('branch','--show-current') === o.branch && git('rev-parse','HEAD') === o.head && !git('status','--porcelain'), 'Wrong or dirty local branch');
    ok(remote !== o.head, 'Already pushed');
    git('merge-base','--is-ancestor',o.base,o.head);
    if (remote) git('merge-base','--is-ancestor',remote,o.head);
    if (o.command === 'check') ok(p.previous === remote, 'Remote advanced since reservation');
  } else {
    ok(remote === o.head, 'Remote does not match candidate');
    const compare = api('/compare/' + o.base + '...' + o.head + '?per_page=1');
    ok(compare.status === 'ahead' && compare.behind_by === 0, 'Candidate missing main');
    if (o.action === 'retry') {
      const run = api('/actions/runs/' + o.run);
      ok(run.id === o.run && run.event === 'pull_request' && run.head_branch === o.branch && run.head_sha === o.head
        && run.status === 'completed' && run.conclusion === 'failure' && run.pull_requests?.some(r=>r.number === o.pr)
        && Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0, 'Wrong PR or failed run');
      attempt = run.run_attempt;
      if (o.command === 'check') ok(p.run === o.run && p.attempt === attempt, 'Retry changed or already used');
    }
  }
  idle(api);
  ok(api('/git/ref/heads/main').object.sha === o.base, 'main advanced');
  return {previous:remote, attempt};
}
function turn(argv, api, git) {
  const o = options(argv);
  const {q,render} = load(api,o.blob);
  const p = validate(q,o);
  const facts = inspect(o,p,api,git);
  ok(isDeepStrictEqual(load(api,o.blob).q,q), 'Queue changed');
  if (o.command !== 'reserve') return {result:o.command === 'check'?'checked':'eligible',action:o.action,id:o.id,head:o.head,blob:o.blob};
  const now = new Date();
  const local = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Damascus',timeZoneName:'longOffset',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const parts = Object.fromEntries(local.formatToParts(now).map(k=>[k.type,k.value]));
  const stamp = [parts.year,parts.month,parts.day].join('-')+'T'+[parts.hour,parts.minute,parts.second].join(':')+parts.timeZoneName.replace(/^GMT/,'');
  q.active = {...q.plan.shift(),state:'reserved',round:q.handshake.round,action:o.action,run:o.run,...facts,
    reservedAt:stamp};
  q.revision++;
  const content = Buffer.from(render()).toString('base64');
  const receipt = api(file,{message:'Reserve ' + o.id + ' [skip netlify]',branch:lane,sha:o.blob,content});
  const next = receipt?.content?.sha;
  ok(sha(next) && next !== o.blob, 'Uncertain reservation, inspect QUEUE.md');
  const saved = load(api,next).q;
  ok(isDeepStrictEqual(saved,q),'Reservation changed');
  // Never clear a slot automatically on uncertainty or after a timeout.
  return {result:'reserved',id:o.id,revision:q.revision,blob:next,next:'check with this new blob before one action'};
}
function gh(route, body) {
  ok(!body || (route === file && body.branch === lane && sha(body.sha)), 'Unsupported write');
  const args = ['api','--hostname','github.com','repos/'+repo+route];
  if (body) args.push('--method','PUT','--input','-');
  const raw = execFileSync('gh',args,{input:body?JSON.stringify(body):undefined,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
  return JSON.parse(raw);
}
function git(...args) {
  return execFileSync('git',args,{encoding:'utf8',timeout:30000}).trim();
}
if (require.main === module) {
  try { console.log(JSON.stringify(turn(process.argv.slice(2),gh,git))); }
  catch (error) {
    console.error('STOP:',error.message.split('\n')[0]);
    if (process.argv[2] === 'reserve') console.error('Re-read QUEUE.md before any retry. A write may have succeeded.');
    process.exitCode = 1;
  }
}
module.exports = {turn};
