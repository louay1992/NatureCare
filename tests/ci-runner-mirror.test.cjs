// scripts/ci/runner-tools.sh, the runner's Ubuntu mirror (24 December 2026: a runner got about 20 kB/s from
// azure.archive.ubuntu.com and the browser job was cancelled during apt's font download, while its siblings had
// 10 MB/s). Before apt runs, a short bounded download measures the mirror. When it is slow or unreachable, apt uses a
// temporary copy of the source list that points to archive.ubuntu.com, for that process only. /etc/apt is never
// edited, Signed-By stays, nothing weakens package verification, and apt itself is never timed out. If the fallback is
// slow too, the first mirror is kept with a warning.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../scripts/ci/runner-tools.sh');

const sources=`Types: deb
URIs: http://azure.archive.ubuntu.com/ubuntu/
Suites: noble noble-updates noble-backports
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: http://azure.archive.ubuntu.com/ubuntu/
Suites: noble-security
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg`;

// A runner whose curl answers by host: 'fast' succeeds, 'slow' times out at the speed limit (28), 'down' cannot
// connect (7). «packages» is how the runner's mirror serves a package, when that differs from its index. apt (through sudo) logs its arguments and copies the source list it was given.
function runner(t,{azure,archive,packages=azure}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-mirror-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(file,content,mode=0o700)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),content,{mode});};
 const code={fast:0,slow:28,down:7,missing:22};
 put('curl',`#!/bin/bash\necho "$*" >>curl.log\ncase "$*" in *azure.archive.ubuntu.com*/pool/*) exit ${code[packages]};; *azure.archive.ubuntu.com*) exit ${code[azure]};; *archive.ubuntu.com*) exit ${code[archive]};; esac\nexit 9\n`);
 put('sleep','#!/bin/bash\nexit 0\n');
 put('python3','#!/bin/bash\n[[ "$*" == *libpulse.so.0* && -f pulse ]]\n');
 put('sudo',`#!/bin/bash
echo "$*" >>apt.log
for a in "$@"; do case "$a" in Dir::Etc::sourcelist=*) cp "\${a#Dir::Etc::sourcelist=}" used.sources;; esac; done
[[ "$*" == *install*libpulse0* ]] && touch pulse
exit 0
`);
 put('emulator/emulator','#!/bin/bash\ntest "$1" = -version\n');
 put('platform-tools/adb','#!/bin/bash\ntest "$1" = version\n');
 put('system-images/android-35/google_apis/x86_64/system.img','image',0o600);
 const local=path.join(dir,'runner-tools.sh');
 fs.writeFileSync(local,fs.readFileSync(script,'utf8').replaceAll('/etc/apt/',dir+'/apt/'));
 put('apt/sources.list.d/ubuntu.sources',sources,0o644);
 const run=()=>spawnSync('bash',[local,'android','35'],{cwd:dir,encoding:'utf8',env:{PATH:dir+':'+process.env.PATH,ANDROID_HOME:dir,RUNNER_TEMP:dir}});
 const read=f=>fs.existsSync(path.join(dir,f))?fs.readFileSync(path.join(dir,f),'utf8'):'';
 return {dir,run,read};
}

const weakened=/trusted=yes|allow-unauthenticated|AllowInsecureRepositories|AllowDowngradeToInsecureRepositories|--force-yes/i;

test('a fast mirror keeps the runner\'s own source list',t=>{
 const r=runner(t,{azure:'fast',archive:'fast'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.match(r.read('apt.log'),new RegExp('sourcelist='+r.dir.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/apt/sources.list.d/ubuntu.sources'));
 assert.equal(r.read('used.sources'),sources);
 assert.match(r.read('curl.log'),/azure\.archive\.ubuntu\.com/);
 assert.match(r.read('curl.log'),/--max-time/,'the probe is bounded');
});

for(const state of ['slow','down'])
 test(`a ${state} mirror: apt uses a temporary copy that points to archive.ubuntu.com, verification untouched`,t=>{
  const r=runner(t,{azure:state,archive:'fast'});
  const res=r.run();
  assert.equal(res.status,0,res.stderr);
  const used=r.read('used.sources');
  assert.doesNotMatch(used,/azure\.archive/);
  assert.equal((used.match(/^URIs: http:\/\/archive\.ubuntu\.com\/ubuntu\/$/gm)||[]).length,2);
  assert.equal((used.match(/^Signed-By: \/usr\/share\/keyrings\/ubuntu-archive-keyring\.gpg$/gm)||[]).length,2,'Signed-By stays');
  assert.equal(used.replace(/^URIs: .*$/gm,''),sources.replace(/^URIs: .*$/gm,''),'only the URIs change');
  assert.equal(fs.readFileSync(path.join(r.dir,'apt/sources.list.d/ubuntu.sources'),'utf8'),sources,'the runner\'s list is never edited');
  assert.doesNotMatch(used+r.read('apt.log'),weakened);
  assert.doesNotMatch(r.read('apt.log'),/timeout/,'apt itself is never timed out');
  assert.match(res.stderr,/archive\.ubuntu\.com/);
 });

test('both mirrors slow: the first one is kept, with a warning',t=>{
 const r=runner(t,{azure:'slow',archive:'slow'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.equal(r.read('used.sources'),sources);
 assert.match(res.stderr,/::warning::.*slow/i);
 assert.doesNotMatch(r.read('apt.log'),weakened);
});

test('a mirror that is fast for its index and slow for packages is slow',t=>{
 // 29 December 2026: the index came at 9 MB/s and the packages at 67 kB/s, and three jobs were cut off at their time limit.
 const r=runner(t,{azure:'fast',packages:'slow',archive:'fast'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.doesNotMatch(r.read('used.sources'),/azure\.archive/);
 assert.ok(r.read('curl.log').trim().split('\n').every(x=>/--max-time/.test(x)),'every probe is bounded');
});

test('a sample package that is not there says nothing about the speed: the index decides',t=>{
 const r=runner(t,{azure:'fast',packages:'missing',archive:'fast'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.equal(r.read('used.sources'),sources);
});
