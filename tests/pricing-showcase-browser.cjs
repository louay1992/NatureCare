'use strict';
/* Pricing and store management end to end: the real marketer, supervisor and customer apps on the real SQL chain, in one
 * local database with made-up people (scripts/pricing-preview.cjs). Nothing here reaches a real server.
 *
 *   node scripts/pricing-preview.cjs export                 # once: the three web exports
 *   node tests/pricing-showcase-browser.cjs [store|offers|sets|auto|team] # all parts, or the ones named
 *
 * SHOTS=<dir> keeps a picture of each state; WIDTH, HEIGHT and REDUCED_MOTION=1 choose the screen. */
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const {start}=require('../scripts/pricing-preview.cjs'),{picture}=require('../scripts/preview/art.cjs');
const wanted=process.argv.slice(2),shots=process.env.SHOTS;
const plain=text=>String(text||'').replace(/[\u2066-\u2069\u200e\u200f]/g,'').replace(/\u00a0/g,' ');

async function visit(browser,url,{login,width=Number(process.env.WIDTH||390),height=Number(process.env.HEIGHT||844),reducedMotion=process.env.REDUCED_MOTION?'reduce':'no-preference',...options}={}){
 const context=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<900,locale:'ar',reducedMotion,...options});
 await context.route('https://preview-media.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:picture(r.request().url().split('/').pop())}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await page.goto(url);
 const id=t=>page.getByTestId(t).filter({visible:true}).first(),like=(start,end='')=>page.locator(`[data-testid^="${start}"]`+(end&&`[data-testid$="${end}"]`)).filter({visible:true});
 const text=async t=>plain(await id(t).innerText()),shot=name=>shots?page.screenshot({path:path.join(shots,name+'.png')}):undefined;
 if(login){
  await page.getByRole('textbox',{name:'رقم الموبايل',exact:true}).fill(login);await page.getByRole('textbox',{name:'كلمة المرور',exact:true}).fill('preview-fixture');
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:/^أهلاً/}).first().waitFor();await page.getByRole('button',{name:'لاحقاً',exact:true}).click({timeout:3000}).catch(()=>{});
 }
 const tab=name=>page.getByRole('tab',{name,exact:true}).filter({visible:true}).first().click();
 const store=async()=>{await tab('حسابي');await page.getByRole('button',{name:/معرض الزبائن/}).filter({visible:true}).first().click();await id('showcase-mode-edit').click();await id('showcase-offers').waitFor();};
 // Publishing ends on «كما يراه الزبون», with nothing left to publish.
 const published=async()=>{await id('showcase-publish').waitFor({state:'detached'});await id('store-edit').waitFor({state:'detached'});await id('showcase-review').waitFor({state:'detached'});};
 return {published,page,context,errors,id,like,text,shot,tab,store};
}
const until=async(check,what)=>{for(let i=0;i<60;i++){if(await check())return;await new Promise(r=>setTimeout(r,250));}assert.fail(what);};

const parts={
 // Her prices reach the open store without publishing; her edits wait for «نشر التغييرات»; an open cart is told why.
 async store(browser,s){
  const [lina,rose]=await Promise.all([visit(browser,s.urls.marketer,{login:'0911000080'}),visit(browser,s.urls.customer)]);
  const [,oil,serum]=s.fixture.products;
  // The customer fills her cart before anything moves.
  // On a 320px viewport the centre of a tall offer card can land on the currency.
  // Open the product's actual link, keeping the cart and publishing assertions unchanged.
  for(const product of [oil,serum]){await rose.id('tile-'+product).getByRole('link').click();await rose.id('product-add').click();await rose.id('product-back').click();await rose.id('tile-'+product).waitFor();}
  await rose.id('tab-cart').click();await rose.id('cart-sheet').waitFor();
  const before=await rose.text('cart-line-'+serum+':');assert.equal(await rose.id('cart-changes').count(),0);
  await rose.shot('store-1-cart');

  await lina.store();
  // A collection's cover is a draft until she publishes.
  await lina.id('showcase-collections').click();await lina.id('store-collections-glow').click();
  await lina.id('store-collection-row-'+serum+'-open').click();await lina.id('store-collection-make-cover').click();
  await lina.id('store-collection-cover').waitFor();await lina.shot('store-2-cover');
  await lina.id('showcase-collection-save').click();await lina.id('store-collections').waitFor();await lina.id('store-back').click();
  await until(async()=>/تغيير/.test(await lina.page.getByTestId('store-edit').innerText()),'the hub says the draft waits');await lina.shot('store-3-hub');
  // The full-screen cart hides the store. Read its changes before returning to the visible collection.
  const reloadCart=async()=>{
   await rose.page.reload();await rose.id('cart-sheet').waitFor();
   assert.equal(await rose.id('store').count(),0,'the cart alone is visible');
  };
  const collection=async()=>{
   await rose.id('store').waitFor();await rose.id('section-collection:glow').scrollIntoViewIfNeeded();
   await rose.page.getByTestId('store-refreshing').waitFor({state:'detached'});
  };
  await reloadCart();await rose.id('cart-close').click();await collection();
  assert.equal(await rose.id('cover-collection:glow').count(),0,'a draft cover is hers alone');
  await rose.id('tab-cart').click();await rose.id('cart-sheet').waitFor();

  // Her price moves in the products gallery alone, and the published store follows it at once.
  await lina.tab('المنتجات');await lina.id('customer-pricing').click();await lina.id('customer-help').click();await lina.id('pricing-desk').waitFor();
  await lina.page.getByRole('tab',{name:/ربح أعلى/}).or(lina.page.getByRole('radio',{name:/ربح أعلى/})).first().click();await lina.shot('store-4-desk');
  assert.match(await lina.text('pricing-apply'),/تطبيق الأسعار/);
  await lina.id('pricing-apply').click();await lina.id('customer-pricing').click();await lina.id('customer-undo').waitFor();await lina.shot('store-5-applied');await lina.page.getByRole('button',{name:'إغلاق',exact:true}).filter({visible:true}).last().click();
  await reloadCart();
  // The cart she left open says each price that moved, and holds the new one.
  await rose.id('cart-changes').waitFor();const told=await rose.text('cart-changes');await rose.shot('store-6-changed');
  assert.match(told,/سيروم اللافندر الليلي: تغيّر السعر من/);assert.match(told,/زيت الأرغان النقي: تغيّر السعر من/);
  const after=await rose.text('cart-line-'+serum+':');assert.notEqual(after,before);
  await rose.id('cart-close').click();await collection();
  assert.equal(await rose.id('cover-collection:glow').count(),0,'prices moved, and her draft did not go out with them');

  // Publishing the cover later keeps the newest price.
  await lina.store();await lina.id('showcase-review').click();await lina.id('showcase-publish').click();
  await lina.published();await lina.shot('store-7-published');
  await rose.page.reload();await collection();await rose.id('cover-collection:glow').scrollIntoViewIfNeeded();await rose.shot('store-8-cover');
  await rose.id('tab-cart').click();assert.equal(await rose.text('cart-line-'+serum+':'),after,'the newest price stays');await rose.id('cart-close').click();

  // Her undo reaches the store as well.
  await lina.tab('المنتجات');await lina.id('customer-pricing').click();await lina.id('customer-undo').click();await lina.id('customer-undo-now').click().catch(()=>{});
  await until(async()=>!(await lina.id('customer-undo').count()),'the undo is spent');
  await rose.page.reload();await collection();await rose.id('tab-cart').click();assert.equal(await rose.text('cart-line-'+serum+':'),before,'the price she undid is back');
  for(const x of [lina,rose])assert.deepEqual(x.errors,[]);
 },
 // One editor for every kind; a price too low for an offer stops that offer alone, and the customer is told.
 async offers(browser,s){
  const lina=await visit(browser,s.urls.marketer,{login:'0911000080'}),[,,serum,,rosewater]=s.fixture.products;
  await lina.store();await lina.id('showcase-offers').click();await lina.id('showcase-offer-new').click();
  await lina.id('showcase-offer-kind-gift').click();await lina.id('showcase-offer-product').click();
  // The picker searches as she types, whatever the spelling of the alef or the diacritics.
  await lina.id('store-picker-search').fill('الارغان النقي');await until(async()=>await lina.like('store-pick-').count()===1,'one product answers');
  await lina.id('store-picker-search').fill('سيروم اللافندر');await lina.id('store-pick-'+serum).click();
  await lina.id('showcase-gift-idea-'+rosewater).click();await lina.id('showcase-offer-preview').waitFor();await lina.shot('offers-1-gift');
  assert.match(await lina.text('showcase-offer-pays'),/6,899/);assert.match(await lina.text('showcase-offer-left'),/288/);
  // Another kind keeps the product and drops the gift with its own fields.
  await lina.id('showcase-offer-kind-b1').click();await lina.id('showcase-offer-fix').waitFor();assert.equal(await lina.id('showcase-offer-gift').count(),0);
  await lina.id('showcase-offer-kind-gift').click();await lina.id('showcase-offer-save').click();await lina.id('store-offers').waitFor();await lina.shot('offers-2-list');
  await lina.id('store-back').click();await lina.id('showcase-review').click();await lina.id('showcase-publish').click();
  await lina.published();

  const rose=await visit(browser,s.urls.customer);
  await rose.id('tile-'+serum).getByRole('link').click();await rose.id('product-add').click();await rose.id('product-back').click();await rose.id('tab-cart').click();await rose.id('cart-sheet').waitFor();await rose.shot('offers-3-cart');

  // A re-render or the celebration must never leave a second copy of the gift next to its quantity.
  const gifts=rose.id('cart-sheet').getByTestId('cart-gift');
  const oneGift=async count=>{
   await gifts.filter({hasText:count+' ×'}).first().waitFor();
   assert.equal(await gifts.count(),1,'one free line for all qualifying pieces');
   assert.match(plain(await gifts.first().innerText()),/[0٠] +ل[.]س/,'no price added for the free piece');
  };
  await oneGift('١');
  await rose.id('cart-qty-'+serum+':-plus').click();await oneGift('٢');
  await rose.id('cart-qty-'+serum+':-minus').click();await oneGift('١');

  await lina.tab('المنتجات');await lina.id('customer-pricing').click();await lina.id('customer-help').click();await lina.id('pricing-desk').waitFor();
  await lina.page.getByRole('radio',{name:'بيع سريع',exact:true}).click();
  await lina.id('pricing-apply').click();await lina.id('customer-pricing').click();await lina.id('customer-undo').waitFor();await lina.shot('offers-4-applied');await lina.page.getByRole('button',{name:'إغلاق',exact:true}).filter({visible:true}).last().click();
  await lina.store();await lina.shot('offers-5-hub');await lina.id('showcase-offers').click();
  await lina.like('showcase-offer-state-').first().waitFor();
  assert.deepEqual((await lina.like('showcase-offer-state-').allInnerTexts()).map(plain),['منشور','متوقف'],'only the offer her profit no longer covers stops');await lina.page.waitForTimeout(400);await lina.shot('offers-6-stopped');
  await rose.page.reload();await rose.id('cart-changes').waitFor();assert.match(await rose.text('cart-changes'),/انتهى عرض «معه هدية»/);await rose.shot('offers-7-told');
  assert.doesNotMatch(plain(await rose.page.locator('body').innerText()),/ربح|تكلفة/,'her customer reads no profit and no cost');
  for(const x of [lina,rose])assert.deepEqual(x.errors,[]);
 },

 // One picker: her choice is kept across the search and the categories, added once, in her order; leaving asks.
 async sets(browser,s){
  const lina=await visit(browser,s.urls.marketer,{login:'0911000080'}),p=s.fixture.products;
  await lina.store();await lina.id('showcase-collections').click();await lina.id('store-collections-new').click();
  await lina.id('store-collection-add').click();
  await lina.id('store-picker-search').fill('شامبو');await lina.id('store-pick-'+p[16]).click();
  await lina.id('store-picker-search').fill('');await lina.like('store-picker-category-').nth(1).click();
  await lina.id('store-pick-'+p[2]).click();await lina.id('store-pick-'+p[4]).click();
  assert.match(await lina.text('store-picker-add'),/3/);await lina.shot('sets-1-picker');
  // Two fast taps add once.
  await lina.id('store-picker-add').dblclick();await lina.id('showcase-collection-name').waitFor();
  assert.doesNotMatch(await lina.text('store-collection-editor'),/بين حرفين/,'and the second tap does not press what lies under it');
  const rows=async()=>(await lina.like('store-collection-row-','-open').evaluateAll(all=>all.map(e=>e.dataset.testid.slice(21,-5))));
  assert.deepEqual(await rows(),[p[16],p[2],p[4]]);
  // The picker left without adding changes nothing.
  await lina.id('store-collection-add').click();await lina.id('store-picker-search').fill('زيت الأرغان النقي');await lina.id('store-pick-'+p[1]).click();await lina.id('store-back').click();
  await lina.id('showcase-collection-name').waitFor();assert.deepEqual(await rows(),[p[16],p[2],p[4]]);
  // A long press and a drag moves the first row under the second.
  await lina.id('store-collection-row-'+p[4]+'-open').scrollIntoViewIfNeeded();await lina.page.waitForTimeout(200);
  const box=await lina.id('store-collection-row-'+p[16]+'-open').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2,mouse=lina.page.mouse;
  await mouse.move(x,y);await mouse.down();await lina.page.waitForTimeout(450);for(let i=1;i<=8;i++){await mouse.move(x,y+i*10);await lina.page.waitForTimeout(16);}
  await lina.shot('sets-2-drag');await mouse.up();await lina.page.waitForTimeout(500);assert.deepEqual(await rows(),[p[2],p[16],p[4]],'the row she dragged');
  // The arrows do the same without a drag.
  await lina.id('store-collection-row-'+p[4]+'-open').click();await lina.id('store-move-up').click();await until(async()=>(await rows())[1]===p[4],'the arrow moves it');
  // Leaving keeps the edit unless she says otherwise; the name is asked for at its field.
  await lina.id('store-back').click();await lina.id('store-leave').waitFor();await lina.shot('sets-3-leave');await lina.id('store-leave-stay').click();
  await lina.id('showcase-collection-name').fill('عناية كاملة بالشعر والبشرة لأيام الشتاء');await lina.id('showcase-collection-save').click();await lina.id('store-collections').waitFor();await lina.shot('sets-4-list');await lina.id('store-back').click();

  // A routine: numbered steps, one open at a time, a label that travels with its product, and a deletion taken back.
  await lina.id('showcase-routines').click();await lina.id('store-routines-night').click();
  await lina.id('showcase-routine-step-'+p[4]+'-open').click();await lina.id('showcase-routine-label').fill('تنظيف لطيف');await lina.id('store-move-down').click();await lina.page.waitForTimeout(400);
  assert.match(plain(await lina.id('showcase-routine-step-'+p[4]+'-open').innerText()),/تنظيف لطيف/);await lina.shot('sets-5-routine');
  await lina.id('showcase-routine-step-'+p[1]+'-remove').click();await lina.id('store-undo').waitFor();await lina.id('store-undo').click();
  await lina.id('showcase-routine-step-'+p[1]+'-open').waitFor();
  await lina.id('showcase-routine-name').fill('');await lina.id('showcase-routine-save').click();assert.equal(await lina.id('store-routine-editor').count(),1);await lina.shot('sets-6-name');
  await lina.id('showcase-routine-name').fill('روتين المساء');await lina.id('showcase-routine-save').click();await lina.id('store-routines').waitFor();await lina.id('store-back').click();
  await lina.id('showcase-review').click();await lina.id('showcase-publish').click();await lina.published();

  // Her customer finds the same order.
  const rose=await visit(browser,s.urls.customer),read=plain(await rose.id('routine-night').innerText());
  assert.ok(read.indexOf('سيروم اللافندر')<read.indexOf('تنظيف لطيف'),'the steps keep her order');await rose.id('routine-night').scrollIntoViewIfNeeded();await rose.shot('sets-7-customer');
  // The home repeats no product: the collection opened whole keeps her order.
  await rose.page.locator('[data-testid^="section-collection:"]').last().scrollIntoViewIfNeeded();await rose.id('all-عناية كاملة بالشعر والبشرة لأيام الشتاء').click();await rose.id('store-results').waitFor();
  const tiles=await rose.id('store-results').locator('[data-testid^="tile-"]').evaluateAll(all=>all.map(e=>e.dataset.testid.slice(5)));
  assert.deepEqual(tiles,[p[2],p[4],p[16]]);
  for(const v of [lina,rose])assert.deepEqual(v.errors,[]);
 },
 // One template prices new products while the app is closed: once, whatever repeats, and never a price she set.
 async auto(browser,s){
  const act=(name,body={})=>fetch(s.urls.api+'/__preview/'+name,{method:'POST',body:JSON.stringify(body)}).then(r=>r.json());
  let lina=await visit(browser,s.urls.marketer,{login:'0911000080'});
  await lina.tab('المنتجات');await lina.id('customer-pricing').click();await lina.id('customer-templates').click();await lina.page.getByRole('button',{name:'إنشاء أول قالب'}).click();await lina.id('pricing-name').fill('أسعار الجديد');
  await lina.id('pricing-save-only').click();await lina.like('pricing-more-').first().waitFor();
  await lina.like('pricing-more-').first().click();await lina.shot('auto-1-card');
  await lina.like('pricing-auto-').last().click();await lina.id('pricing-auto').waitFor();await lina.page.waitForTimeout(600);await lina.shot('auto-2-on');
  await lina.context.close();
  // The administration publishes two products (each event arrives twice), and the job runs twice. One takes her rate; the
  // other allows less than it, so it is left without a price and she is told, never given a guessed one.
  const profits=()=>s.backend.sql('select product_id::text,amount::float from naturecare_private.marketer_saved_profits order by 1'),before=await profits();
  const added=await act('new-product',{price:2000,name:'زيت اللوز الحلو'}),tight=await act('new-product',{price:2000,cap:0,name:'عطر العنبر'});
  assert.equal((await act('run-job')).done,1);await act('run-job');
  const after=await profits(),fresh=after.filter(r=>!before.some(b=>b.product_id===r.product_id));
  assert.deepEqual(fresh.map(r=>r.product_id),[added.id]);assert.ok(fresh[0].amount>0);
  assert.deepEqual(after.filter(r=>r.product_id!==added.id),before,'the products she already had keep their prices');
  // A product back in stock is not new.
  await act('stock',{product:tight.id,qty:0});await act('stock',{product:tight.id,qty:40});await act('run-job');assert.deepEqual(await profits(),after);
  lina=await visit(browser,s.urls.marketer,{login:'0911000080'});await lina.tab('المنتجات');await lina.id('customer-pricing').click();await lina.id('customer-templates').click();await lina.id('pricing-library').waitFor();await lina.page.waitForTimeout(600);await lina.shot('auto-3-after');
  const card=await lina.text('pricing-auto');assert.match(card,/منتج/);assert.match(card,/«عطر العنبر» لم يُسعّر/);
  // Turned off, every price stays and the next product waits for her.
  await lina.like('pricing-more-').first().click();await lina.like('pricing-auto-').last().click();await lina.page.waitForTimeout(800);await lina.shot('auto-4-off');
  await act('new-product',{price:2000,name:'صابون الغار'});await act('run-job');assert.deepEqual(await profits(),after);
  assert.deepEqual(lina.errors,[]);
 },
 // A supervisor prices the team she chose, and no other.
 async team(browser,s){
  const huda=await visit(browser,s.urls.supervisor,{login:'0911000081'});
  const margins=async()=>(await s.backend.sql('select t.name,count(m.*)::int n from sales_teams t left join team_product_margins m on m.team_id=t.id group by 1 order by 1'));
  const was=await margins();
  await huda.id('supervisor-team-entry').click();await huda.id('tab-account').click();await huda.page.getByRole('button',{name:/تسعير|أسعار/}).filter({visible:true}).first().click();
  await huda.id('prices-help').click();await huda.id('pricing-desk').waitFor();await huda.id('pricing-plan-high').click();await huda.shot('team-1-desk');
  const rate=huda.id('pricing-rate-1');await rate.fill('99');await huda.id('pricing-problem-1').waitFor();assert.ok(await huda.id('pricing-apply').isDisabled());await huda.shot('team-2-limit');
  await huda.id('pricing-reset-1').click();await huda.id('pricing-apply').click();await huda.id('prices-help').waitFor();await huda.page.waitForTimeout(1200);await huda.shot('team-3-after');
  const now=await margins(),moved=now.filter((t,i)=>t.n!==was[i].n);assert.equal(moved.length,1,'one team, the one she opened');assert.match(moved[0].name,/الغاردينيا/);
  assert.deepEqual(huda.errors,[]);
 },
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined});let failed=0;
 try{for(const [name,run] of Object.entries(parts)){if(wanted.length&&!wanted.includes(name))continue;
  const at=Date.now(),s=await start();try{await run(browser,s);console.log(`ok ${name} (${Math.round((Date.now()-at)/1000)} s)`);}
  catch(error){failed++;console.error(`not ok ${name}: ${error.stack}`);
   if(shots)for(const [i,c] of browser.contexts().entries())for(const p of c.pages())await p.screenshot({path:path.join(shots,`fail-${name}-${i}.png`)}).catch(()=>{});}
  for(const c of browser.contexts())await c.close();await s.close();}}
 finally{await browser.close();}
 process.exitCode=failed?1:0;
})();
