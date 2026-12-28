// «صدرت نسخة جديدة»: a console left open while a newer release is published (console-version.js). The site is published twice
// as the host does it (scripts/console-release.cjs), and the test chooses which of the two is live. Nothing here reaches a
// real service. SHOTS=<dir> also saves screenshots for review.
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const {releaseConsole}=require('../scripts/console-release.cjs');
const SHOTS=process.env.SHOTS;
const TYPES={'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const FILE='/console-release.json',MINUTES='05:01';

// ---- the site ----
let root,server,site;const releases=[];
const host={live:0,asked:[],reply:null,missing:new Set(),
 /** As it was at the first release, for the next test. */
 reset(){Object.assign(host,{live:0,asked:[],reply:null,missing:new Set()});},checks:()=>host.asked.filter(name=>name===FILE).length};
before(async()=>{
 root=await fs.mkdtemp(path.join(os.tmpdir(),'console-version-'));
 for(let n=0;n<3;n++){
  const dir=path.join(root,String(n));await fs.cp(path.resolve(__dirname,'../dist'),dir,{recursive:true});
  if(n)await fs.appendFile(path.join(dir,'console-format.js'),`\n// release ${n}\n`);
  releases.push(releaseConsole(dir));
 }
 server=http.createServer(async(req,res)=>{
  const name=decodeURIComponent(new URL(req.url,'http://x').pathname);host.asked.push(name);
  if(name===FILE&&host.reply){const {status=200,type='application/json',body='',wait}=host.reply;await wait;res.writeHead(status,{'content-type':type});res.end(body);return;}
  const own=/^\/console-release\/([0-9a-f]{16})\//.exec(name),from=own?releases.indexOf(own[1]):host.live;
  const file={'/console':'/console.html','/console/practice':'/console-training.html'}[name]||name;
  try{
   if([...host.missing].some(part=>name.endsWith(part)))throw 0;
   const body=await fs.readFile(path.join(root,String(from),file));res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(body);
  }catch{res.writeHead(404,{'content-type':'text/plain'});res.end('Not Found');}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));site='http://127.0.0.1:'+server.address().port;
});
after(async()=>{server?.close();await fs.rm(root,{recursive:true,force:true});});

// ---- what a test does ----
const said=page=>page.locator('.nc-version'),chip=page=>page.locator('.topbar .nc-version'),line=page=>page.locator('#main>.nc-version');
const later=page=>page.locator('.nc-version .nc-version-later'),go=page=>page.locator('.nc-version [data-version="go"]:visible');
const start=(t,hash,options={})=>{host.reset();t.after(()=>host.reset());return open(t,hash,{site,clock:true,...options});};
const ready=page=>page.waitForFunction(()=>document.querySelector('#page>*')&&document.querySelector('#sync-label')?.textContent.startsWith('آخر تحديث'));
/** The tab is left and come back to, `after` minutes later. */
async function back(page,after=MINUTES){
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 if(after)await page.clock.fastForward(after);
 await page.evaluate(()=>{delete document.hidden;delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
}
const to=(page,route)=>page.evaluate(r=>{location.hash='#'+r;},route).then(()=>page.waitForFunction(r=>document.querySelector('#main')?.dataset.route===r,route));
/** An open console, and then a newer release: what she sees when she comes back to it. */
async function outdated(t,hash,options={}){
 const page=await start(t,hash,options);await ready(page);host.live=1;await back(page);
 if((options.size||DESK).width<760){await page.waitForFunction(()=>document.querySelector('[data-version-said]')||true);await back(page,0);await line(page).waitFor();}
 else await said(page).waitFor();
 return page;
}
const releaseOf=page=>page.evaluate(()=>/console-release\/([0-9a-f]{16})/.exec(document.querySelector('script[src*="console-app.js"]').src)[1]);
/** «تحديث اللوحة» is pressed and the new release is on screen. */
async function update(page,live=1){
 await go(page).click();
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[live]);
 await ready(page);
}
const message=page=>page.locator('.nc-message',{hasText:'اللوحة محدّثة'});
const shot=(page,name)=>SHOTS&&page.screenshot({path:path.join(SHOTS,name+'.png')});
const kept=page=>page.evaluate(()=>JSON.stringify({...sessionStorage}));

// ---- when it is said ----
test('nothing is said while the console is the live release, and the site is asked once in five minutes',async t=>{
 const page=await start(t,'orders');await ready(page);
 await back(page,0);await to(page,'teams');assert.equal(host.checks(),0,'the page itself has just come');
 await back(page);await assert.doesNotReject(page.waitForFunction(()=>true));
 for(let n=0;n<50&&!host.checks();n++)await new Promise(r=>setTimeout(r,20));
 assert.equal(host.checks(),1);
 await back(page,'01:00');await to(page,'orders');await back(page,'01:00');
 assert.equal(host.checks(),1);
 await page.clock.fastForward(MINUTES);await to(page,'teams');
 for(let n=0;n<50&&host.checks()<2;n++)await new Promise(r=>setTimeout(r,20));
 assert.equal(host.checks(),2,'a change of section asks too');
 assert.equal(await said(page).count(),0);
});
test('an answer that is no release, or none at all, is not told',async t=>{
 const page=await start(t,'orders');await ready(page);
 const odd=[{type:'text/html',body:'<!doctype html><title>NatureCare</title>'},{status:404,type:'text/plain',body:'Not Found'},{status:500,body:'{}'},{body:'{"release":"newest"}'},{body:'{"release":'},{body:'null'},
  {status:404,body:JSON.stringify({release:releases[1]})},{type:'text/html',body:JSON.stringify({release:releases[1]})}];
 for(const [n,reply] of odd.entries()){
  host.reply=reply;await back(page);
  for(let i=0;i<50&&host.checks()<=n;i++)await new Promise(r=>setTimeout(r,20));
  assert.equal(host.checks(),n+1);
 }
 await page.waitForTimeout(100);assert.equal(await said(page).count(),0);assert.equal(await page.locator('.nc-message').count(),0);
 // A site published before this file existed says nothing; the next one does.
 host.reply=null;host.live=1;await back(page);await said(page).waitFor();
});
test('nothing is asked without a connection or out of sight, and it is once she is back',async t=>{
 const page=await start(t,'orders');await ready(page);host.live=1;
 await page.context().setOffline(true);await page.clock.fastForward(MINUTES);await back(page,0);await to(page,'teams');
 assert.equal(await said(page).count(),0);
 await page.context().setOffline(false);await back(page,0);await said(page).waitFor();
 assert.equal(host.checks(),1);
});
test('several releases one after the other are one line, and the update goes to the last',async t=>{
 const page=await outdated(t,'orders');host.live=2;await back(page);await to(page,'teams');
 assert.equal(await said(page).count(),1);
 await update(page,2);assert.equal(await releaseOf(page),releases[2]);
 await back(page);await page.waitForTimeout(200);assert.equal(await said(page).count(),0);
});
test('local serving and the practice console say nothing',async t=>{
 // As `npm run build` leaves the files, and as every preview on a machine serves them.
 host.reset();const page=await open(t,'orders',{clock:true});await ready(page);
 let asked=0;page.on('request',r=>{if(r.url().endsWith(FILE))asked++;});
 await back(page);await to(page,'teams');await page.waitForTimeout(100);assert.equal(asked,0);assert.equal(await said(page).count(),0);
 const practice=await start(t,'orders');await practice.goto(site+'/console/practice');await practice.locator('body *').first().waitFor();
 await practice.waitForTimeout(200);assert.equal(host.checks(),0);
});

// ---- how it looks ----
test('on a computer it stands in the bar beside the title, and moves nothing',async t=>{
 const page=await start(t,'orders');await ready(page);await page.locator('.live-state').waitFor();
 const places=()=>page.evaluate(()=>['.breadcrumbs','.live-state','.command-trigger','.topbar-actions','#page','.topbar'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,...[r.x,r.y,r.width,r.height].map(Math.round)].join(' ');}));
 const was=await places();host.live=1;await back(page);await chip(page).waitFor();
 assert.deepEqual(await places(),was);
 assert.match(await chip(page).innerText(),/^نسخة جديدة\s*تحديث اللوحة$/);
 await page.locator('[role=status]',{hasText:'صدرت نسخة جديدة'}).waitFor({state:'attached'}); // A screen reader is told, once.
 assert.equal(await page.locator('[role=status]',{hasText:'صدرت نسخة جديدة'}).count(),1);
 const box=await go(page).boundingBox();assert.ok(box.height>=44&&box.width>=44,JSON.stringify(box));
 await shot(page,'desktop-chip');
});
test('the bar of a narrow list shows the flower alone, and its press says what it means',async t=>{
 const page=await outdated(t,'orders',{size:{width:1280,height:800}});
 await page.locator('[data-row-order] [data-action="order"]').nth(3).click();await page.locator('#sheet.docked #sheet-title').waitFor();
 const mark=chip(page).getByRole('button',{name:'صدرت نسخة جديدة'});await mark.waitFor();
 assert.equal(await go(page).count(),0);const box=await mark.boundingBox();assert.ok(box.height>=44&&box.width>=44);
 await shot(page,'desktop-mark');
 await mark.click();const told=page.locator('.nc-message',{hasText:'صدرت نسخة جديدة'});await told.waitFor();
 await told.getByRole('button',{name:'تحديث اللوحة'}).click();
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);
 await page.locator('#sheet.docked #sheet-title').waitFor();
});
test('on a phone it is a line at the top of the section that never pushes what she reads',async t=>{
 const page=await start(t,'orders',{size:PHONE});await ready(page);await page.locator('.order-card').first().waitFor();
 const top=()=>page.locator('#page').evaluate(n=>Math.round(n.getBoundingClientRect().top));
 const was=await top();host.live=1;await back(page);
 for(let n=0;n<50&&!host.checks();n++)await new Promise(r=>setTimeout(r,20));
 await page.waitForTimeout(150);assert.equal(await top(),was);assert.equal(await said(page).count(),0,'at the top of the list it waits');
 // The next section carries it from its first drawing.
 await to(page,'teams');await line(page).waitFor();
 assert.match(await line(page).innerText(),/^صدرت نسخة جديدة\s*تحديث اللوحة$/);
 const box=await go(page).boundingBox();assert.ok(box.height>=44);
 const [a,b]=await Promise.all([line(page).boundingBox(),page.locator('#page').boundingBox()]);
 assert.ok(a.y+a.height<=b.y&&Math.abs(a.width-b.width)<1,JSON.stringify([a,b]));
 await to(page,'orders');await line(page).waitFor();await shot(page,'phone-line');
});
test('down the list the line joins above, and the rows on screen stay where they are',async t=>{
 const page=await start(t,'orders',{size:PHONE});await ready(page);await page.locator('.order-card').nth(9).waitFor();
 await page.evaluate(()=>scrollTo(0,1500));
 const place=()=>page.evaluate(()=>{const card=[...document.querySelectorAll('.order-card')].find(c=>c.getBoundingClientRect().top>100);return card.dataset.value+' '+Math.round(card.getBoundingClientRect().top);});
 const was=await place();host.live=1;await back(page);await line(page).waitFor({state:'attached'});
 assert.equal(await place(),was);
});
test('from 320 to 2048 px, and with the text at 200%, it fits its place',async t=>{
 const page=await outdated(t,'orders');
 for(const [width,height,zoom] of [[2048,1100,1],[1440,900,1],[1280,800,1],[1100,800,1],[1024,768,1],[860,700,1],[768,1024,1],[720,450,1],[390,844,1],[320,640,1],[1440,900,2],[640,450,2],[390,844,2]]){
  await page.setViewportSize({width,height});await page.evaluate(z=>{document.documentElement.style.fontSize=z===1?'':z*16+'px';},zoom);
  await to(page,'teams');await to(page,'orders');await said(page).waitFor();
  const at=`${width} ×${zoom}`,found=await page.evaluate(()=>{
   const n=document.querySelector('.nc-version'),r=n.getBoundingClientRect(),bar=document.querySelector('.topbar');
   const seen=[...n.querySelectorAll('button,span')].filter(x=>x.getClientRects().length&&!x.closest('[aria-hidden=true]'));
   const others=n.closest('.topbar')?[...bar.querySelectorAll('.breadcrumbs>*,.live-state,.topbar-actions>*')].filter(x=>x.getClientRects().length):[];
   const over=others.filter(x=>{const o=x.getBoundingClientRect();return o.left<r.right-1&&r.left<o.right-1&&o.top<r.bottom-1&&r.top<o.bottom-1;}).map(x=>x.className);
   return {wide:document.documentElement.scrollWidth-innerWidth,out:seen.filter(x=>{const o=x.getBoundingClientRect();return o.left<r.left-1||o.right>r.right+1||x.scrollWidth>x.clientWidth+1&&x.matches('button');}).map(x=>x.className),
    inside:r.left>=-1&&r.right<=innerWidth+1,over,small:[...n.querySelectorAll('button')].filter(x=>x.getClientRects().length).some(x=>x.getBoundingClientRect().height<44||x.getBoundingClientRect().width<44),
    reach:[...n.querySelectorAll('button')].filter(x=>x.getClientRects().length).length};
  });
  assert.deepEqual(found,{wide:Math.min(found.wide,0),out:[],inside:true,over:[],small:false,reach:1},at);
 }
});
test('while «N جديد» waits in the bar only the flower stays',async t=>{
 const page=await outdated(t,'orders');await page.evaluate(()=>scrollTo(0,400));
 await page.evaluate(()=>{const n=document.createElement('button');n.className='live-new';n.id='waits';n.textContent='3 جديدة';(document.querySelector('.live-slot')||document.querySelector('.topbar')).append(n);});
 await chip(page).getByRole('button',{name:'صدرت نسخة جديدة'}).waitFor();assert.equal(await go(page).count(),0);
 await page.evaluate(()=>{document.getElementById('waits').hidden=true;});await go(page).waitFor();
});

// ---- it never loses work ----
for(const [name,size] of [['computer',DESK],['phone',PHONE]])test(`it is read in every style, reached by the keyboard, and stands still: ${name}`,async t=>{
 const page=await outdated(t,'orders',{size});
 assert.deepEqual(await page.evaluate(()=>document.querySelector('.nc-version').getAnimations({subtree:true}).length),0);
 await page.evaluate(()=>{const all=[...document.querySelectorAll('a[href],button,input,select,summary')].filter(n=>n.getClientRects().length&&!n.disabled);all[all.findIndex(n=>n.dataset.version==='go')-1].focus();});
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.dataset.version),'go');
 assert.ok(await page.evaluate(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2||s.boxShadow!=='none';}),'its focus is seen');
 assert.deepEqual(await weakText(page,'.nc-version'),[]);
 await page.evaluate(()=>{document.querySelector('.nc-version').toggleAttribute('data-later',true);});assert.deepEqual(await weakText(page,'.nc-version'),[]);
});
test('during an open form it says the update comes after saving, without a button',async t=>{
 const page=await outdated(t,'orders');await go(page).waitFor();
 await page.locator('[data-row-order] [data-action="order"]').nth(3).click();await page.locator('#sheet.docked #sheet-title').waitFor();
 await page.locator('#sheet [data-action="edit"],#sheet [data-value^="note:"]').first().click();
 await page.locator('#sheet textarea').first().fill('يتصل قبل الوصول');
 await later(page).waitFor();assert.equal(await go(page).count(),0);await shot(page,'desktop-waiting');
 await page.setViewportSize({width:1280,height:800});const flower=chip(page).getByRole('button',{name:'التحديث بعد الحفظ'});await flower.waitFor();assert.equal(await go(page).count(),0);
 await flower.click();await page.locator('.nc-message',{hasText:'بعد الحفظ'}).waitFor();assert.equal(await page.locator('.nc-message [class*=action]').count(),0);
 assert.equal(await page.evaluate(()=>document.querySelector('#sheet textarea').value),'يتصل قبل الوصول');
});
test('ticked orders and «تراجع» are waited for too',async t=>{
 const page=await outdated(t,'orders');await go(page).waitFor();
 await page.locator('[data-row-order] .nc-tick').first().click();
 await later(page).waitFor();assert.equal(await go(page).count(),0);
 await page.keyboard.press('Escape');await go(page).waitFor();
 await page.evaluate(()=>{const toast=document.getElementById('toast'),m=document.createElement('div');m.className='nc-message';m.innerHTML='<p>أُجّل الطلب.</p><button type="button" class="nc-message-action">تراجع</button>';toast.append(m);});
 await later(page).waitFor();
 await page.evaluate(()=>document.querySelector('#toast .nc-message:last-child').remove());await go(page).waitFor();
});
test('what began after the press stops the update',async t=>{
 const page=await outdated(t,'orders');await go(page).waitFor();
 let give;host.reply={body:JSON.stringify({release:releases[1]}),wait:new Promise(r=>{give=r;})};
 await go(page).click();await page.locator('.nc-version [aria-busy=true]').waitFor();
 await page.locator('[data-row-order] .nc-tick').first().click();give();
 await later(page).waitFor();await page.waitForTimeout(200);
 assert.equal(await releaseOf(page),releases[0]);
});
test('a press without an answer keeps the console and says so',async t=>{
 const page=await outdated(t,'orders');host.reply={status:503};
 await go(page).click();await page.locator('.nc-message',{hasText:'تعذّر'}).waitFor();
 assert.equal(await releaseOf(page),releases[0]);assert.equal(await page.locator('#page [data-row-order]').count()>0,true);
 // «إعادة المحاولة» in the message goes on from there.
 host.reply=null;await page.locator('.nc-message-action',{hasText:'إعادة المحاولة'}).click();
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);
});

// ---- after the update ----
const scroll=page=>page.evaluate(()=>[Math.round(scrollY),Math.round(document.querySelector('#page .wt-scroll')?.scrollTop||0)]);
const near=(a,b,at)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=2),`${at}: ${a} → ${b}`);
/** What stands on the page, for comparing before with after. */
const rows=page=>page.evaluate(()=>[...document.querySelectorAll('#page :is([data-row-order],[data-team-row],[data-transfer-row],[data-ops-followup],[data-row-product],.order-card)')].slice(0,3).map(n=>n.textContent.replace(/\s+/g,' ').trim().slice(0,40)));
test('the same order, filter, page and place, on a computer',async t=>{
 const page=await start(t,'orders',{setup:()=>{window.orderCount=260;}});await ready(page);
 await page.locator('#page [data-action="orders-page"],#page [data-pager] button').last().waitFor();
 await page.locator('[data-pager] button',{hasText:'2'}).first().click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_order_directory'&&c[1].p_offset===50));
 await page.locator('[data-row-order]').nth(30).waitFor();
 await page.locator('[data-row-order] [data-action="order"]').nth(28).click();await page.locator('#sheet.docked #sheet-title').waitFor();
 await page.waitForTimeout(500);
 const title=await page.locator('#sheet-title').innerText(),list=await rows(page);
 host.live=1;await back(page);await chip(page).waitFor();
 // The bar is at the top of the page, so she goes up to it; the list keeps its own place under it.
 await go(page).scrollIntoViewIfNeeded();const was=await scroll(page);assert.ok(was[1]>500,String(was));await go(page).click();
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);await message(page).waitFor();
 await page.waitForFunction(t=>document.querySelector('#sheet.docked #sheet-title')?.innerText===t,title);
 await page.waitForFunction(()=>document.querySelectorAll('[data-row-order]').length>30);
 await page.waitForFunction(was=>Math.abs(scrollY-was[0])<=2&&Math.abs((document.querySelector('#page .wt-scroll')?.scrollTop||0)-was[1])<=2,was).catch(async()=>near(was,await scroll(page),'place'));
 assert.deepEqual(await rows(page),list);assert.equal(await page.evaluate(()=>calls.filter(c=>c[0]==='admin_order_directory').at(-1)[1].p_offset),50);
 assert.equal(await message(page).count(),1);await shot(page,'desktop-updated');
 // The way out of the record is the same as before the update.
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await page.evaluate(()=>location.hash),'#orders');
});
test('the same list, filter and place on a phone, and the message once',async t=>{
 const page=await start(t,'orders',{size:PHONE,setup:()=>{window.orderCount=260;const add=()=>{for(const o of window.server.orders)if(o.order_no%2)o.status='in_delivery';};let s;Object.defineProperty(window,'supabase',{get:()=>s,set(v){s=v;add();}});}});
 await ready(page);
 await page.locator('.popover[data-popover] summary',{hasText:'كل الحالات'}).first().click();await page.locator('[data-action="order-status"][data-value="in_delivery"]:visible').click();
 await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_order_directory'&&c[1].p_filters.statuses?.includes('in_delivery')));
 await page.keyboard.press('Escape');await page.locator('.order-card').nth(9).waitFor();
 await page.evaluate(()=>scrollTo(0,1700));await page.waitForTimeout(100);
 host.live=1;await back(page);await line(page).waitFor({state:'attached'});
 const list=await rows(page),was=await scroll(page);
 await page.evaluate(()=>document.querySelector('.nc-version [data-version="go"]').click());
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);await ready(page);await message(page).waitFor();
 // The line is gone, so the same rows are the height of the line higher in the page.
 await page.waitForFunction(y=>scrollY>y-90,was[0]);assert.deepEqual(await rows(page),list);
 assert.match(await page.locator('#page').innerText(),/قيد التوصيل/);
 await shot(page,'phone-updated');
 assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>/version/.test(k)).length),0,'read once');
 await page.reload();await ready(page);await page.waitForTimeout(200);assert.equal(await message(page).count(),0);
});
for(const [name,size] of [['computer',DESK],['phone',PHONE]])test(`each list comes back at its page, tab and place: ${name}`,async t=>{
 const page=await start(t,'home',{size});await ready(page);
 const has=text=>page.locator('#page [aria-selected=true]:visible,#page [aria-pressed=true]:visible',{hasText:text}).first();
 const steps=[
  ['teams',async()=>{await page.locator('#page button:visible',{hasText:'التالي'}).first().click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_team_directory'&&c[1].p_offset===50));},()=>page.evaluate(()=>calls.filter(c=>c[0]==='admin_team_directory').at(-1)[1].p_offset),50],
  ['staff',async()=>{await page.locator('[data-action="users-role"][data-value="marketer"]').click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_user_directory'&&c[1].p_role==='marketer'));
   await page.locator('#page button:visible',{hasText:'التالي'}).first().click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_user_directory'&&c[1].p_offset===50));},()=>page.evaluate(()=>{const a=calls.filter(c=>c[0]==='admin_user_directory').at(-1)[1];return a.p_role+a.p_offset;}),'marketer50'],
  ['decisions',async()=>{await page.locator('#page [role=tab]',{hasText:'تم الرد'}).first().click();},()=>has('تم الرد').count(),1],
  ['captain-requests',async()=>{await page.locator('[data-action="creq-tab"][data-value="approved"]').click();},()=>page.locator('[data-action="creq-tab"][aria-selected=true]').getAttribute('data-value'),'approved'],
 ];
 for(const [n,[route,act,read,want]] of steps.entries()){
  host.live=n%2;await page.evaluate(()=>0);await page.goto(site+'/console#home');await page.reload();await ready(page);
  await to(page,route);await act();await page.waitForTimeout(150);
  host.live=1-n%2;await page.clock.fastForward(MINUTES);await back(page,0);
  if(size===PHONE){for(let i=0;i<50&&!(await said(page).count());i++){await back(page,0);await page.waitForTimeout(40);}}
  await go(page).waitFor();await update(page,1-n%2);
  await assert.doesNotReject(async()=>{for(let i=0;i<60;i++){if(await read().catch(()=>null)===want)return;await page.waitForTimeout(50);}throw Error(`${route}: ${await read()} for ${want}`);});
  assert.equal(await page.evaluate(()=>document.querySelector('#main').dataset.route),route);
 }
});
// Sections that keep their place to themselves: the page of the profitability, the report of the custody and its page, and the account of a statement.
const OWN=()=>{
 const one='11111111-1111-4111-8111-111111111111',two='22222222-2222-4222-8222-222222222222',person={id:one,person_type:'user',name:'مسوّقة دمشق',phone:'0911000012',role:'marketer',team:'الياسمين'};
 const row={at:'2026-12-09T22:42:19Z',book:'wallet',entry_key:'l1',kind:'withdrawal',amount:-6000,before:11000,balance_after:5000,currency:'ل.س',actor:'موظفة',reason:'طلب',detail:null,ref_id:'w'};
 const run={status:'completed',trigger:'scheduled',attempt:1,requested_at:row.at,scheduled_for:row.at,as_of:row.at,completed_at:row.at,version:1,summary:{captains:2,accounts:2,matched:2,difference:0,review:0,issues:0}};
 const product={id:'p1',name:'زيت',qty:60,free_qty:0,returned_qty:0,orders:2,revenue:200,cost:80,unrecovered_cost:0,leadership:0,delivery_support:0,investment:0,investment_paid:0,line_discount:0,order_discount:0,missing:0,disputes:0,expenses:0,profit:80,margin:40};
 const mine={
  admin_profitability_options:()=>({products:[],categories:[],provinces:[],areas:[],captains:[],warehouses:[],teams:[],currency:'ل.س',can_write:false}),
  admin_profitability_report:({p})=>({schema:1,as_of:'2026-12-10T22:00:00Z',currency:'ل.س',filters:p,offset:p.offset,limit:p.limit,total:200,has_more:p.offset<150,rows:Array.from({length:30},(_,i)=>({...product,id:'p'+(p.offset+i),name:'منتج '+(p.offset+i)})),
   totals:{...product,products:200},unallocated:0,costs:[],costs_total:0,orders:[],offers:[],investments:[],coverage:{unrecovered_units:0,missing_dates:0,unknown_reward_cost:0,policy:'x',status:'provisional',warnings:[]}}),
  admin_custody_audit_status:()=>({configured:true,delayed:false,time:'04:00',timezone:'Asia/Damascus',last_tick_at:row.at,daily:null,next_at:'2026-12-12T01:00:00Z'}),
  admin_custody_audit_runs:()=>({rows:[one,two].map((id,i)=>({...run,id,report_no:32-i})),has_more:false}),
  admin_custody_audit_report:a=>({run:{...run,id:a.p_report},total:90,has_more:a.p_offset<60,rows:Array.from({length:30},(_,i)=>({captain_id:'c'+(a.p_offset+i),name:'كابتن '+(a.p_offset+i),active:true,currency:'ل.س',state:'matched',source_total:'5',ledger_total:'5',operational_total:'5',ledger_gap:'0',operational_gap:'0',issue_count:0,entry_count:1,sources:[]}))}),
  admin_financial_people:()=>({rows:[person],has_more:false}),
  admin_financial_statement:()=>({person,summaries:[{book:'wallet',currency:'ل.س',opening:0,closing:5000,total_in:11000,total_out:6000}],kinds:['withdrawal'],next:null,has_more:false,rows:[row]})};
 let made;Object.defineProperty(window,'supabase',{get:()=>made,set(v){const create=v.createClient;v.createClient=(...a)=>{const c=create(...a),rpc=c.rpc;
  c.rpc=(name,args)=>mine[name]?(window.calls.push([name,args]),Promise.resolve({data:mine[name](args),error:null})):rpc.call(c,name,args);return c;};made=v;}});
};
const asked=(page,name)=>page.evaluate(n=>calls.filter(c=>c[0]===n).at(-1)?.[1],name);
for(const [name,size] of [['computer',DESK],['phone',PHONE]])test(`a section that keeps its place to itself hands it over: ${name}`,async t=>{
 const page=await start(t,'home',{size,setup:OWN});await ready(page);await to(page,'profitability');
 const products=page.locator('[data-action="pf-tab"][data-value="products"]');await products.click();
 await page.locator('[data-action="pf-next"]').click();await page.getByText('منتج 5',{exact:false}).first().waitFor();const turned=(await asked(page,'admin_profitability_report')).p.offset;assert.ok(turned>0);
 const out=async live=>{host.live=live;await page.clock.fastForward(MINUTES);for(let i=0;i<50&&!await said(page).count();i++){await back(page,0);await page.waitForTimeout(40);}
  await update(page,live);};
 await out(1);
 await page.waitForFunction(n=>calls.filter(c=>c[0]==='admin_profitability_report').at(-1)?.[1].p.offset===n,turned);assert.equal(await products.getAttribute('aria-pressed'),'true');
 await to(page,'custody-reconciliation');
 await page.locator('[data-action="ca-run"]').nth(1).click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_custody_audit_report'&&c[1].p_report.startsWith('2222')));
 await page.locator('[data-action="ca-next"]').click();await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_custody_audit_report'&&c[1].p_offset===30));
 await out(2);
 await page.waitForFunction(()=>{const a=calls.filter(c=>c[0]==='admin_custody_audit_report').at(-1)?.[1];return a?.p_offset===30&&a.p_report.startsWith('2222');});
 await to(page,'financial-statements');
 await page.locator('[data-finance-search] [type=search]').fill('دمشق');await page.locator('[data-finance-search]').getByRole('button',{name:'بحث',exact:true}).click();
 await page.locator('[data-action="fs-select"]').first().click();await page.locator('[name="flow"]').first().waitFor({state:'attached'});
 await page.evaluate(()=>{const f=document.querySelector('[name="flow"]').form;f.elements.flow.value='out';f.requestSubmit();});
 await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_financial_statement'&&c[1].p_flow==='out'));
 await out(0);
 await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_financial_statement'&&c[1].p_flow==='out'));
 await page.locator('#page').getByText('مسوّقة دمشق').first().waitFor();
 assert.equal((await asked(page,'admin_financial_statement')).p_id,'11111111-1111-4111-8111-111111111111');assert.equal(await kept(page),'{}');
});
test('what is kept is codes and numbers only, for this account, and it goes at sign-out',async t=>{
 const page=await outdated(t,'orders');
 await page.locator('#page input[type=search]:visible').first().fill('زبون 120');await page.waitForFunction(()=>calls.some(c=>c[0]==='admin_order_directory'&&c[1].p_filters.search));
 // The page is stopped just before it leaves, to read what it wrote.
 const wrote=await page.evaluate(()=>new Promise(ok=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===sessionStorage&&/version/.test(k)){sessionStorage.clear();ok(k+'='+v);set.call(sessionStorage,k,v);}else set.call(this,k,v);};document.querySelector('.nc-version [data-version="go"]').click();}));
 assert.doesNotMatch(wrote,/زبون|120|0933|qa@/);assert.match(wrote,/"route":"orders"/);
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);await ready(page);
 // Another account's, or an old one, is dropped unread; so is one that somebody wrote by hand.
 for(const change of [p=>({...p,user:'00000000-0000-4000-8000-000000000001'}),p=>({...p,at:p.at-864e5}),()=>null,p=>({...p,state:{'orders.offset':'<b>'}})]){
  await page.evaluate(([k,v])=>sessionStorage.setItem(k,v),[wrote.split('=')[0],JSON.stringify(change(JSON.parse(wrote.slice(wrote.indexOf('=')+1))))]);
  await page.reload();await ready(page);assert.equal(await kept(page),'{}');assert.ok(await page.locator('[data-row-order]').count()>0);
 }
 await page.evaluate(([k,v])=>sessionStorage.setItem(k,v),[wrote.split('=')[0],'{}']);
 await page.evaluate(()=>{window.signedOut=true;});
 await page.locator('.topbar [data-action="profile"]').click();await page.getByRole('button',{name:'تسجيل الخروج'}).first().click();await page.locator('#confirm [data-action="confirm-yes"]').click();
 await page.waitForFunction(()=>sessionStorage.length===0);
});

// ---- a section whose file is gone ----
for(const [name,size] of [['computer',DESK],['phone',PHONE]])test(`a section whose file went with the old release offers the update and opens after it: ${name}`,async t=>{
 const page=await start(t,'home',{size});await ready(page);
 host.live=1;host.missing.add(`/${releases[0]}/console-downloads.js`);
 await to(page,'downloads');
 await page.getByRole('heading',{name:'يلزم تحديث اللوحة لفتح هذا القسم'}).waitFor();await shot(page,'section-gone-'+name);
 await page.locator('#page').getByRole('button',{name:'تحديث اللوحة'}).click();
 await page.waitForFunction(r=>document.querySelector('script[src*="console-app.js"]')?.src.includes(r),releases[1]);
 await page.waitForFunction(()=>document.querySelector('#main')?.dataset.route==='downloads');assert.equal(await page.getByText('يلزم تحديث اللوحة').count(),0);
});
test('a file that failed for another reason keeps its own words',async t=>{
 const page=await start(t,'home');await ready(page);host.missing.add('/console-downloads.js');await to(page,'downloads');
 await page.getByText('تعذّر فتح المحرّر').waitFor();assert.equal(await page.getByText('يلزم تحديث اللوحة').count(),0);
});
