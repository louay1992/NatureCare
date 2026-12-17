const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = path.resolve(__dirname, '../scripts/ci/native-sdk.sh');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-sdk-native-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const read=file=>fs.readFileSync(path.join(dir,file),'utf8');
  function put(file, content) {
    fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
    fs.writeFileSync(path.join(dir,file), '#!/bin/bash\n'+content+'\n',{mode:0o700});
  }
  put('licenses/android-sdk-license','accepted');
  put('sleep','exit 0');
  return {put,read,run:()=>spawnSync('bash',[script],{cwd:dir, encoding:'utf8',
    env:{PATH:dir+':'+process.env.PATH, ANDROID_HOME:dir, RUNNER_TEMP:dir}})};
}
const manager='cmdline-tools/latest/bin/sdkmanager';
const install=`
  set -eu
  sdk=\${1#--sdk_root=}
  test -s "$sdk/licenses/android-sdk-license"
  test "$ANDROID_USER_HOME" = "$sdk/home"
  echo "$sdk" >> attempts
  ndk="$sdk/ndk/27.1.12297006"
  cmake="$sdk/cmake/3.22.1"
  mkdir -p "$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin" "$cmake/bin"
  echo 'Pkg.Revision = 27.1.12297006' >"$ndk/source.properties"
  cp sleep "$ndk/ndk-build"
  cp sleep "$cmake/bin/ninja"
  printf '#!/bin/sh\\necho cmake version 3.22.1\\n' >"$cmake/bin/cmake"
  chmod +x "$cmake/bin/cmake"
`;
test('retries an incomplete NDK after a nominally successful download in a new staging area and reuses both tools',t=>{
  const {put,read,run}=fixture(t);
  put(manager,install+`
    test "$2" = --install && test "$3" = 'ndk;27.1.12297006' && test "$4" = 'cmake;3.22.1' || exit 7
    if [[ -f first ]]; then cp sleep "$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/clang"; fi
    touch first`);
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/1\/3/);
  const attempts=read('attempts').trim().split('\n');
  assert.equal(new Set(attempts).size,2);
  put(manager,'exit 1');
  assert.equal(run().status,0);
});
test('the official Android CMake build is valid, a different release or arbitrary suffix is not',t=>{
  const {put,run}=fixture(t);
  put('ndk/27.1.12297006/source.properties','Pkg.Revision = 27.1.12297006');
  put('ndk/27.1.12297006/ndk-build','exit 0');
  put('ndk/27.1.12297006/toolchains/llvm/prebuilt/linux-x86_64/bin/clang','exit 0');
  put('cmake/3.22.1/bin/ninja','exit 0');
  put(manager,'exit 9');
  for (const [v,expected] of [['3.22.1-g37088a8',0],['3.22.1',0],['3.22.10',1],['3.22.1-damaged',1]]) {
    put('cmake/3.22.1/bin/cmake','echo cmake version '+v);
    const r=run();
    assert.equal(r.status,expected,v+': '+r.stderr);
  }
});
test('a permanently damaged NDK cannot reach Gradle or replace an existing tool',t=>{
  const {put,read,run}=fixture(t);
  put('ndk/27.1.12297006/source.properties','original');
  put(manager,install);
  const result=run();
  assert.equal(result.status,1,result.stderr);
  assert.equal(read('attempts').trim().split('\n').length,3);
  assert.match(read('ndk/27.1.12297006/source.properties'),/original/);
});
test('all eight native build jobs preflight their SDK and old commerce runs can only be cancelled within their own PR',()=>{
  const directory=path.resolve(__dirname,'../.github/workflows');
  const files=fs.readdirSync(directory).filter(n=>n.endsWith('.yml')).map(n=>fs.readFileSync(path.join(directory,n),'utf8')).join('\n');
  assert.equal((files.match(/native-sdk\.sh"$/gm)||[]).length,8);
  assert.doesNotMatch(files,/packages: .*ndk;27\.1/);
  const commerce=fs.readFileSync(path.join(directory,'commerce-validation.yml'),'utf8');
  assert.match(commerce,/group: commerce-.*pull_request.*github.ref \|\| github.run_id/);
  assert.match(commerce,/cancel-in-progress: .*github.event_name == 'pull_request'/);
});
