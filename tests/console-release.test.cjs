// The console's files are published in one folder per release (scripts/console-release.cjs), so a browser can never run a new
// file beside an old one it had kept: on 24 December 2026 one did (console-app.js of the day with yesterday's console-data.js)
// and the console stayed on its waiting screen.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {releaseConsole,keepReleases}=require('../scripts/console-release.cjs');

const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'console-release-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const write=(dir,files)=>{for(const [name,text] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),text);}};

test('the console page asks for its script in the folder of its release',t=>{
  const site=temp(t);
  write(site,{'console.html':'<html><head><script type="module" src="/console-app.js"></script></head></html>','console-app.js':'1'});
  const release=releaseConsole(site);
  assert.match(release,/^[0-9a-f]{16}$/);
  assert.equal(fs.readFileSync(path.join(site,'console.html'),'utf8'),
    `<html><head><script type="module" src="/console-release/${release}/console-app.js"></script></head></html>`);
  assert.equal(fs.readFileSync(path.join(site,'console-release',release,'console-app.js'),'utf8'),'1');
});

test('a module the script imports is in the same folder',t=>{
  const site=temp(t);
  write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':"import {a} from './console-data.js';",'console-data.js':'export const a=1;'});
  const folder=path.join(site,'console-release',releaseConsole(site));
  assert.deepEqual(fs.readdirSync(folder).sort(),['console-app.js','console-data.js']);
});

test('a part loaded later, and what a worker loads, are in the folder too',t=>{
  const site=temp(t);
  write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','vendor/heavy.js':'1',
    'console-app.js':"const late=()=>import('./console-late.js');",
    'console-late.js':"new Worker(new URL('./console-worker.js',import.meta.url));",'console-worker.js':"importScripts('./vendor/heavy.js');"});
  const folder=path.join(site,'console-release',releaseConsole(site));
  assert.deepEqual(fs.readdirSync(folder,{recursive:true}).sort(),['console-app.js','console-late.js','console-worker.js','vendor','vendor/heavy.js']);
});

test('the three console pages take their scripts and styles from the folder, and only those',t=>{
  const site=temp(t),read=name=>fs.readFileSync(path.join(site,name),'utf8');
  // The first script must be there whatever happened to a release; icons and fonts change on their own.
  const kept='<script src="/console-start.js"></script><link rel="icon" href="/icons/a.png"><link rel="preload" href="/console-assets/f.woff2" as="font">';
  write(site,{'console.html':kept+'<link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="console-b.css"><script type="module" src="/console-app.js"></script>',
    'console-training.html':'<link rel="stylesheet" href="/console.css">','console-financial-print.html':'<script type="module" src="/console-print.js"></script>',
    'console-start.js':'0','console-app.js':'1','console-print.js':'2','console.css':'a{}','console-b.css':'b{}'});
  const release=releaseConsole(site),folder='/console-release/'+release;
  assert.equal(read('console.html'),kept+`<link rel="stylesheet" href="${folder}/console.css"><link rel="stylesheet" href="${folder}/console-b.css"><script type="module" src="${folder}/console-app.js"></script>`);
  assert.equal(read('console-training.html'),`<link rel="stylesheet" href="${folder}/console.css">`);
  assert.equal(read('console-financial-print.html'),`<script type="module" src="${folder}/console-print.js"></script>`);
  assert.deepEqual(fs.readdirSync(path.join(site,folder)).sort(),['console-app.js','console-b.css','console-print.js','console.css']);
  // A page a browser still holds from before the releases goes on finding its files.
  assert.equal(read('console-app.js'),'1');
});

test('a file that would be missing, or that the release cannot follow, stops the build and is named',t=>{
  const failing=(source,message)=>{const site=temp(t);
    write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':source,'console-data.js':'1'});
    assert.throws(()=>releaseConsole(site),message);};
  failing("import './console-gone.js'",/console-app\.js.*console-gone\.js/);
  failing("import '/console-data.js'",/console-app\.js.*\/console-data\.js/);
  failing('import(somewhere)',/console-app\.js.*import\(somewhere\)/);
});

test('a script or style named from the root of the site, or by the page’s own address, stops the build too',t=>{
  for(const source of ["script.src='/vendor/lib.js'",'`<link rel="stylesheet" href="/console.css">`',"new Worker('/console-w.js')","new Worker('./console-w.js')",
    "new Worker(new URL('/console-w.js',import.meta.url))","new Worker(new URL('console-w.js',import.meta.url))","import('console-w.js')","new URL('./console-w.js',location.href)"]){
    const site=temp(t);
    write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':source,'console-w.js':'1','console.css':'a{}','vendor/lib.js':'2'});
    assert.throws(()=>releaseConsole(site),/^Error: console-app\.js: /,source);
  }
});

test('a folder whose files are chosen by name while the console runs comes whole',t=>{
  const site=temp(t),dir='packages/kit/scenes/';
  write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':`const DIR='./${dir}';const scene=id=>import(DIR+id+'.js');`,
    [dir+'spring.js']:"import './shared.js'",[dir+'shared.js']:'1',[dir+'readme.txt']:'2'});
  const folder=path.join(site,'console-release',releaseConsole(site));
  assert.deepEqual(fs.readdirSync(path.join(folder,dir)).sort(),['shared.js','spring.js']);
});

test('a browser keeps for a year only the releases that are there',t=>{
  const site=temp(t);write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':'1'});
  const release=releaseConsole(site);
  // The host applies a caching rule to the address asked for, even when the answer is 404. A rule for every release would
  // keep «not found» for a year in a browser that asked for a folder a moment too early or too late.
  assert.equal(fs.readFileSync(path.join(site,'_headers'),'utf8'),`/console-release/${release}/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
});

const publish=(t,store,n,...limit)=>{const site=temp(t);
  // Not in the order of their names, which is the order of the digest.
  write(site,{'console.html':'<script type="module" src="/console-app.js"></script>','console-app.js':"import './console-later.js';import './console-data.js'",'console-later.js':'1','console-data.js':'export const n='+n});
  const release=releaseConsole(site);keepReleases(site,store,release,...limit);
  return {site,release,kept:fs.readdirSync(path.join(site,'console-release')).sort()};};

test('the releases before this one stay for the consoles still open on them',t=>{
  const store=temp(t),[a,b,c]=[1,2,3].map(n=>publish(t,store,n,3)),d=publish(t,store,4,3);
  assert.deepEqual(d.kept,[b,c,d].map(x=>x.release).sort(),'the newest three');
  assert.equal(fs.readFileSync(path.join(d.site,'console-release',b.release,'console-data.js'),'utf8'),'export const n=2');
  const headers=fs.readFileSync(path.join(d.site,'_headers'),'utf8');
  for(const x of [b,c,d])assert.ok(headers.includes('/console-release/'+x.release+'/*\n'));
  assert.ok(!headers.includes(a.release));
  // Published again, a release is the newest: the next one drops the one before it.
  assert.equal(publish(t,store,2,3).release,b.release);
  assert.deepEqual(publish(t,store,5,3).kept.filter(x=>[b,c,d].some(y=>y.release===x)),[b,d].map(x=>x.release).sort());
});

test('publishing the site again without a change to the console pushes no release out',t=>{
  const store=temp(t),releases=[1,2,3].map(n=>publish(t,store,n,3).release).sort();
  for(let i=0;i<4;i++)assert.deepEqual(publish(t,store,3,3).kept,releases);
});

test('twenty releases are kept: some days of work on the console',t=>{
  const store=temp(t);let last;
  for(let n=0;n<22;n++)last=publish(t,store,n);
  assert.equal(last.kept.length,20);
});

test('a kept release that lost or changed a file, or a list nobody wrote, is dropped and never published',t=>{
  const store=temp(t),a=publish(t,store,1),b=publish(t,store,2),index=path.join(store,'releases.json');
  fs.rmSync(path.join(store,a.release,'console-data.js'));
  fs.appendFileSync(path.join(store,b.release,'console-app.js'),'//');
  fs.writeFileSync(index,JSON.stringify([b.release,a.release,'0123456789abcdef','../../etc',7]));
  const c=publish(t,store,3);
  assert.deepEqual(c.kept,[c.release]);
  assert.deepEqual(JSON.parse(fs.readFileSync(index,'utf8')),[c.release]);
  assert.deepEqual(fs.readdirSync(store).sort(),[c.release,'releases.json'].sort());
});

test('a list that cannot be read starts again from this release',t=>{
  const store=temp(t),index=path.join(store,'releases.json');publish(t,store,1);
  for(const text of ['{broken','null','{"0":"x"}']){
    fs.writeFileSync(index,text);
    const next=publish(t,store,text);
    assert.deepEqual(next.kept,[next.release]);
    assert.deepEqual(JSON.parse(fs.readFileSync(index,'utf8')),[next.release]);
  }
});

const root=path.resolve(__dirname,'..');
const {pathToFileURL}=require('node:url');

test('the host publishes the console in its release, and keeps the releases from one build to the next',async t=>{
  const {onPostBuild}=await import(pathToFileURL(path.join(root,'plugins/netlify-plugin-console-release/index.js')));
  const work=temp(t),kept=temp(t),here=process.cwd(),context=process.env.CONTEXT;
  t.after(()=>{process.chdir(here);if(context===undefined)delete process.env.CONTEXT;else process.env.CONTEXT=context;});
  process.chdir(work);
  // As the host does it: a build starts from nothing but what was saved.
  const cache={restore:async name=>{const from=path.join(kept,name);if(!fs.existsSync(from))return false;fs.cpSync(from,name,{recursive:true});return true;},
    save:async name=>{fs.rmSync(path.join(kept,name),{recursive:true,force:true});fs.cpSync(name,path.join(kept,name),{recursive:true});return true;}};
  const build=async(where,n)=>{
    for(const name of fs.readdirSync(work))fs.rmSync(path.join(work,name),{recursive:true,force:true});
    process.env.CONTEXT=where;
    write(work,{'dist/console.html':'<script type="module" src="/console-app.js"></script>','dist/console-app.js':'export const n='+n});
    await onPostBuild({constants:{PUBLISH_DIR:'dist'},utils:{cache}});
    return fs.existsSync('dist/console-release')?fs.readdirSync('dist/console-release').length:0;};
  assert.equal(await build('production',1),1);
  assert.equal(await build('production',2),2);
  // A preview's console talks to the preview server: its releases never reach the production site, nor the reverse.
  assert.equal(await build('deploy-preview',3),1);
  assert.equal(await build('production',4),3);
});

test('the host’s cache failing never stops a publication: the console goes out with this release alone',async t=>{
  const {onPostBuild}=await import(pathToFileURL(path.join(root,'plugins/netlify-plugin-console-release/index.js')));
  const work=temp(t),here=process.cwd(),warn=t.mock.method(console,'warn',()=>{});
  t.after(()=>process.chdir(here));process.chdir(work);
  write(work,{'dist/console.html':'<script type="module" src="/console-app.js"></script>','dist/console-app.js':'1'});
  await onPostBuild({constants:{PUBLISH_DIR:'dist'},utils:{cache:{restore:async()=>{fs.mkdirSync('dist/console-release/0123456789abcdef');throw Error('cache down');}}}});
  const [release,...others]=fs.readdirSync('dist/console-release');
  assert.deepEqual(others,[]);
  assert.equal(fs.readFileSync('dist/_headers','utf8').split('\n')[0],`/console-release/${release}/*`);
  assert.match(warn.mock.calls[0].arguments.join(' '),/cache down/);
});

test('releases that were put back but could not be saved are not published, nor is a rule left for them',async t=>{
  const {onPostBuild}=await import(pathToFileURL(path.join(root,'plugins/netlify-plugin-console-release/index.js')));
  const work=temp(t),here=process.cwd();t.mock.method(console,'warn',()=>{});
  t.after(()=>process.chdir(here));process.chdir(work);
  const store=path.join('.console-releases',process.env.CONTEXT||'local');
  const cache={restore:async()=>{fs.mkdirSync(store,{recursive:true});publish(t,path.join(work,store),1);},save:async()=>{throw Error('disk full');}};
  write(work,{'dist/console.html':'<script type="module" src="/console-app.js"></script>','dist/console-app.js':'2'});
  await onPostBuild({constants:{PUBLISH_DIR:'dist'},utils:{cache}});
  const [release,...others]=fs.readdirSync('dist/console-release');
  assert.deepEqual(others,[]);
  assert.equal(fs.readFileSync('dist/_headers','utf8'),`/console-release/${release}/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
});

const {execFileSync}=require('node:child_process');

test('the site as it is built and published: the console starts with its guard, and all it loads is in its release',t=>{
  execFileSync(process.execPath,['scripts/build-web.cjs'],{cwd:root,stdio:'pipe'});
  const site=path.join(temp(t),'dist');fs.cpSync(path.join(root,'dist'),site,{recursive:true});
  const release=releaseConsole(site),folder=path.join(site,'console-release',release);
  for(const name of ['console.html','console-training.html','console-financial-print.html']){
    const addresses=[...fs.readFileSync(path.join(site,name),'utf8').matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m=>m[1]);
    if(name!=='console-financial-print.html')assert.equal(addresses.shift(),'/console-start.js',name+' starts with its guard');
    for(const address of addresses){
      assert.ok(address.startsWith(`/console-release/${release}/`),name+' '+address);
      assert.ok(fs.existsSync(path.join(site,address)),address);
    }
  }
  assert.ok(fs.existsSync(path.join(site,'console-start.js')));
  assert.ok(fs.readFileSync(path.join(site,'_headers'),'utf8').includes(
    `/console-release/${release}/console-telecom-sw.js\n  Service-Worker-Allowed: /telecom-alerts/\n`));
  assert.ok(fs.existsSync(path.join(folder,'console-telecom-sw.js')));
  // Loaded later, by a worker, or by a name chosen while the console runs.
  for(const name of ['console-backups.js','console-excel-worker.js','console-thumbnail-worker.js','vendor/exceljs.min.js','diagnostics-core.js','live-core.js','captain-live.js','packages/naturecare-ui/src/ambience/index.js'])
    assert.ok(fs.existsSync(path.join(folder,name)),name);
  // Nothing of the other apps, but the live channel that the console shares with the captain's.
  for(const name of fs.readdirSync(folder))assert.doesNotMatch(name,/^(captain(?!-live\.js$)|owner-(app|dashboard|operations)|order|sw\.js|account-setup|console-start)/);
  assert.match(fs.readFileSync(path.join(root,'netlify.toml'),'utf8'),/\[\[plugins\]\]\npackage = "\.\/plugins\/netlify-plugin-console-release"/);
});
