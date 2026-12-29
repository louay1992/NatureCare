// The published console in a browser: it starts from the folder of its release, never from a file the browser kept from an
// older one, and when a file does not arrive it asks for the page again once, then says so with a way to try again.
// SHOTS=<dir> also saves screenshots for review. Nothing here reaches a real service.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {releaseConsole}=require('../scripts/console-release.cjs');
const SHOTS=process.env.SHOTS;
const TYPES={'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const FAILED='تعذّر تحميل اللوحة. يلزم التحقق من الإنترنت ثم إعادة المحاولة.';

(async()=>{
 const site=await fs.mkdtemp(path.join(os.tmpdir(),'console-release-site-'));
 let server,browser;
 try{
  await fs.cp(path.resolve(__dirname,'../dist'),site,{recursive:true});
  const release=releaseConsole(site);
  const workers=new Map([...(await fs.readFile(path.join(site,'_headers'),'utf8')).matchAll(/^(\/\S+\.js)\n\s+Service-Worker-Allowed: (\S+)$/gm)].map(m=>[m[1],m[2]]));
  // As the host answers: /console is the page, a release is kept for a year, and what is not there is 404.
  const missing=new Set();let asked=[],there=0,cut=false,down=false;
  const pages=()=>asked.filter(name=>name==='/console').length;
  server=http.createServer(async(req,res)=>{
   const name=decodeURIComponent(new URL(req.url,'http://x').pathname),file={'/console':'/console.html','/console/practice':'/console-training.html'}[name]||name;
   if(down){req.socket.destroy();return;} // A connection that drops while the browser still thinks it has one.
   asked.push(name);
   if(cut&&name==='/console-start.js'){cut=false;down=true;}
   if(there&&pages()===there){missing.clear();there=0;}
   try{
    if([...missing].some(part=>name.endsWith(part)))throw 0;
    const body=await fs.readFile(path.join(site,file));
    res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':name.startsWith('/console-release/')?'public, max-age=31536000, immutable':'public,max-age=0,must-revalidate',...workers.has(name)&&{'service-worker-allowed':workers.get(name)}});res.end(body);
   }catch{res.writeHead(404,{'content-type':'text/plain'});res.end('Not Found');}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+server.address().port;
  // No other host is reached. Not by routing the requests, which would turn off the browser's own cache.
  browser=await chromium.launch({args:['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1']});
  const open=async(viewport={width:390,height:844},options={})=>{
   const context=await browser.newContext({viewport,locale:'ar',...options}),page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   asked=[];return {context,page,errors};
  };

  // The console opens, and every script and style came from its release.
  {
   const {context,page,errors}=await open();
   await page.goto(base+'/console');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   assert.deepEqual(errors,[]);
   assert.deepEqual([...new Set(asked.filter(name=>/\.(js|css)$/.test(name)&&!name.startsWith('/console-release/'+release+'/')))],['/console-start.js']);
   assert.equal(pages(),1);
   // A second visit asks for the page and its first script; the rest is the release the browser has.
   asked=[];await page.goto('about:blank');await page.goto(base+'/console');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   assert.deepEqual(asked.filter(name=>/\.(js|css)$/.test(name)),['/console-start.js']);
   await context.close();
  }

  // The worker of the phone notices comes from the release and still has the whole console as its scope: the host sends the
  // header that `_headers` gives this one file. Without it the browser refuses the registration.
  {
   const {context,page}=await open();
   await page.goto(base+'/console');await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   const register=name=>page.evaluate(([url,scope])=>navigator.serviceWorker.register(url,{scope}).then(r=>new URL(r.scope).pathname,e=>e.name),[`/console-release/${release}/${name}`,'/console']);
   assert.equal(await register('console-push-sw.js'),'/console');
   assert.equal(await register('console-telecom-sw.js'),'SecurityError');
   await context.close();
  }

  // A file that is not there once: the page is asked for again, by itself, and the console opens where it was to open.
  {
   const {context,page}=await open();
   missing.add('/console-data.js');there=2; // There again when the page is asked for the second time.
   await page.goto(base+'/console#orders');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   assert.equal(pages(),2);
   assert.equal(new URL(page.url()).hash,'#orders');
   await page.waitForFunction(()=>sessionStorage.length===0); // The next failure may ask again.
   await context.close();
  }

  // Still not there: once is enough, and the person is told, on a phone and on a computer.
  for(const [name,viewport,options] of [['phone-320',{width:320,height:640},{}],['phone-390',{width:390,height:844},{reducedMotion:'reduce'}],['desktop',{width:1440,height:900},{}]]){
   const {context,page}=await open(viewport,{deviceScaleFactor:2,...options});
   for(const name of ['/console-data.js','/auth-session.js','/vendor/supabase.js'])missing.add(name); // Several at once: one message.
   await page.goto(base+'/console');
   const alert=page.getByRole('alert'),retry=page.getByRole('button',{name:'إعادة المحاولة'});
   await alert.waitFor();
   assert.equal(await alert.textContent(),FAILED);
   assert.equal(pages(),2,name+': asked again once');
   await page.waitForTimeout(400);
   assert.equal(pages(),2,name+': and no more');
   const box=await retry.boundingBox();
   assert.ok(box.height>=44&&box.x>=16&&box.x+box.width<=viewport.width-16,name+' '+JSON.stringify(box));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name);
   assert.equal(await page.locator('.nc-wait').count(),0,'nothing is loading any more');
   if(SHOTS)await page.screenshot({path:path.join(SHOTS,name+'.png')});
   missing.clear();
   await retry.focus();await page.keyboard.press('Enter');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   await context.close();
  }

  // The connection drops once the page is here: leaving it would only bring the browser's own error page. The person stays here, the
  // button says that it is trying, and the console opens when the connection is back.
  {
   const {context,page}=await open();
   cut=true;
   await page.goto(base+'/console');
   const line=page.locator('.boot p'),retry=page.getByRole('button',{name:'إعادة المحاولة'});
   await page.getByRole('alert').waitFor();
   assert.equal(pages(),1);
   const box=await retry.boundingBox(); // The styles did not arrive either.
   assert.ok(box.height>=44&&Math.abs(box.x+box.width/2-195)<2,JSON.stringify(box));
   await retry.focus();await page.keyboard.press('Enter');
   assert.equal(await line.textContent(),'جارٍ إعادة المحاولة…');
   assert.equal(await page.locator('.nc-wait').count(),1);
   if(SHOTS)await page.screenshot({path:path.join(SHOTS,'trying.png')});
   await page.waitForFunction(text=>document.querySelector('.boot p')?.textContent===text,FAILED);
   assert.equal(await retry.evaluate(button=>button===document.activeElement),true,'the keyboard stays on the button');
   assert.equal(page.url(),base+'/console');
   down=false;await page.keyboard.press('Enter');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   await context.close();
  }

  // The console works without its diagnostics, and without a style: neither may take the page away or cover it. A style is
  // asked for once more in its place.
  {
   const {context,page}=await open();
   missing.add('/diagnostics-bootstrap.js');missing.add('/console-customer.css');
   await page.addInitScript(()=>new MutationObserver(()=>{if(document.querySelector('[data-ask-again]'))window.covered=true;}).observe(document,{childList:true,subtree:true}));
   await page.goto(base+'/console');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   await page.waitForTimeout(300);
   assert.equal(pages(),1);
   assert.equal(asked.filter(name=>name.endsWith('/console-customer.css')).length,2);
   assert.equal(await page.evaluate(()=>window.covered),undefined,'not even while it was opening');
   missing.clear();await context.close();
  }

  // A script the console adds while it runs asks for itself again (console-live-view.js): losing one never takes the page away.
  {
   const {context,page}=await open();
   await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{
    const added=document.createElement('script');added.src='/live-lost.js';added.onerror=()=>{window.lost=document.readyState;};document.head.append(added);
   }));
   await page.goto(base+'/console');
   await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
   await page.waitForTimeout(300);
   assert.equal(await page.evaluate(()=>window.lost),'interactive','lost before the page had loaded');
   assert.equal(pages(),1);
   await context.close();
  }

  // The practice page has the same start.
  {
   const {context,page}=await open();
   missing.add('/console-training.js');
   await page.goto(base+'/console/practice');
   const retry=page.getByRole('button',{name:'إعادة المحاولة'});
   await retry.waitFor();
   assert.equal(await page.locator('#message').textContent(),FAILED);
   assert.ok((await retry.boundingBox()).height>=44);
   if(SHOTS)await page.screenshot({path:path.join(SHOTS,'practice.png')});
   missing.clear();await context.close();
  }
  console.log('PASS: the console starts from one release, and says so when it cannot');
 }finally{
  await browser?.close();server?.closeAllConnections();server?.close();
  await fs.rm(site,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
