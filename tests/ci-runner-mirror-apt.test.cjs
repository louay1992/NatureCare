// scripts/ci/runner-tools.sh, the source list it hands to apt after a switch, read by the real apt parser
// (24 December 2026: on #576 «incentives-browser» switched and apt refused the copy three times, «E: Type 'Types:' is not
// known on line 43», because apt reads deb822 only from a file named *.sources). The exact path each caller passes
// (browser through APT_CONFIG, android and postgres/recovery through -o Dir::Etc::sourcelist) must parse, in the hosted
// deb822 form (tests/fixtures/ci: the runner's own 43-line text and mirror list) and in the one-line form. Offline, no
// root: `apt-get indextargets --no-release-info`. On Linux the real apt must be there; it is never skipped on CI.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const script=path.resolve(__dirname,'../scripts/ci/runner-tools.sh');
const fixture=f=>fs.readFileSync(path.join(__dirname,'fixtures/ci',f),'utf8');

const apt=spawnSync('apt-get',['--version'],{encoding:'utf8'});
const linux=process.platform==='linux';
if(linux)test('the real apt parser is here (Linux and CI)',()=>{assert.equal(apt.status,0,'apt-get is required on Linux for these tests');});

function runner(t,{oneLine=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-mirror-apt-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(file,content,mode=0o700)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),content,{mode});};
 const list=path.join(dir,'apt/apt-mirrors.txt');
 put('apt/apt-mirrors.txt',fixture('hosted-apt-mirrors.txt'),0o644);
 const hosted=fixture('hosted-ubuntu.sources').replaceAll('mirror+file:/etc/apt/apt-mirrors.txt','mirror+file:'+list);
 if(oneLine) put('apt/sources.list',`# one-line form\ndeb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] mirror+file:${list} noble main universe\ndeb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] mirror+file:${list} noble-security main\n`,0o644);
 else put('apt/sources.list.d/ubuntu.sources',hosted,0o644);
 // azure crawls, archive.ubuntu.com answers; the PGDG key is served for the postgres path.
 put('curl',`#!/bin/bash
echo "$*" >>curl.log
case "$*" in *azure.archive.ubuntu.com*) exit 28;; *archive.ubuntu.com*) exit 0;;
  *postgresql.org*) for((i=1;i<=$#;i++)); do [[ "\${!i}" == -o ]] && { j=$((i+1)); echo key >"\${!j}"; }; done; exit 0;; esac
exit 9
`);
 put('gpg','#!/bin/bash\necho "fpr:::::::::B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8:"\n');
 put('sleep','#!/bin/bash\nexit 0\n');
 put('python3','#!/bin/bash\n[[ "$*" == *libpulse.so.0* && -f pulse ]]\n');
 // sudo records the exact source list path each caller hands over: -o Dir::Etc::sourcelist=… or APT_CONFIG's file.
 put('sudo',`#!/bin/bash
for a in "$@"; do case "$a" in Dir::Etc::sourcelist=*) echo "\${a#Dir::Etc::sourcelist=}" >>handed.txt;;
  APT_CONFIG=*) sed -n 's/^Dir::Etc::sourcelist "\\(.*\\)";$/\\1/p' "\${a#APT_CONFIG=}" >>handed.txt;; esac; done
[[ "$*" == *install*libpulse0* ]] && touch pulse
exit 0
`);
 put('emulator/emulator','#!/bin/bash\ntest "$1" = -version\n');
 put('platform-tools/adb','#!/bin/bash\ntest "$1" = version\n');
 put('system-images/android-35/google_apis/x86_64/system.img','image',0o600);
 // Playwright: its dependencies look missing, so the browser path installs them through sudo with APT_CONFIG.
 put('node_modules/.bin/playwright','#!/bin/bash\n[[ "$1" == install-deps && "$2" == --dry-run ]] && exit 1\nexit 0\n');
 const local=path.join(dir,'runner-tools.sh');
 fs.writeFileSync(local,fs.readFileSync(script,'utf8').replaceAll('/etc/apt/',dir+'/apt/'));
 const run=(...args)=>spawnSync('bash',[local,...args],{cwd:dir,encoding:'utf8',env:{PATH:dir+':'+process.env.PATH,ANDROID_HOME:dir,RUNNER_TEMP:dir}});
 const handed=()=>fs.existsSync(path.join(dir,'handed.txt'))?[...new Set(fs.readFileSync(path.join(dir,'handed.txt'),'utf8').trim().split('\n'))]:[];
 return {dir,run,handed};
}

// The real apt parser on the exact path: its index targets, offline, no root.
function parse(file,dir){
 fs.mkdirSync(path.join(dir,'lists/partial'),{recursive:true});
 return spawnSync('apt-get',['-o','Dir::Etc::sourcelist='+file,'-o','Dir::Etc::sourceparts=-','-o','Dir::State::Lists='+path.join(dir,'lists'),
  'indextargets','--no-release-info','--format','$(URI)'],{encoding:'utf8'});
}

for(const [form,options] of [['deb822 (the hosted runner\'s own text)',{}],['one-line',{oneLine:true}]])
 for(const caller of [['browser','chromium'],['android','35'],['postgres']])
  test(`${form}, ${caller[0]}: apt reads the exact list the script hands over, pointing to archive.ubuntu.com`,{skip:!linux||apt.status!==0?'needs the real apt (Linux)':false},t=>{
   const r=runner(t,options);
   const res=r.run(...caller);
   assert.equal(res.status,0,res.stderr);
   assert.match(res.stderr,/archive\.ubuntu\.com for this step/,'the switch happened');
   const files=r.handed();
   assert.ok(files.length>=1,'a source list was handed to apt');
   for(const file of files){
    assert.match(path.basename(file),options.oneLine?/\.list$/:/\.sources$/,'apt reads this form only from this extension: '+file);
    const parsed=parse(file,r.dir);
    assert.equal(parsed.status,0,parsed.stderr);
    assert.match(parsed.stdout,/^http:\/\/archive\.ubuntu\.com\/ubuntu\/dists\/noble\//m);
    assert.match(parsed.stdout,/dists\/noble-security\//);
    assert.doesNotMatch(parsed.stdout+fs.readFileSync(file,'utf8'),/mirror\+file|azure/);
   }
  });
