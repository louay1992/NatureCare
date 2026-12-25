// scripts/ci/runner-tools.sh on the hosted runner's real source list: ubuntu.sources says
// «URIs: mirror+file:/etc/apt/apt-mirrors.txt», and that file lists tab-separated entries with a priority (azure first,
// then archive.ubuntu.com and security.ubuntu.com). The mirror measured is the file's first http(s) entry by priority;
// a switch rewrites the whole URI, mirror+file included, and is claimed only when the copy really holds neither the
// list nor the slow host. A list form the script does not understand is left alone, with no claim. When it switches,
// the step's log shows the runner's two files, so the next real run proves the format.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../scripts/ci/runner-tools.sh');

const mirrors=['http://azure.archive.ubuntu.com/ubuntu/\tpriority:1','https://archive.ubuntu.com/ubuntu/\tpriority:2',
 'https://security.ubuntu.com/ubuntu/\tpriority:3'].join('\n')+'\n';
const hosted=list=>`Types: deb
URIs: mirror+file:${list}
Suites: noble noble-updates noble-backports
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: mirror+file:${list}
Suites: noble-security
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg`;

function runner(t,{azure,archive,sources}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-mirrorlist-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(file,content,mode=0o700)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),content,{mode});};
 const code={fast:0,slow:28,down:7};
 put('curl',`#!/bin/bash\necho "$*" >>curl.log\ncase "$*" in *azure.archive.ubuntu.com*) exit ${code[azure]};; *archive.ubuntu.com*) exit ${code[archive]};; esac\nexit 9\n`);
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
 const list=path.join(dir,'apt/apt-mirrors.txt');
 put('apt/apt-mirrors.txt',mirrors,0o644);
 const text=(sources||hosted)(list);
 put('apt/sources.list.d/ubuntu.sources',text,0o644);
 const run=()=>spawnSync('bash',[local,'android','35'],{cwd:dir,encoding:'utf8',env:{PATH:dir+':'+process.env.PATH,ANDROID_HOME:dir,RUNNER_TEMP:dir}});
 const read=f=>fs.existsSync(path.join(dir,f))?fs.readFileSync(path.join(dir,f),'utf8'):'';
 return {dir,run,read,text};
}
const weakened=/trusted=yes|allow-unauthenticated|AllowInsecureRepositories|--force-yes/i;

test('the hosted form, a fast mirror: the first entry by priority is measured and the list is kept',t=>{
 const r=runner(t,{azure:'fast',archive:'fast'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.match(r.read('curl.log'),/http:\/\/azure\.archive\.ubuntu\.com\/ubuntu\/dists\/noble\/main\/binary-amd64\/Packages\.gz/);
 assert.doesNotMatch(r.read('curl.log'),/mirror\+file/);
 assert.equal(r.read('used.sources'),r.text);
 assert.doesNotMatch(res.stderr,/archive\.ubuntu\.com for this step/);
});

test('the hosted form, a slow mirror: the whole URI, mirror+file included, becomes archive.ubuntu.com, and the log shows both files',t=>{
 const r=runner(t,{azure:'slow',archive:'fast'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 const used=r.read('used.sources');
 assert.doesNotMatch(used,/mirror\+file|azure/);
 assert.equal((used.match(/^URIs: http:\/\/archive\.ubuntu\.com\/ubuntu\/$/gm)||[]).length,2);
 assert.equal(used.replace(/^URIs: .*$/gm,''),r.text.replace(/^URIs: .*$/gm,''),'only the URIs change');
 assert.doesNotMatch(used+r.read('apt.log'),weakened);
 assert.match(res.stderr,/archive\.ubuntu\.com for this step/);
 assert.match(res.stderr,/priority:1/,'the mirror list is in the log');
 assert.match(res.stderr,/URIs: mirror\+file:/,'the source list is in the log');
});

test('the hosted form, both slow: kept, with a warning',t=>{
 const r=runner(t,{azure:'slow',archive:'slow'});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.equal(r.read('used.sources'),r.text);
 assert.match(res.stderr,/::warning::/);
});

test('a list form the script does not understand is left alone, with no claim and no probe',t=>{
 const r=runner(t,{azure:'slow',archive:'fast',sources:()=>`Types: deb
URIs: cdrom:[Ubuntu 24.04 LTS]/
Suites: noble
Components: main
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg`});
 const res=r.run();
 assert.equal(res.status,0,res.stderr);
 assert.equal(r.read('used.sources'),r.text);
 assert.equal(r.read('curl.log'),'');
 assert.doesNotMatch(res.stderr,/archive\.ubuntu\.com/);
});
