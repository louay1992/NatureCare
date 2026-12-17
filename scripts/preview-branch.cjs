#!/usr/bin/env node
// Read-only preflight for a reusable Netlify training preview. The previous PR
// must belong to this agent, the old Git branch must be gone and its preview
// database must still appear in the project's Database page. No credential,
// checkout, branch creation, deployment, merge or deletion happens here.
'use strict';
const { execFileSync } = require('node:child_process');
const repo = 'louay1992/NatureCare';
const prefix = { chatgpt: /^(?:chatgpt|codex)\//, claude: /^claude\// };
function check(ok, reason) { if (!ok) throw Error(reason); }
function candidate(agent, pr, history, statuses) {
  check(Object.hasOwn(prefix, agent) && prefix[agent].test(pr.head.ref), 'different agent or unknown branch owner');
  check(pr.head.repo?.full_name === repo && pr.base.repo?.full_name === repo &&
    pr.base.ref === 'main' && pr.state === 'closed' && pr.merged_at && pr.merge_commit_sha, 'no verified main merge');
  check(history.length && history[0].number === pr.number &&
    history.every(p => p.state === 'closed' && p.merged_at && p.head.ref === pr.head.ref),
    'open, unmerged, or more recent use of the branch');
  check(statuses.find(s => s.context === 'netlify/naturecare-operations/deploy-preview')?.state === 'success',
    'no successful operations preview at that commit');
  return pr.head.ref;
}
function preflight(agent, number) {
  check(/^\d+$/.test(number), 'usage: node scripts/preview-branch.cjs chatgpt|claude MERGED_PR_NUMBER');
  const read = (tool, args) => execFileSync(tool,args,{encoding:'utf8'}).trim();
  const api = path => JSON.parse(read('gh',['api','repos/'+repo+'/'+path]));
  const git = (...args) => read('git',args);
  const pr = api('pulls/'+number);
  const history = api('pulls?state=all&sort=created&direction=desc&per_page=100&head='+encodeURIComponent('louay1992:'+pr.head.ref));
  const name = candidate(agent, pr, history, api('commits/'+pr.head.sha+'/status').statuses);
  git('check-ref-format','--branch',name);
  check(!git('ls-remote','--heads','origin','refs/heads/'+name), 'branch still exists; never overwrite it');
  const main = git('rev-parse','origin/main');
  check(git('ls-remote','origin','refs/heads/main').split(/\s/)[0] === main, 'fetch main first');
  git('merge-base','--is-ancestor',pr.merge_commit_sha,main);
  git('merge-base','--is-ancestor',main,'HEAD');
  const training = ['netlify/database','netlify/training','netlify/functions/training.mjs'];
  for (const rev of [pr.head.sha, pr.merge_commit_sha]) {
    check(!git('diff','--name-only',rev,'--',...training), 'training changed; use a fresh isolated database');
  }
  check(!git('ls-files','--others','--exclude-standard','--',...training), 'untracked training files');
  return name;
}
if (require.main === module) {
  try {
    console.log(preflight(process.argv[2],process.argv[3]));
    console.log('Verify the matching idle branch in Netlify and no concurrent use. Create a NEW ref only. Check preview and CI before merge.');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = {candidate};
