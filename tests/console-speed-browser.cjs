// The slowest answers of this device: measured from the moment the home page is ready, kept without a name, a text or a
// number, and shown on the page of the errors (console-speed.js).
const assert=require('node:assert/strict');
const {launchChromium}=require('./browser-launch.cjs');

(async()=>{
 const server=await require('../scripts/invest-preview.cjs').start({log:false}),browser=await launchChromium();
 try{
  await server.exclusive(async()=>{await server.superuser();await server.db.query('insert into subscription_owners(user_id,active) values($1,true) on conflict do nothing',[server.world.uid('admin')]);});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar',serviceWorkers:'block'});
  await context.route(url=>url.hostname!=='127.0.0.1',route=>route.abort());
  const page=await context.newPage(),faults=[],asked=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>faults.push(e.message));
  page.on('request',q=>{const name=new URL(q.url()).pathname;if(name.endsWith('/web-vitals.js')||name.includes('/rpc/'))asked.push(name);});
  await page.goto(server.addresses.console);await page.locator('[name=email]').waitFor();
  await page.waitForTimeout(1500);assert.deepEqual(asked.filter(n=>n.endsWith('web-vitals.js')),[],'nothing is fetched for it before anyone is in');
  await page.locator('[name=email]').fill('admin@example.test');await page.locator('[name=password]').fill(server.password);await page.locator('#login-form [type=submit]').tap();
  const library=page.waitForResponse(r=>r.url().endsWith('/vendor/web-vitals.js'));
  await page.locator('.today-kpi strong[data-count]').first().waitFor();assert.equal((await library).status(),200);
  assert.ok(asked.findIndex(n=>n.endsWith('web-vitals.js'))>0,'after the first answers of the server');await page.waitForTimeout(500);
  const kept=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('naturecare-console-slowest')||'[]'));
  // One press that keeps the page busy for 0.4 s, on an order: the place of its press, not the page it led to.
  await page.locator('.tabbar [data-tab=orders]').tap();await page.locator('#page .order-card').first().waitFor();
  await page.evaluate(()=>document.querySelector('#page .order-card').addEventListener('click',()=>{for(const until=performance.now()+400;performance.now()<until;);},{once:true}));
  const number=(await page.locator('#page .order-card .order-number').first().textContent()).replace(/\D/g,'');
  await page.locator('#page .order-card').first().tap();await page.locator('#sheet .order-manage').waitFor();
  await page.waitForFunction(()=>/button order"/.test(localStorage.getItem('naturecare-console-slowest')||''));
  const slow=(await kept()).find(r=>r.control==='button order');
  assert.equal(slow.route,'orders');assert.ok(slow.ms>=400&&slow.ms<10000,'its time: '+slow.ms);assert.deepEqual(Object.keys(slow).sort(),['control','day','ms','route','times']);
  for(const r of await kept())assert.match(r.control,/^[a-z]+( \.?[a-z-]+)?$/i,'only words of the code');
  assert.ok(number);assert.ok(!(await kept()).some(r=>(r.route+r.control).includes(number)),'no number of an order');
  // The page of the errors shows it, in words, on this device.
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);await page.evaluate(()=>{location.hash='diagnostics';});
  const box=page.locator('.diagnostic-speed');await box.waitFor();
  assert.match(await box.innerText(),/أبطأ الاستجابات على هذا الجهاز/);assert.match(await box.locator('li',{hasText:'button order'}).innerText(),/الطلبات[\s\S]*ملي ثانية[\s\S]*مرة واحدة/);
  assert.ok(await box.evaluate(e=>e.getBoundingClientRect().width<=innerWidth&&document.documentElement.scrollWidth<=innerWidth));
  if(process.env.SHOTS){require('node:fs').mkdirSync(process.env.SHOTS,{recursive:true});await box.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.SHOTS+'/speed.png'});}
  assert.deepEqual(faults,[]);
  console.log('console speed browser: a slow press is kept by its place and shown on the page of the errors');
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
