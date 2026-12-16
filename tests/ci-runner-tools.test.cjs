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
  return {put, run:(...args)=>spawnSync('bash',[script,...args],{cwd:dir, encoding:'utf8',
    env:{PATH:dir+':'+process.env.PATH, ANDROID_HOME:dir, RUNNER_TEMP:dir}})};
}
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
test('browser and device checks use the shared installer',()=>{
  const dir=path.resolve(__dirname,'../.github/workflows');
  const workflows=fs.readdirSync(dir).filter(n=>n.endsWith('.yml')).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n');
  assert.doesNotMatch(workflows,/playwright install --with-deps|sdkmanager" --install .*emulator/);
  assert.ok((workflows.match(/runner-tools\.sh" android/g)||[]).length>=7);
  assert.ok((workflows.match(/runner-tools\.sh" browser/g)||[]).length>=22);
});
