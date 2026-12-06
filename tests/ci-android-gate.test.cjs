const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// The Android device journeys take 40 to 60 minutes. A push that changes only documentation since the last
// passing run of the same journey on the same pull request does not run it again (owner's decision, 4 December
// 2026, after merging a docs-only change from main restarted every check on PR #148). Anything else runs it,
// and so does any doubt: no earlier passing run, a history that cannot be fetched, or an API error.

const gate=require('../scripts/ci/android-gate.cjs');
const root=path.join(__dirname,'..');
const head='b'.repeat(40);
const passed='a'.repeat(40);

test('only Markdown files and the docs directory count as documentation', () => {
  assert.equal(gate.docsOnly(['docs/agent-handoff.ar.md']),true);
  assert.equal(gate.docsOnly(['README.md','apps/marketer/README.md','docs/investment/notes.txt']),true);
  assert.equal(gate.docsOnly(['docs/agent-handoff.ar.md','apps/marketer/src/live/Shell.tsx']),false);
  assert.equal(gate.docsOnly(['tests/acceptance/android_journey.py']),false);
  assert.equal(gate.docsOnly(['.github/workflows/marketer-acceptance.yml']),false);
  assert.equal(gate.docsOnly(['docs-generator.cjs']),false);
  assert.equal(gate.docsOnly([]),false,'no difference at all is not a reason to skip: rerun on request still runs');
});

test('the newest passing run of the journey for another commit of the same pull request is the reference', () => {
  const runs=[
    {head_sha:head,conclusion:'success',status:'completed',created_at:'2026-12-04T06:00:00Z'},
    {head_sha:'c'.repeat(40),conclusion:'failure',status:'completed',created_at:'2026-12-04T05:00:00Z'},
    {head_sha:passed,conclusion:'success',status:'completed',created_at:'2026-12-04T04:00:00Z'},
    {head_sha:'d'.repeat(40),conclusion:'success',status:'completed',created_at:'2026-12-03T04:00:00Z'},
    {head_sha:'e'.repeat(40),conclusion:null,status:'in_progress',created_at:'2026-12-04T07:00:00Z'},
  ];
  assert.equal(gate.previousPass(runs,head),passed);
  assert.equal(gate.previousPass(runs.filter(r=>r.head_sha!==passed&&r.head_sha!=='d'.repeat(40)),head),null);
});

test('the decision skips only a docs-only difference from a passing commit, and only on pull requests', () => {
  assert.deepEqual(gate.decide({event:'pull_request',previous:passed,changed:['docs/a.md']}),{run:false,reason:`only documentation changed since ${passed.slice(0,7)}, where this journey passed`});
  assert.equal(gate.decide({event:'pull_request',previous:passed,changed:['docs/a.md','apps/marketer/app.json']}).run,true);
  assert.equal(gate.decide({event:'pull_request',previous:null,changed:null}).run,true);
  assert.equal(gate.decide({event:'pull_request',previous:passed,changed:null}).run,true);
  assert.equal(gate.decide({event:'workflow_dispatch',previous:passed,changed:['docs/a.md']}).run,true);
});

function git(dir,...args) {
  const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  return r.stdout.trim();
}

function fixture(secondFiles) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-android-gate-'));
  const origin=path.join(dir,'origin');
  const work=path.join(dir,'work');
  fs.mkdirSync(origin);
  git(origin,'init','-q','-b','main');
  git(origin,'config','user.email','ci@example.test');
  git(origin,'config','user.name','CI');
  fs.mkdirSync(path.join(origin,'docs'));
  fs.writeFileSync(path.join(origin,'docs','a.md'),'one\n');
  fs.writeFileSync(path.join(origin,'app.ts'),'export {}\n');
  git(origin,'add','.');
  git(origin,'commit','-q','-m','first');
  const first=git(origin,'rev-parse','HEAD');
  for (const [name,text] of Object.entries(secondFiles)) fs.writeFileSync(path.join(origin,name),text);
  git(origin,'add','.');
  git(origin,'commit','-q','-m','second');
  const second=git(origin,'rev-parse','HEAD');
  // Like actions/checkout: a shallow clone of the newest commit only.
  git(dir,'clone','-q','--depth=1','file://'+origin,work);
  fs.writeFileSync(path.join(dir,'gh'),`#!/usr/bin/env node
const runs=JSON.parse(process.env.GATE_RUNS);
if (process.env.GATE_FAIL) { console.error('HTTP 502'); process.exit(1); }
if (!/actions\\/workflows\\/marketer-acceptance\\.yml\\/runs\\?/.test(process.argv[3]||'')) process.exit(9);
console.log(JSON.stringify({workflow_runs:runs}));
`,{mode:0o700});
  const event=path.join(dir,'event.json');
  fs.writeFileSync(event,JSON.stringify({pull_request:{number:148,head:{sha:second,ref:'feature'}}}));
  return {dir,work,first,second,event};
}

function runGate(f,runs,extra={}) {
  const output=path.join(f.dir,'output');
  const summary=path.join(f.dir,'summary');
  fs.writeFileSync(output,'');
  const r=spawnSync(process.execPath,[path.join(root,'scripts/ci/android-gate.cjs'),'.github/workflows/marketer-acceptance.yml'],{
    cwd:f.work,encoding:'utf8',
    env:{...process.env,PATH:f.dir+path.delimiter+process.env.PATH,GITHUB_EVENT_NAME:'pull_request',GITHUB_EVENT_PATH:f.event,
      GITHUB_REPOSITORY:'louay1992/NatureCare',GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary,GATE_RUNS:JSON.stringify(runs),...extra},
  });
  assert.equal(r.status,0,'the gate never fails the workflow: '+r.stderr);
  return {output:fs.readFileSync(output,'utf8'),summary:fs.existsSync(summary)?fs.readFileSync(summary,'utf8'):''};
}

test('end to end: a docs-only push after a passing run skips the journey and says why', () => {
  const f=fixture({'docs/a.md':'two\n'});
  try {
    const r=runGate(f,[{head_sha:f.first,conclusion:'success',status:'completed',created_at:'2026-12-04T04:00:00Z'}]);
    assert.match(r.output,/^run=false$/m);
    assert.match(r.summary,/only documentation changed since/);
    assert.match(r.summary,/docs\/a\.md/);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('end to end: a code change, no passing run, or an API error runs the journey', () => {
  const f=fixture({'docs/a.md':'two\n','app.ts':'export const x=1\n'});
  try {
    const pass=[{head_sha:f.first,conclusion:'success',status:'completed',created_at:'2026-12-04T04:00:00Z'}];
    assert.match(runGate(f,pass).output,/^run=true$/m);
    assert.match(runGate(f,[]).output,/^run=true$/m);
    assert.match(runGate(f,pass,{GATE_FAIL:'1'}).output,/^run=true$/m);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('both Android device journeys sit behind the gate and keep their own check name', () => {
  for (const [file,job] of [['.github/workflows/marketer-acceptance.yml','acceptance'],['.github/workflows/captain-transfer-acceptance.yml','android']]) {
    const yml=read(file);
    assert.match(yml,/\n  changes:\n/,file+': gate job');
    assert.ok(yml.includes(`node scripts/ci/android-gate.cjs ${file}`),file+': gate runs against its own workflow');
    assert.match(yml,/actions: read/,file+': the gate reads earlier runs');
    // The journey keeps its job name; what it waits on (the gate and the APK job) is checked in the split test below.
    assert.ok(yml.includes(`\n  ${job}:\n    needs: [changes, apk]\n    if: needs.changes.outputs.run == 'true'\n`),file+': journey waits on the gate');
  }
});

// Split checks (owner's decision, 6 December 2026): the APK is built once in its own job behind the gate, and the device
// job waits on it and installs that APK, so «Re-run failed jobs» repeats the device part alone and never the build.
test('each Android device journey installs an APK built once in its own job', () => {
  for (const [file,job] of [['.github/workflows/marketer-acceptance.yml','acceptance'],['.github/workflows/captain-transfer-acceptance.yml','android']]) {
    const yml=read(file);
    assert.ok(yml.includes(`\n  apk:\n    needs: changes\n    if: needs.changes.outputs.run == 'true'\n`),file+': the build waits on the gate');
    assert.ok(yml.includes(`\n  ${job}:\n    needs: [changes, apk]\n    if: needs.changes.outputs.run == 'true'\n`),file+': journey waits on the gate and the build');
    const device=yml.slice(yml.indexOf(`\n  ${job}:\n`));
    assert.match(device,/actions\/download-artifact@/,file+': the device job installs the APK built once');
    assert.doesNotMatch(device,/gradlew /,file+': the device job builds nothing');
  }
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
