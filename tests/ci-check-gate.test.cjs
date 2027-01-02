const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// A long check does not run again for a push that changes none of the files it reads since it last passed on the same
// pull request. The files it reads are its own `pull_request.paths` filter (the same list that decides whether GitHub
// starts it at all), plus the CI files every check depends on. History: the Android journeys skipped docs-only pushes
// from 4 December 2026 (PR #148); the owner asked on 6 December 2026 (PR #202) to skip every check whose files did not
// change, after each merge from main restarted 48 checks. Anything else runs, and so does any doubt: no earlier passing
// run on this pull request, a pattern the gate cannot read, history that cannot be fetched, or an API error.

const gate=require('../scripts/ci/check-gate.cjs');
const reads=require('../scripts/ci/check-gate-reads.cjs');
const root=path.join(__dirname,'..');
const head='b'.repeat(40);
const passed='a'.repeat(40);
const ours=[{number:148}];

test('a pattern follows GitHub path filters: * stays in one directory, ** crosses them, and may be empty', () => {
  const m=(pattern,file)=>gate.matches(pattern,file);
  assert.equal(m('apps/marketer/**','apps/marketer/src/live/Shell.tsx'),true);
  assert.equal(m('apps/marketer/**','apps/marketer-old/app.json'),false);
  assert.equal(m('apps/**','apps/captain/app.json'),true);
  assert.equal(m('diagnostics-*','diagnostics-core.js'),true);
  assert.equal(m('diagnostics-*','packages/diagnostics-core.js'),false,'a pattern without a slash matches the root only');
  assert.equal(m('diagnostics-core.*','diagnostics-core.test.cjs'),true);
  assert.equal(m('docs/marketer-audit-*','docs/marketer-audit-2026-12.ar.md'),true);
  assert.equal(m('docs/marketer-audit-*','docs/marketer-audit/one.md'),false);
  assert.equal(m('.github/workflows/marketer-*.yml','.github/workflows/marketer-check.yml'),true);
  assert.equal(m('**/*.md','README.md'),true,'**/ may stand for no directory at all');
  assert.equal(m('**/*.md','apps/marketer/docs/a.md'),true);
  assert.equal(m('**/*.md','apps/marketer/app.json'),false);
  assert.equal(m('tests/*peer*','tests/captain-peer-validation.test.cjs'),true);
  assert.equal(m('app-config.js','app-config.jsx'),false,'dots are literal');
  for (const unsupported of ['src/?.ts','src/a+.ts','src/[ab].ts','src/{a,b}.ts']) {
    assert.throws(()=>gate.matches(unsupported,'src/a.ts'),/cannot read/,unsupported+': a pattern the gate cannot read is doubt, and doubt runs');
  }
});

test('the paths filter is read from the workflow, in order, with its exclusions', () => {
  const yml=`name: X\non:\n  workflow_dispatch:\n  pull_request:\n    branches: [main]\n    paths: ['apps/marketer/**', "supabase/**", '!**/*.md', packages/naturecare-ui/**]\n  push:\n    paths: ['other/**']\njobs: {}\n`;
  assert.deepEqual(gate.readPaths(yml),['apps/marketer/**','supabase/**','!**/*.md','packages/naturecare-ui/**']);
  const block=`on:\n  pull_request:\n    paths:\n      - 'apps/**'\n      - "!**/*.md"\n  schedule:\n    - cron: '1 1 * * *'\njobs: {}\n`;
  assert.deepEqual(gate.readPaths(block),['apps/**','!**/*.md']);
  assert.equal(gate.readPaths(`on:\n  pull_request:\n  workflow_dispatch:\njobs: {}\n`),null,'no filter: every file starts the workflow');
  assert.throws(()=>gate.readPaths(`on:\n  pull_request:\n    paths: \${{ fromJSON(x) }}\njobs: {}\n`),/cannot read/);
  assert.throws(()=>gate.readPaths(`on:\n  pull_request:\n    paths-ignore: ['docs/**']\njobs: {}\n`),/cannot read/,'paths-ignore is not read: run');
  assert.throws(()=>gate.readPaths(`on: [pull_request]\njobs: {}\n`),/cannot read/);
});

test('a file counts when the last pattern that matches it includes it, and the CI files always count', () => {
  const paths=['apps/marketer/**','supabase/**','!**/*.md','packages/naturecare-ui/**'];
  const file='.github/workflows/marketer-acceptance.yml';
  const counts=(name)=>gate.relevant(name,paths,file);
  assert.equal(counts('apps/marketer/src/live/Shell.tsx'),true);
  assert.equal(counts('apps/marketer/README.md'),false,'excluded by !**/*.md');
  assert.equal(counts('packages/naturecare-ui/README.md'),true,'included again by a later pattern');
  assert.equal(counts('apps/captain/app.json'),false,'outside the filter');
  assert.equal(counts('docs/agent-handoff.ar.md'),false);
  // What every check depends on, whatever its filter says.
  assert.equal(counts(file),true,'the workflow itself');
  assert.equal(counts('.github/workflows/marketer-check.yml'),false,'another workflow is not this one');
  assert.equal(counts('scripts/ci/check-gate.cjs'),true,'the gate and the other CI scripts');
  assert.equal(counts('scripts/ci-maven-mirror.gradle'),true);
  assert.equal(counts('.github/actions/setup/action.yml'),true,'a local action');
  assert.equal(counts('package.json'),true);
  assert.equal(counts('package-lock.json'),true);
  // With no filter, only documentation is left out (the Android rule since 4 December 2026).
  assert.equal(gate.relevant('docs/a.md',null,file),false);
  assert.equal(gate.relevant('apps/marketer/README.md',null,file),false);
  assert.equal(gate.relevant('docs-generator.cjs',null,file),true);
  assert.equal(gate.relevant('apps/marketer/app.json',null,file),true);
});

test('the reference is the newest passing run of the same pull request for another commit', () => {
  const runs=[
    {head_sha:head,conclusion:'success',status:'completed',created_at:'2026-12-04T06:00:00Z',pull_requests:ours},
    {head_sha:'c'.repeat(40),conclusion:'failure',status:'completed',created_at:'2026-12-04T05:00:00Z',pull_requests:ours},
    {head_sha:'f'.repeat(40),conclusion:'success',status:'completed',created_at:'2026-12-04T04:30:00Z',pull_requests:[{number:202}]},
    {head_sha:'9'.repeat(40),conclusion:'success',status:'completed',created_at:'2026-12-04T04:20:00Z',pull_requests:[]},
    {head_sha:passed,conclusion:'success',status:'completed',created_at:'2026-12-04T04:00:00Z',pull_requests:ours},
    {head_sha:'d'.repeat(40),conclusion:'success',status:'completed',created_at:'2026-12-03T04:00:00Z',pull_requests:ours},
    {head_sha:'e'.repeat(40),conclusion:null,status:'in_progress',created_at:'2026-12-04T07:00:00Z',pull_requests:ours},
    {head_sha:'8'.repeat(40),conclusion:'cancelled',status:'completed',created_at:'2026-12-04T06:30:00Z',pull_requests:ours},
  ];
  // Runs of another pull request, or of none (a fork), are not a reference. GitHub lists a reused branch's old runs under
  // the pull request open on it now, so those can still be one; comparing the trees they tested keeps that sound.
  assert.equal(gate.previousPass(runs,head,148),passed);
  assert.equal(gate.previousPass(runs.filter(r=>r.head_sha!==passed&&r.head_sha!=='d'.repeat(40)),head,148),null);
});

// A pull request run tests the merge of its head with the base as it was then, not the head alone. Each gate leaves a
// note with the commit under test on its own job, and the next gate compares with that tree: comparing with the head
// would miss a base change that the earlier run tested and that has since gone (a revert on main, a retargeted base).
test('the commit a run tested is read from the note its gate left on the changes job', () => {
  const sha='c'.repeat(40);
  assert.equal(gate.testedCommit([{title:'other',message:'d'.repeat(40)},{title:'check-gate-tested',message:sha}]),sha);
  assert.equal(gate.testedCommit([{title:'check-gate-tested',message:'not a commit'}]),null);
  assert.equal(gate.testedCommit([]),null);
  assert.equal(gate.testedCommit(null),null);
});

test('the decision skips only when no file the check reads changed, and only on pull requests', () => {
  const paths=['apps/marketer/**','!**/*.md'];
  const file='.github/workflows/marketer-check.yml';
  const decide=(changed,extra={})=>gate.decide({event:'pull_request',previous:passed,changed,paths,workflow:file,...extra});
  assert.deepEqual(decide(['docs/a.md','apps/captain/app.json','apps/marketer/README.md']),
    {run:false,reason:`none of the files this check reads changed since ${passed.slice(0,7)}, where it passed`,relevant:[]});
  const code=decide(['docs/a.md','apps/marketer/app.json']);
  assert.equal(code.run,true);
  assert.deepEqual(code.relevant,['apps/marketer/app.json']);
  assert.equal(decide(['docs/a.md',file]).run,true,'a change to the workflow runs it');
  assert.equal(decide(['scripts/ci/check-gate.cjs']).run,true,'a change to the gate runs it');
  assert.equal(decide([]).run,false,'a new head with an identical tested tree reuses its passing evidence');
  assert.equal(decide([],{attempt:2}).run,true,'an explicit rerun still runs an identical tree');
  assert.equal(decide(['docs/a.md'],{attempt:2}).run,true,'an explicit rerun also runs documentation-only changes');
  assert.equal(decide(null).run,true,'history that could not be compared');
  assert.equal(decide(['docs/a.md'],{previous:null}).run,true,'no earlier passing run');
  assert.equal(decide(['docs/a.md'],{event:'workflow_dispatch'}).run,true);
  assert.equal(decide(['docs/a.md'],{event:'schedule'}).run,true);
  assert.equal(decide(['docs/a.md'],{paths:undefined}).run,true,'a filter that could not be read');
  assert.equal(decide(['docs/a.md'],{paths:null}).run,false,'no filter: documentation alone is skipped');
});

function git(dir,...args) {
  const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  return r.stdout.trim();
}

const workflowText=`name: Fixture\non:\n  pull_request:\n    paths: ['app/**', '!**/*.md']\njobs: {}\n`;

function fixture(secondFiles,sideFiles=null) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-check-gate-'));
  const origin=path.join(dir,'origin');
  const work=path.join(dir,'work');
  fs.mkdirSync(origin);
  git(origin,'init','-q','-b','main');
  git(origin,'config','user.email','ci@example.test');
  git(origin,'config','user.name','CI');
  for (const sub of ['docs','app','other','.github/workflows']) fs.mkdirSync(path.join(origin,sub),{recursive:true});
  fs.writeFileSync(path.join(origin,'docs','a.md'),'one\n');
  fs.writeFileSync(path.join(origin,'app','main.ts'),'export {}\n');
  fs.writeFileSync(path.join(origin,'app','README.md'),'one\n');
  fs.writeFileSync(path.join(origin,'other','tool.ts'),'export {}\n');
  fs.writeFileSync(path.join(origin,'.github','workflows','fixture.yml'),workflowText);
  git(origin,'add','.');
  git(origin,'commit','-q','-m','first');
  const first=git(origin,'rev-parse','HEAD');
  let side=null;
  if (sideFiles) {
    // Stands for the merge commit an earlier run tested: the head plus a base change that main later dropped.
    git(origin,'checkout','-q','-b','side');
    for (const [name,text] of Object.entries(sideFiles)) fs.writeFileSync(path.join(origin,name),text);
    git(origin,'add','.');
    git(origin,'commit','-q','-m','tested merge');
    side=git(origin,'rev-parse','HEAD');
    git(origin,'checkout','-q','main');
  }
  for (const [name,text] of Object.entries(secondFiles)) {
    if (text===null) fs.rmSync(path.join(origin,name));
    else fs.writeFileSync(path.join(origin,name),text);
  }
  git(origin,'add','.');
  git(origin,'commit','-q','-m','second');
  const second=git(origin,'rev-parse','HEAD');
  // Like actions/checkout: a shallow clone of the commit under test only.
  git(dir,'clone','-q','--depth=1','file://'+origin,work);
  // A stand-in for gh api: the runs of the workflow, the jobs of a run, and the notes on the changes job.
  fs.writeFileSync(path.join(dir,'gh'),`#!/usr/bin/env node
const runs=JSON.parse(process.env.GATE_RUNS);
if (process.env.GATE_FAIL) { console.error('HTTP 502'); process.exit(1); }
const url=process.argv[3]||'';
let m;
if (/^repos\\/louay1992\\/NatureCare\\/actions\\/workflows\\/fixture\\.yml\\/runs\\?/.test(url)) console.log(JSON.stringify({workflow_runs:runs}));
else if ((m=/^repos\\/louay1992\\/NatureCare\\/actions\\/runs\\/(\\d+)(?:\\/attempts\\/(\\d+))?\\/jobs/.exec(url))) console.log(JSON.stringify({jobs:[
  {name:'build',check_run_url:'https://api.github.com/repos/louay1992/NatureCare/check-runs/9'+m[1]},
  {name:'changes',check_run_url:'https://api.github.com/repos/louay1992/NatureCare/check-runs/'+m[1]+(m[2]?'00'+m[2]:'')}]}));
else if ((m=/^repos\\/louay1992\\/NatureCare\\/check-runs\\/(\\d+?)(?:00(\\d+))?\\/annotations/.exec(url))) {
  const run=runs.find((r)=>String(r.id)===m[1]),tested=run&&(m[2]?(run.attempts||{})[m[2]]:run.tested);
  console.log(JSON.stringify(tested?[{title:'check-gate-tested',message:tested}]:[]));
} else process.exit(9);
`,{mode:0o700});
  const event=path.join(dir,'event.json');
  fs.writeFileSync(event,JSON.stringify({pull_request:{number:148,head:{sha:second,ref:'feature'}}}));
  return {dir,work,first,second,side,event};
}

function runGate(f,runs,extra={}) {
  const output=path.join(f.dir,'output');
  const summary=path.join(f.dir,'summary');
  fs.writeFileSync(output,'');
  fs.rmSync(summary,{force:true});
  const r=spawnSync(process.execPath,[path.join(root,'scripts/ci/check-gate.cjs'),'.github/workflows/fixture.yml'],{
    cwd:f.work,encoding:'utf8',
    // A first attempt unless the test says otherwise: a CI rerun of this shard sets GITHUB_RUN_ATTEMPT for the whole job,
    // and the gate would then run every check as an explicit rerun.
    env:{...process.env,PATH:f.dir+path.delimiter+process.env.PATH,GITHUB_EVENT_NAME:'pull_request',GITHUB_EVENT_PATH:f.event,
      GITHUB_REPOSITORY:'louay1992/NatureCare',GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary,GATE_RUNS:JSON.stringify(runs),
      GITHUB_RUN_ATTEMPT:'1',...extra},
  });
  assert.equal(r.status,0,'the gate never fails the workflow: '+r.stderr);
  return {output:fs.readFileSync(output,'utf8'),summary:fs.existsSync(summary)?fs.readFileSync(summary,'utf8'):'',stdout:r.stdout};
}

const passRun=(f,tested=f.first)=>[{id:7,head_sha:f.first,tested,conclusion:'success',status:'completed',created_at:'2026-12-04T04:00:00Z',pull_requests:ours}];

test('end to end: a push that changes only files outside the filter skips the check and says why', () => {
  const f=fixture({'docs/a.md':'two\n','other/tool.ts':'export const y=2\n','app/README.md':'two\n'});
  try {
    const r=runGate(f,passRun(f));
    assert.match(r.output,/^run=false$/m);
    assert.match(r.summary,/none of the files this check reads changed since/);
    assert.match(r.summary,/other\/tool\.ts/,'the summary lists what changed');
    assert.ok(r.stdout.includes(`::notice title=check-gate-tested::${f.second}`),'the gate leaves a note with the commit under test');
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: the gate compares with the tree the earlier run tested, not with its head', () => {
  const f=fixture({'docs/a.md':'two\n'},{'app/extra.ts':'export const fromBase=1\n'});
  try {
    const r=runGate(f,passRun(f,f.side));
    assert.match(r.output,/^run=true$/m,'a base change the earlier run tested is gone now: run');
    assert.match(r.summary,/app\/extra\.ts/);
    assert.match(runGate(f,passRun(f,f.first)).output,/^run=false$/m);
    assert.match(runGate(f,passRun(f,null)).output,/^run=true$/m,'an earlier run without a note (before the gate kept one): run');
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: a run whose failed jobs were run again is compared by the note of an earlier attempt', () => {
  // GitHub copies a job that passed into the next attempt without its note (run 52482856370, 29 December 2026), so one
  // job run again used to make the whole check run at the next push. Every attempt of a run tests the same commit.
  const f=fixture({'docs/a.md':'two\n'});
  const again=(run_attempt,attempts)=>passRun(f,null).map((run)=>({...run,run_attempt,attempts}));
  try {
    assert.match(runGate(f,again(2,{1:f.first})).output,/^run=false$/m);
    assert.match(runGate(f,again(3,{1:f.first})).output,/^run=false$/m,'two attempts back');
    assert.match(runGate(f,again(2,{})).output,/^run=true$/m,'no attempt left a note: run');
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: a file named in Arabic counts', () => {
  // git quotes such names unless asked not to, and a quoted name matches no pattern.
  const f=fixture({'app/شعار.ts':'export {}\n'});
  try {
    const r=runGate(f,passRun(f));
    assert.match(r.output,/^run=true$/m);
    assert.ok(r.summary.includes('app/شعار.ts'),r.summary);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: identical tested trees are reused on a new head, but an explicit rerun runs', () => {
  const f=fixture({'docs/a.md':'two\n'});
  try {
    // The earlier passing merge had the current tree under another head (a merge from main).
    assert.match(runGate(f,passRun(f,f.second)).output,/^run=false$/m);
    assert.match(runGate(f,passRun(f,f.second)).summary,/tree is identical/);
    assert.match(runGate(f,passRun(f,f.second),{GITHUB_RUN_ATTEMPT:'2'}).output,/^run=true$/m);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: a file in the filter, no passing run, an API error, or a run for another pull request runs the check', () => {
  const f=fixture({'docs/a.md':'two\n','app/main.ts':'export const x=1\n'});
  try {
    const r=runGate(f,passRun(f));
    assert.match(r.output,/^run=true$/m);
    assert.match(r.summary,/app\/main\.ts/,'the summary names the file that made it run');
    assert.match(runGate(f,[]).output,/^run=true$/m);
    assert.match(runGate(f,passRun(f),{GATE_FAIL:'1'}).output,/^run=true$/m);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
  const g=fixture({'docs/a.md':'two\n'});
  try {
    const other=[{...passRun(g)[0],pull_requests:[{number:202}]}];
    assert.match(runGate(g,passRun(g)).output,/^run=false$/m,'the same run for this pull request would skip');
    assert.match(runGate(g,other).output,/^run=true$/m);
  } finally { fs.rmSync(g.dir,{recursive:true,force:true}); }
});

test('end to end: a file moved out of the filter counts under its old name too', () => {
  // git diff reports a rename under its new name only; the gate asks for both sides.
  const f=fixture({'app/main.ts':null,'other/main.ts':'export {}\n'});
  try {
    const r=runGate(f,passRun(f));
    assert.match(r.output,/^run=true$/m);
    assert.match(r.summary,/app\/main\.ts/);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: a workflow whose filter cannot be read runs the check', () => {
  const f=fixture({'docs/a.md':'two\n','.github/workflows/fixture.yml':workflowText.replace("paths: ['app/**', '!**/*.md']",'paths: ${{ x }}')});
  try {
    const r=runGate(f,passRun(f));
    assert.match(r.output,/^run=true$/m);
    assert.match(r.summary,/Ran to be safe/);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

// Every workflow a pull request starts either sits behind the gate, job by job, or is named here with the reason.
const gated={
  'marketer-check':['static','journeys'],
  'marketer-acceptance':['apk','http','web-export','web-catalogue','acceptance','catalogue'],
  // «مشرفة NatureCare»: its acceptance APK built once, then each device part on its own emulator and server.
  'supervisor-acceptance':['apk','device'],
  'marketer-apk':['marketer'],
  'marketer-tracking-native':['native'],
  // Back, the address and push links in the production marketer web, one job per device (Chromium and WebKit).
  'marketer-web-navigation':['navigation','ai-system-answers','order-reconfirm','motion-parity'],
  // The marketer web as an installable app (splash, manifest, worker, offline, updates, the install invitation), one
  // job per device (Chromium and WebKit), and the Apple pass's journeys, one job per journey and device.
  'marketer-web':['pwa','apple'],
  'captain-native':['preview','production-candidate','web-fixtures','exchange-journey'],
  // Transfers, incentives and the ring of a fast order on the captain's own phone, each on its own emulator and server.
  'captain-transfer-acceptance':['apk','android','incentives','ring'],
  'captain-peer-validation':['database','captain'],
  // The console's main journeys on a phone, one job per engine (WebKit and Chromium).
  'console-engines':['journeys'],
  // The customer store: its static checks and its journeys in a browser on the isolated local server.
  'customer-check':['static','journeys'],
  // Pricing and store management across the marketer, supervisor and customer apps on one local database.
  'pricing-showcase':['apps','journeys'],
  // The change-only catalogue sync, and its night jobs' locks, under real concurrent transactions on PostgreSQL 17.
  'catalogue-concurrency':['catalogue-concurrency','catalogue-night-locks'],
  // The marketer app's sync driver against a wide event at 5,200 SKUs on PostgreSQL 17 (phase B acceptance).
  'catalogue-wide-narrow':['wide-narrow'],
};
const ungated={
  'catalogue-cutouts':'narrow path filter on the image worker, gallery and workflow; verify runs on every matching PR, isolation only on main',
  'notifications':'required on every pull request, documentation included',
  'commerce-validation':'required on every pull request, documentation included',
  // Seconds of git, less than the gate's own job. It reads main as it is now, so an unchanged branch can turn wrong.
  'migration-check':'runs on every pull request, and its answer depends on main, not only on the files of the branch',
  'marketer-preview':'the preview contract is short and guards the OTA channel; publishing is a manual dispatch',
  // Its browser test drives the built site (npm run build reads the whole web root) and the rest is one test of a few
  // seconds, less than the gate's own job: about a minute in all, it runs whenever GitHub starts it.
  'app-diagnostics':'its browser test runs on the built site, which reads the whole web root; the rest takes seconds',
  // The browser half of the peer operations check (its database and captain halves sit behind the gate in
  // captain-peer-validation): it builds and checks the whole site and console and drives them with both captains.
  'captain-peer-browser':'builds and checks the whole site and console (npm run check, npm run build) and drives them in a browser, so it reads the whole web root',
};

function jobBlock(yml,job) {
  const start=yml.indexOf(`\n  ${job}:\n`);
  assert.ok(start>=0,job+': job not found');
  const rest=yml.slice(start+1);
  const next=rest.slice(1).search(/\n  [A-Za-z0-9_-]+:\n/);
  return next<0?rest:rest.slice(0,next+1);
}

test('every workflow a pull request starts is either behind the gate or named with its reason', () => {
  const dir=path.join(root,'.github/workflows');
  const starts=fs.readdirSync(dir).filter((name)=>/\.ya?ml$/.test(name))
    .filter((name)=>/^on:[\s\S]*?\n  pull_request:/m.test(fs.readFileSync(path.join(dir,name),'utf8').split(/\njobs:/)[0]))
    .map((name)=>name.replace(/\.ya?ml$/,''));
  assert.deepEqual(starts.sort(),[...Object.keys(gated),...Object.keys(ungated)].sort());
  for (const name of Object.keys(ungated)) assert.doesNotMatch(read(`.github/workflows/${name}.yml`),/check-gate\.cjs/,name);
});

// Jobs a workflow's nightly run on main leaves out: the catalogue checks at 5,200 products measure a change under review
// and run on pull requests and manual runs only.
const notNightly={'marketer-acceptance:web-export':true,'marketer-acceptance:web-catalogue':true,'marketer-acceptance:catalogue':true};

test('each gated workflow runs the gate against itself, and each long job waits on it', () => {
  for (const [name,jobs] of Object.entries(gated)) {
    const file=`.github/workflows/${name}.yml`;
    const yml=read(file);
    const paths=gate.readPaths(yml);
    assert.ok(Array.isArray(paths)&&paths.length>0,file+': the gate reads its filter');
    for (const pattern of paths) gate.matches(pattern.replace(/^!/,''),'apps/marketer/app.json');
    const changes=jobBlock(yml,'changes');
    assert.ok(changes.includes(`node scripts/ci/check-gate.cjs ${file}`),file+': gate runs against its own workflow');
    assert.match(changes,/actions: read/,file+': the gate reads earlier runs');
    assert.match(changes,/checks: read/,file+': and the note each run left with the commit it tested');
    assert.match(changes,/actions\/checkout@/,file+': the gate compares the commit under test');
    assert.match(changes,/run: \$\{\{ steps\.gate\.outputs\.run \}\}/,file);
    for (const job of jobs) {
      const block=jobBlock(yml,job);
      assert.match(block,/\n    needs: (changes|\[changes(, [a-z-]+)*\])\n/,`${file}: ${job} waits on the gate`);
      const deferredBuild=(name==='marketer-acceptance' && ['apk','acceptance','catalogue'].includes(job))
        || (name==='marketer-apk' && job==='marketer');
      const condition="needs.changes.outputs.run == 'true'"+(deferredBuild?" && needs.changes.outputs.android == 'true'":"")
        +(notNightly[`${name}:${job}`]?" && github.event_name != 'schedule'":"");
      assert.ok(block.includes(`\n    if: ${condition}\n`),`${file}: ${job} obeys the gate and any owner build policy`);
    }
  }
  assert.ok(!fs.existsSync(path.join(root,'scripts/ci/android-gate.cjs')),'one gate for every check');
});

test('every job of a gated workflow waits on the gate', () => {
  // A job left out would run on every push whatever changed, and its reads would not be held to the filter's test.
  for (const name of Object.keys(gated)) {
    const yml=read(`.github/workflows/${name}.yml`);
    const jobs=[...yml.split(/\njobs:\n/)[1].matchAll(/^  ([A-Za-z0-9_-]+):/gm)].map((m)=>m[1]);
    assert.deepEqual(jobs.filter((job)=>job!=='changes').sort(),[...gated[name]].sort(),name);
  }
});

// The gate is only as safe as the filters: a file a check reads but its filter leaves out would be skipped. The scan
// starts from every tracked file in the filter and every file the workflow names, follows imports, requires, workspace
// packages (@naturecare/…), the package scripts the workflow runs, globs, relative paths in strings, paths built in
// template literals (`console-assets/captain-icon-${id}.png`) and strings that name a tracked file from the root (a build
// script's list of files to copy), and lists what it reaches outside the filter.
test('the reads scan follows names, imports, requires, workspace packages and relative paths out of the filter', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-check-reads-'));
  try {
    const files={
      '.github/workflows/w.yml':"on:\n  pull_request:\n    paths: ['app/**', '!**/*.md']\njobs:\n  t:\n    defaults:\n      run:\n        working-directory: app\n    steps:\n      - run: node ../tools/run.cjs && python3 tests/check.py && npm run check && node ../lib/*.cjs\n",
      'app/main.ts':"import x from '../lib/x';\nimport { Card } from '@naturecare/kit';\nexport default x;\n",
      // A path built in a template literal names every tracked file its fixed parts match.
      'app/icons.ts':"const icon=(id)=>`../assets/icon-${id}.png`;\nconst root=(id)=>`vendor/v-${id}.js`;\nconst any=(a,b)=>`${a}/${b}`;\n",
      'assets/icon-a.png':'\n','assets/icon-b.png':'\n','vendor/v-x.js':'\n',
      'app/build.gradle':"apply from: '../gradle/shared.gradle'\n",
      'app/README.md':"See ../notes/ignored.ts\n",
      'app/tests/check.py':"open('../../config/c.toml')\nimport helper\n",
      'app/tests/helper.py':"\n",
      'lib/x.ts':"import c from '../config/c.json';\nexport default c;\n",
      'config/c.json':'{}\n','config/c.toml':'\n','gradle/shared.gradle':'\n','notes/ignored.ts':'\n',
      'tools/run.cjs':"require('./helper.cjs');\n",'tools/helper.cjs':"const copied=['vendor/lib.js','not/tracked.js'];\n",
      'vendor/lib.js':'\n','vendor/other.js':'\n',
      'app/package.json':'{"scripts":{"check":"node ../scripts/check.cjs && npm run inner","inner":"node ../scripts/inner.cjs","unused":"node ../tools/never.cjs"}}\n',
      'scripts/check.cjs':'\n','scripts/inner.cjs':'\n','tools/never.cjs':'\n','lib/y.cjs':'\n',
      // The root manifest always counts (dependencies), but only the scripts a workflow runs are followed.
      'package.json':'{"scripts":{"build":"node tools/all.cjs"}}\n','tools/all.cjs':'\n',
      // CI scripts count for every check; the examples in them are not followed.
      'scripts/ci/gate.cjs':"const example='other/z.cjs';\n",'other/z.cjs':'\n',
      'packages/kit/package.json':'{"name":"@naturecare/kit"}\n','packages/kit/index.ts':'export {}\n',
      'other/unrelated.ts':"import '../config/c.json';\n",
    };
    for (const [name,text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true}); fs.writeFileSync(path.join(dir,name),text); }
    git(dir,'init','-q'); git(dir,'add','.');
    assert.deepEqual(reads.missingReads(dir,'.github/workflows/w.yml'),
      ['assets/icon-a.png','assets/icon-b.png','config/c.json','config/c.toml','gradle/shared.gradle','lib/x.ts','lib/y.cjs','packages/kit/package.json','scripts/check.cjs','scripts/inner.cjs','tools/helper.cjs','tools/run.cjs','vendor/lib.js','vendor/v-x.js']);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('every file a gated check names or imports is inside its own filter', () => {
  for (const name of Object.keys(gated)) assert.deepEqual(reads.missingReads(root,`.github/workflows/${name}.yml`),[],name);
});

// Split checks (owner's decision, 6 December 2026): the APK is built once in its own job behind the gate, and the device
// job waits on it and installs that APK, so «Re-run failed jobs» repeats the device part alone and never the build.
test('each Android device journey installs an APK built once in its own job', () => {
  for (const [file,job] of [['.github/workflows/marketer-acceptance.yml','acceptance'],['.github/workflows/marketer-acceptance.yml','catalogue'],['.github/workflows/captain-transfer-acceptance.yml','android'],['.github/workflows/captain-transfer-acceptance.yml','incentives'],['.github/workflows/captain-transfer-acceptance.yml','ring']]) {
    const yml=read(file);
    const condition="needs.changes.outputs.run == 'true'"+(file.includes('marketer-acceptance')?" && needs.changes.outputs.android == 'true'":"");
    const night=job==='catalogue'?" && github.event_name != 'schedule'":"";
    assert.ok(yml.includes(`\n  apk:\n    needs: changes\n    if: ${condition}\n`),file+': the build waits on the gate and owner policy');
    assert.ok(yml.includes(`\n  ${job}:\n    needs: [changes, apk]\n    if: ${condition}${night}\n`),file+': journey waits on the gate and the build');
    const device=yml.slice(yml.indexOf(`\n  ${job}:\n`));
    assert.match(device,/actions\/download-artifact@/,file+': the device job installs the APK built once');
    assert.doesNotMatch(device,/gradlew /,file+': the device job builds nothing');
  }
});

test('the owner can defer marketer Android packages while isolated HTTP acceptance stays enabled', () => {
  const policy=JSON.parse(read('config/app-build-policy.json'));
  assert.equal(typeof policy.marketerAndroidBuildsEnabled,'boolean');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'nc-build-policy-'));
  try {
    const output=path.join(temp,'output'),summary=path.join(temp,'summary');
    const run=spawnSync(process.execPath,['scripts/app-build-policy.cjs'],{
      cwd:root,env:{...process.env,GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary},encoding:'utf8',
    });
    assert.equal(run.status,0,run.stderr);
    assert.equal(fs.readFileSync(output,'utf8'),`enabled=${policy.marketerAndroidBuildsEnabled}\n`);
    for(const name of ['marketer-apk','marketer-acceptance']) {
      const changes=jobBlock(read(`.github/workflows/${name}.yml`),'changes');
      assert.ok(changes.includes('android: ${{ steps.policy.outputs.enabled }}'));
      assert.ok(changes.includes('node scripts/app-build-policy.cjs'));
    }
    const http=jobBlock(read('.github/workflows/marketer-acceptance.yml'),'http');
    assert.match(http,/\n    if: needs\.changes\.outputs\.run == 'true'\n/);
    assert.doesNotMatch(http,/outputs\.android/,'server acceptance must not depend on an APK');
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});

test('Android builds in CI read Maven Central through the mirror and keep the Gradle cache', () => {
  const mirror=read('scripts/ci-maven-mirror.gradle');
  assert.ok(mirror.includes('https://maven-central.storage-download.googleapis.com/maven2/'));
  assert.match(mirror,/beforeSettings/,'included builds (the React Native Gradle plugin) resolve their plugins through it too');
  assert.match(mirror,/gradlePluginPortal\(\)/);
  const builds=['marketer-acceptance','marketer-apk','marketer-tracking-native','captain-native','captain-transfer-acceptance'];
  for (const name of builds) {
    const yml=read(`.github/workflows/${name}.yml`);
    const gradlew=yml.split('\n').filter((line)=>/gradlew /.test(line));
    assert.ok(gradlew.length>0,name);
    for (const line of gradlew) assert.match(line,/--init-script \S*ci-maven-mirror\.gradle/,name+': '+line.trim());
    assert.match(yml,/setup-gradle@[^\n]*\n\s+with:\n\s+cache-read-only: false/,name+': a pull request keeps its Gradle cache for its next run');
  }
  assert.ok(!fs.existsSync(path.join(root,'scripts/captain-ci-repositories.gradle')),'one mirror script for both apps');
  // Downloading every dependency again on each run is what Maven Central throttled. A refresh is kept only as the
  // retry after a failed build, for a stale negative result in the cache (the Foojay case, docs/preview-delivery-recovery.ar.md).
  const acceptance=read('.github/workflows/marketer-acceptance.yml');
  const first=acceptance.split('\n').find((line)=>/gradlew .*:app:assembleRelease/.test(line));
  const [build,retry]=first.split('||');
  assert.doesNotMatch(build,/--refresh-dependencies/);
  assert.match(retry,/^ \.\/gradlew [^\n]*--refresh-dependencies/);
});

test('a download of the repository that stands still is cut off and tried again, in every workflow', () => {
  // On 29 December 2026 five jobs waited 12 to 20 minutes in actions/checkout on a connection that sent nothing, until
  // their own limit cancelled them. The action tries a failed fetch three times, but git waits on a silent connection for
  // ever unless these two variables tell it when a transfer is too slow; the action hands its environment to git.
  const dir=path.join(root,'.github/workflows');
  const without=fs.readdirSync(dir).filter(name=>/\.ya?ml$/.test(name)).filter(name=>{
    const text=fs.readFileSync(path.join(dir,name),'utf8');
    if (!text.includes('actions/checkout@')) return false;
    const env=/^env:\n((?:(?:  .*)?\n)+)/m.exec(text)?.[1]||'';
    return !/^  GIT_HTTP_LOW_SPEED_LIMIT: '1000'$/m.test(env) || !/^  GIT_HTTP_LOW_SPEED_TIME: '60'$/m.test(env);
  });
  assert.deepEqual(without,[],'add GIT_HTTP_LOW_SPEED_LIMIT and GIT_HTTP_LOW_SPEED_TIME to the env of the workflow');
});
