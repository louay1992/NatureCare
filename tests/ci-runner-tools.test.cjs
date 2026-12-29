const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = path.resolve(__dirname, '../scripts/ci/runner-tools.sh');
function runner(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-runner-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  function put(file, content) {
    fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
    fs.writeFileSync(path.join(dir,file), '#!/bin/bash\n'+content+'\n',{mode:0o700});
  }
  put('sleep','exit 0');
  put('sudo','exit 99');
  put('python3','[[ "$*" == *libpulse.so.0* ]]');
  const localScript=path.join(dir,'runner-tools.sh');
  fs.writeFileSync(localScript,fs.readFileSync(script,'utf8').replaceAll('/etc/apt/',dir+'/apt/'));
  put('apt/sources.list.d/ubuntu.sources','URIs: https://archive.ubuntu.com/ubuntu');
  return {put,dir, run:(...args)=>spawnSync('bash',[localScript,...args],{cwd:dir, encoding:'utf8',
    env:{PATH:dir+':'+process.env.PATH, ANDROID_HOME:dir, RUNNER_TEMP:dir}})};
}
test('repair the host library before probing QEMU, without replacing a working SDK',t=>{
  const {put,run,dir}=runner(t);
  put('python3','[[ "$*" == *libpulse.so.0* && -f pulse ]]');
  put('sudo',`
    echo "$*" >>apt.log
    [[ "$1" == apt-get && "$*" == *ubuntu.sources* && "$*" == *sourceparts=-* ]] || exit 8
    if [[ "$*" == *install*libpulse0* ]]; then touch pulse; else [[ "$*" == *update* ]]; fi`);
  put('emulator/emulator','[[ -f pulse ]] || { touch early; exit 127; }; test "$1" = -version');
  put('platform-tools/adb','test "$1" = version');
  put('system-images/android-35/google_apis/x86_64/system.img','image');
  put('cmdline-tools/latest/bin/sdkmanager','exit 8');
  for (let i=0;i<2;i++) {
    const r=run('android','35');
    assert.equal(r.status,0,r.stderr);
  }
  assert.equal(fs.existsSync(path.join(dir,'early')),false);
  const calls=fs.readFileSync(path.join(dir,'apt.log'),'utf8').trim().split('\n');
  assert.equal(calls.length,2);
  assert.match(calls[0],/update/);
  assert.match(calls[1],/install .*libpulse0/);
});
test('an unloadable libpulse after installation stops before any SDK download',t=>{
  const {put,run,dir}=runner(t);
  put('python3','exit 1');
  put('sudo','exit 0');
  put('cmdline-tools/latest/bin/sdkmanager','touch downloaded; exit 8');
  assert.equal(run('android','29').status,2);
  const r=run('android','30');
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/libpulse\.so\.0/);
  assert.equal(fs.existsSync(path.join(dir,'downloaded')),false);
});
test('reuse a working emulator and adb; retry a failed image download in a fresh cache', t=>{
  const {put,run}=runner(t);
  put('emulator/emulator','test "$1" = -version');
  put('platform-tools/adb','test "$1" = version');
  put('cmdline-tools/latest/bin/sdkmanager',`
    echo "$@"
    [[ "$*" == "--install system-images;android-35;google_apis;x86_64" ]] || exit 4
    if ! test -f last; then echo "$ANDROID_USER_HOME" >last; exit 1; fi
    [[ "$ANDROID_USER_HOME" != "$(cat last)" ]] || exit 7
    mkdir -p system-images/android-35/google_apis/x86_64
    echo image >system-images/android-35/google_apis/x86_64/system.img`);
  const result=run('android','35');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/attempt 1\/3/);
  put('cmdline-tools/latest/bin/sdkmanager','exit 8');
  assert.equal(run('android','35').status,0);
});
test('a permanently broken SDK still fails and does not run indefinitely',t=>{
  const {put,run}=runner(t);
  put('cmdline-tools/latest/bin/sdkmanager','echo "bad archive" >&2; exit 9');
  const result=run('android','30');
  assert.equal(result.status,9);
  assert.equal(result.stderr.match(/bad archive/g).length,3);
});
test('installed dependencies need no apt update; offline browser downloads fail closed',t=>{
  const {put,run}=runner(t);
  put('node_modules/.bin/playwright','echo "$*"; [[ "$1" = install-deps ]] || exit 5');
  const result=run('browser','chromium');
  assert.equal(result.status,5);
  assert.equal(result.stdout.match(/install chromium/g).length,3);
  assert.equal(run('browser','unsafe-engine').status,2);
});
const financialReplayCommand='run: bash scripts/ci/postgres-17.sh ${{ matrix.database }} node --test ${{ matrix.script }}';
test('financial replays each run in an independent database',()=>{
  const workflow=file=>fs.readFileSync(path.resolve(__dirname,'../.github/workflows/'+file+'.yml'),'utf8');
  const files=['commerce-validation','notifications','captain-peer-validation'].map(workflow).join('\n');
  assert.doesNotMatch(files,/image: postgres:|postgres:.*@localhost/);
  const wrapped=files.split('\n').filter(l=>l.includes('run: bash scripts/ci/postgres-17.sh '));
  // This one matrix command launches three separate PostgreSQL clusters.
  const matrix=workflow('commerce-validation').split('\n  financial-replay:\n')[1]?.split(/\n  [a-z-]+:\n/)[0];
  assert.ok(matrix);
  assert.ok(matrix.includes(financialReplayCommand));
  assert.equal(wrapped.filter(l=>l.endsWith(financialReplayCommand)).length,1);
  assert.deepEqual([...matrix.matchAll(/- database: (\w+)\n +script: (tests\/[^\s]+)/g)].map(m=>m.slice(1)),[
    ['financial_recovery','tests/financial-recovery-concurrency.cjs'],
    ['plus_sales','tests/plus-sales-draw.test.cjs'],
    ['tsa_race','tests/tsa-accounting.test.cjs'],
  ]);
});
test('browser and device checks use the shared installer',()=>{
  const dir=path.resolve(__dirname,'../.github/workflows');
  const workflows=fs.readdirSync(dir).filter(n=>n.endsWith('.yml')).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n');
  assert.doesNotMatch(workflows,/playwright install --with-deps|sdkmanager" --install .*emulator/);
  assert.ok((workflows.match(/runner-tools\.sh" android/g)||[]).length>=7);
  assert.ok((workflows.match(/runner-tools\.sh" browser/g)||[]).length>=22);
});
test('the 21 native PostgreSQL suites each use a fresh server and every former container test is still called',()=>{
  const workflow=file=>fs.readFileSync(path.resolve(__dirname,'../.github/workflows/'+file+'.yml'),'utf8');
  const files=['commerce-validation','notifications','captain-peer-validation'].map(workflow).join('\n');
  assert.doesNotMatch(files,/image: postgres:|postgres:.*@localhost/);
  const wrapped=files.split('\n').filter(l=>l.includes('run: bash scripts/ci/postgres-17.sh ') && !l.endsWith(financialReplayCommand));
  // The lab ledger races run in their own cluster alongside the business suites.
  assert.equal(wrapped.length,21);
  for(const name of ['commerce','goals','telecom-ledger','availability','reward-vouchers','supervisor',
      'supervisor-sale','supervisor-company-goal-vouchers','supervisor-price-plan','captain-peer','chat','customer-chat','admin-identity','nature-ai','order-reconfirm','safeupdate-three','seller-pricing','followup-result','order-batches']){
    assert.equal(wrapped.filter(l=>l.endsWith('node tests/'+name+'-concurrency.cjs')).length,1,name);
  }
  assert.ok(wrapped.some(l=>l.endsWith('npm run test:database')));
  assert.ok(wrapped.some(l=>l.includes('node tests/prepare-owner-restore.cjs && /usr/bin/python3 tests/owner_backup_test.py')));
});
test('refuse invalid database names and a wrong server version before starting the test command',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-test-pg-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const shell=path.resolve(__dirname,'../scripts/ci/postgres-17.sh');
  fs.writeFileSync(path.join(dir,'postgres'),'#!/bin/sh\necho "postgres (PostgreSQL) 16.9"\n',{mode:0o700});
  const run=name=>spawnSync('bash',[shell,name,'touch','called'],{cwd:dir,env:{...process.env,NC_PG17_BIN:dir}});
  assert.equal(run('not_a_name!').status,2);
  assert.notEqual(run('disposable').status,0);
  assert.equal(fs.existsSync(path.join(dir,'called')),false);
});
