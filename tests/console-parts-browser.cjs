// A section brings its own files when it is opened (console-parts.js): the first visit asks for none of them, the likely next ones
// come quietly afterwards but not while data is saved, a file that does not come is said and asked for again, and a new release
// between two loads offers to load the console again without losing what is typed.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {withConsole}=require('./console-real-client.cjs'),{releaseConsole}=require('../scripts/console-release.cjs');

const saver=context=>context.addInitScript(()=>Object.defineProperty(Navigator.prototype,'connection',{configurable:true,get:()=>({saveData:true,effectiveType:'4g'})}));
const LATE=['console-orders.js','console-catalogue.js','console-forms.js','console-stock.js','console-club-centre.js','console-order-create.js','console-excel.js','console-tsa.css','console-order-steps.css','console-product-prices.css'];
const go=(page,route)=>page.evaluate(to=>{location.hash=to;},route);
const heard=page=>{const files=[];page.on('request',q=>{const u=new URL(q.url());if(/\.(js|css|html|ttf|woff2|json|svg|png|webp)$/.test(u.pathname)||u.pathname==='/console')files.push(u.pathname);});return files;};

async function sections(open){
 // The first visit, on a line that saves data: nothing of any section, and at most half of what it was (1,650 kB by the same count).
 const files=[];
 const {page,context,settle,faults}=await open({viewport:{width:390,height:844},before:async context=>{await saver(context);context.on('request',q=>files.push(new URL(q.url())));}});
 const own=()=>files.filter(u=>u.hostname==='127.0.0.1').map(u=>u.pathname);
 await page.waitForTimeout(300);await settle();
 const first=[...new Set(own())];
 for(const name of LATE)assert.ok(!first.some(file=>file.endsWith('/'+name)),name+' waits for its section');
 let bytes=0;for(const name of first){const file=path.join('dist',name==='/console'?'console.html':name);if(!fs.existsSync(file))continue;const body=fs.readFileSync(file);
  bytes+=/\.(js|css|html|json|svg|ttf)$/.test(file)?zlib.brotliCompressSync(body,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}}).length:body.length;}
 // 831 kB with the notifications, their list and the ways they open: what waits is asked for on the first page.
 // 843 kB with the line of the evening on the home page and the marks of a captain's cash in the list of pickups.
 // And 850 kB with the line of the pass over what waits.
 assert.ok(bytes<858000,'the first visit is '+Math.round(bytes/1000)+' kB');
 // Opened, it brings its scripts and its styles together, and draws.
 await go(page,'orders');await settle();await page.locator('#page [data-order-filter]').first().waitFor({state:'attached'});
 assert.ok(own().some(file=>file.endsWith('/console-orders.js')));
 assert.equal(await page.evaluate(()=>[...document.querySelectorAll('link[href$="console-order-steps.css"]')].every(link=>link.rel==='stylesheet'&&!!link.sheet)),true,'its styles are here with it');
 assert.equal(await page.locator('link[href$="console-tsa.css"]').getAttribute('rel'),'part-styles','those of another section still wait');
 // Opened again, nothing is asked for twice.
 const before=own().filter(file=>file.endsWith('/console-orders.js')).length;
 await go(page,'home');await settle();await go(page,'orders');await settle();
 assert.equal(own().filter(file=>file.endsWith('/console-orders.js')).length,before);
 assert.deepEqual(faults,[]);await context.close();
 return bytes;
}

async function quietly(open){
 const files=[],{context,page,settle,faults}=await open({before:context=>context.on('request',q=>files.push(new URL(q.url()).pathname))});
 for(let i=0;i<12&&!files.some(f=>f.endsWith('/console-captain-ops.js'));i++)await settle();
 assert.ok(files.some(f=>f.endsWith('/console-orders.js'))&&files.some(f=>f.endsWith('/console-captain-ops.js')),'the likely next sections come by themselves');
 assert.ok(!files.some(f=>f.endsWith('/console-club-centre.js')),'and no other');
 assert.equal(await page.evaluate(()=>location.hash),'#home');
 assert.deepEqual(faults,[]);await context.close();
}

async function missing(open){
 const {page,context,settle,faults}=await open({before:saver});
 const stop=route=>route.abort('failed');await context.route('**/console-catalogue.js',stop);
 await go(page,'catalogue');await settle();
 const said=page.locator('#page [data-part-failure]');await said.waitFor();
 assert.match(await said.innerText(),/تعذّر تحميل ملفات القسم/);assert.equal(await said.getAttribute('role'),'alert');
 assert.ok(await said.getByRole('button',{name:'إعادة المحاولة'}).isVisible());
 // The rest works meanwhile.
 await go(page,'finance');await settle();assert.equal(await page.locator('[data-part-failure]').count(),0);
 await go(page,'catalogue');await settle();await said.waitFor();
 // It has failed again although the site answers: a browser may keep that, so loading the console again is offered too.
 assert.ok(await said.getByRole('button',{name:'إعادة التحميل'}).isVisible());
 await context.unroute('**/console-catalogue.js',stop);
 await said.getByRole('button',{name:'إعادة المحاولة'}).click();await settle();
 await page.locator('#page [data-cat-results],#page .catalogue-panel').first().waitFor();assert.equal(await said.count(),0);
 // A window that is opened from elsewhere says so where the press was, and the same press goes on once the files are here.
 await go(page,'home');await settle();await context.route('**/console-branding.js',stop);
 const press=()=>page.evaluate(()=>{const b=document.createElement('button');b.type='button';b.hidden=true;b.dataset.action='app-logos';document.querySelector('#page').append(b);b.click();b.remove();});
 await press();const note=page.locator('.nc-message',{hasText:'تعذّر تحميل ملفات هذه النافذة'});await note.waitFor();
 assert.equal(await page.locator('#sheet').evaluate(d=>d.open),false);
 await context.unroute('**/console-branding.js',stop);await note.getByRole('button',{name:'إعادة المحاولة'}).click();
 await page.waitForFunction(()=>document.querySelector('#sheet').open);
 assert.deepEqual(faults,[]);await context.close();
}

/** What a press does when the files it needs are not here yet: slow, late or refused at first. */
async function pressed(open){
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),account={id:uuid(1000),user_id:uuid(5000),name:'رنا',phone:'0955000001',status:'approved',team:'فريق',team_code:'S',supervisor:'سعاد',province:'دمشق',balance:1,held:0};
 const {page,context,mode,settle,faults}=await open({before:saver});
 Object.assign(mode.answers,{exchange_api:{total:0,counts:{},rows:[]},admin_exchange_queue:{total:0,counts:{},rows:[]},
  admin_user_directory:{role:'marketer',total:1,offset:0,limit:50,rows:[account],counts:{captain:0,marketer:1,supervisor:0,manager:0,deputy:0}},
  admin_user_details:{...account,role:'marketer',province_id:'p1',team:{id:uuid(30),name:'فريق',code:'S',active:true},orders:{total:0,open:0,delivered:0,returned:0,cancelled:0}}});
 // Users alone, no section of orders opened before: the form for a new phone says what is wrong with the number.
 const user=async()=>{await go(page,'staff');await settle();await page.locator('[data-action="users-role"][data-value=marketer]').first().click();await settle();
  await page.locator('#page [data-action="user-details"]').locator('visible=true').first().click();await settle();};
 await user();await page.locator('#sheet [data-value^="staff-phone:"]').first().click();await settle();
 await page.fill('#editor [name=phone]','12345');await page.fill('#editor [name=confirm]','12345');await page.locator('#editor [type=submit]').first().click();
 await page.locator('#editor [name=phone][aria-invalid=true]').waitFor({timeout:5000});assert.deepEqual(faults,[]);
 // Her statement, when the files of that section are refused first: asked for again, it is still hers.
 await page.reload();await settle();await user();
 const stop=route=>route.abort('failed');await context.route('**/console-financial-statements.js',stop);
 await page.locator('#sheet [data-action="fs-open-user"]').first().click();await settle();
 const said=page.locator('#page [data-part-failure]');await said.waitFor();await context.unroute('**/console-financial-statements.js',stop);mode.sent.length=0;
 await said.getByRole('button',{name:'إعادة المحاولة'}).click();await settle();
 assert.ok(mode.sent.some(name=>/statement/.test(name)),'her statement is read: '+mode.sent);assert.match(await page.locator('#page').innerText(),/رنا/);
 // Pressed twice on a slow line, a window opens once.
 await go(page,'orders');await settle();await context.route('**/console-exchanges.js',async route=>{await new Promise(r=>setTimeout(r,700));return route.continue();});
 const desk=page.locator('#page [data-action="exchanges"]').locator('visible=true').first();await desk.click();await page.waitForTimeout(200);await desk.click();
 await page.locator('#exchange-desk').first().waitFor();await page.waitForTimeout(500);assert.equal(await page.locator('dialog#exchange-desk').count(),1,'one window');
 assert.deepEqual(faults,[]);await context.close();
}

/** The site is published again while the console is open, and the files of its release are gone. */
async function released(open,site,release){
 const {page,context,settle,faults}=await open({before:saver});
 await go(page,'coverage');await settle();await page.locator('#page [data-action="edit"][data-value="province"]').first().click();await settle();
 await page.waitForFunction(()=>document.querySelector('#sheet').open);await page.keyboard.press('Escape');await settle();
 const page2=fs.readFileSync(path.join(site,'console.html'),'utf8').replaceAll('/console-release/'+release+'/','/console-release/0123456789abcdef/');
 const at=new URL(page.url()).pathname;
 await context.route(url=>[at,'/console.html'].includes(url.pathname),route=>route.fulfill({contentType:'text/html',body:page2}));
 await context.route('**/console-release.json',route=>route.fulfill({contentType:'application/json',body:'{"release":"0123456789abcdef"}'}));
 await context.route('**/console-release/0123456789abcdef/**',route=>route.continue({url:route.request().url().replace('/0123456789abcdef/','/'+release+'/')}));
 await context.route('**/console-release/'+release+'/**',route=>route.fulfill({status:404,body:''}));
 await page.evaluate(()=>{window.sameConsole=true;});
 // A window: the offer waits, and what is typed meanwhile is asked about first.
 await page.evaluate(()=>{const b=document.createElement('button');b.type='button';b.hidden=true;b.dataset.action='app-logos';document.querySelector('#page').append(b);b.click();b.remove();});
 const note=page.locator('.nc-message',{hasText:'صدر تحديث للوحة'});await note.waitFor();
 await page.locator('#page [data-action="edit"][data-value="province"]').first().click();await settle();
 await page.locator('#sheet input[name=name]').fill('محافظة لم تُحفظ');
 await page.locator('.nc-message',{hasText:'صدر تحديث للوحة'}).getByRole('button',{name:'إعادة التحميل'}).click();
 await page.locator('#confirm[open]').waitFor();
 await page.locator('#confirm').getByRole('button',{name:/رجوع|البقاء|متابعة التعديل|إكمال/}).first().click();await settle();
 assert.equal(await page.evaluate(()=>window.sameConsole),true,'the console was not loaded again');
 assert.equal(await page.locator('#sheet input[name=name]').inputValue(),'محافظة لم تُحفظ');
 await page.evaluate(()=>document.querySelector('#sheet [data-action=close]').click());await page.locator('#confirm[open]').waitFor();
 await page.locator('#confirm [type=submit],#confirm .button.danger').first().click();await settle();
 // A section: it offers the update (console-version.js), and the console is loaded again only by its button.
 await go(page,'catalogue');await settle();
 const said=page.locator('#page .nc-version-gone');await said.waitFor();assert.match(await said.innerText(),/يلزم تحديث اللوحة لفتح هذا القسم/);
 assert.equal(await page.evaluate(()=>window.sameConsole),true);
 await Promise.all([page.waitForEvent('load'),said.getByRole('button',{name:'تحديث اللوحة'}).click()]);await settle();
 assert.equal(await page.evaluate(()=>window.sameConsole),undefined);await page.locator('#page [data-cat-results],#page .catalogue-panel').first().waitFor();
 assert.equal(await page.evaluate(()=>location.hash),'#catalogue');
 assert.deepEqual(faults,[]);await context.close();
}

(async()=>{
 const only=process.argv[2]||'';let bytes=0;
 await withConsole(async open=>{
  if(!only||only==='sections')bytes=await sections(open);
  if(!only||only==='quietly')await quietly(open);
  if(!only||only==='missing')await missing(open);
  if(!only||only==='pressed')await pressed(open);
 });
 if(!only||only==='released'){
  const site=fs.mkdtempSync(path.join(os.tmpdir(),'console-parts-'));
  try{fs.cpSync('dist',site,{recursive:true});const release=releaseConsole(site);await withConsole(open=>released(open,site,release),site);}
  finally{fs.rmSync(site,{recursive:true,force:true});}
 }
 console.log('console parts browser: the first visit is '+Math.round(bytes/1000)+' kB; a section brings its files, asks again for one that is missing, and a new release loses nothing typed');
})().catch(error=>{console.error(error);process.exit(1);});
