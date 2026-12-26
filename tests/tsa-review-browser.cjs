// Run against a deploy-preview build, intercepting every request locally.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--disable-dev-shm-usage']});
 try{
 for(const width of [1240,360,320]){
 const page=await browser.newPage({viewport:{width,height:860},reducedMotion:width===320?'reduce':'no-preference'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!=='https://isolated.test'){errors.push(url.origin);return route.abort();}
   const file=path.join('dist',url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname);
   if(!fs.existsSync(file)){errors.push(file);return route.abort();}
   return route.fulfill({path:file});
 });
 await page.goto('https://isolated.test/tsa-review/');
 page.setDefaultTimeout(4500);
 await page.waitForSelector('.tr-row');
 const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await fits();
 if(process.env.TSA_SCREENSHOTS)await page.screenshot({path:'../hub'+width+'.png'});
 await page.click('#theme');
 const deposit=page.locator('[data-id="4823"]');
 assert.match(await deposit.locator('.tr-amount').innerText(),/4,800/);
 await deposit.locator('summary').first().click();
 assert.match(await deposit.locator('.tr-proof p').innerText(),/5,000[\s\S]*4,800[\s\S]*200/);
 await fits();
 await deposit.locator('summary').first().click();
 await page.click('.tr-row[data-id="4821"]>summary');
 await page.click('.tr-proof summary');
 await fits();
 const f=page.locator('form[data-tr="approve"]').first();
 await f.locator('input[name=reason]').fill('راجعت الكشف التجريبي');
 await f.locator('input[type=checkbox]').check();
 await f.locator('button').click();
 await page.waitForSelector('[data-id="4821"] .tr-paid');
 assert.equal(await page.locator('[data-id="4824"] [data-tr="approve"]').count(),0);
 assert.match(await page.locator('.tr-stats').innerText(),/17,300/);
 await page.locator('[name=search]').fill('٧٦١٨٠٠');
 await page.click('.tr-search button');
 await page.waitForFunction(()=>document.querySelectorAll('.tr-row').length===2);
 await page.click('[data-task="settings"]');
 await page.uncheck('[name=enabled]');
 const c=page.locator('[data-tr="configure"]');
 await c.locator('input:not([name])').check();
 await c.locator('button').click();
 await page.waitForSelector('[data-failure=true]');
 await fits();
 await page.click('#again');
 await page.waitForSelector('.tr-row');
 assert.equal(await page.locator('.tr-paid').count(),1);
 assert.deepEqual(errors,[]);
 console.log('Verified owner review, duplicate, filter, validation, reset, RTL and no external requests',width);
 await page.close();
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
