// The console's main journeys on a phone, in the engine named by ENGINE: webkit (Safari on an iPhone) or chromium (Android).
// The other journeys run in Chromium only. Here: signing in, the orders and one of them, the products, the filters of a
// list and a new order, on the real chain of the database with made-up rows (scripts/invest-preview.cjs).
const assert=require('node:assert/strict');
const playwright=require('playwright');
const engine=process.env.ENGINE||'chromium';
assert.ok(['chromium','webkit'].includes(engine),'ENGINE is chromium or webkit');

(async()=>{
 const server=await require('../scripts/invest-preview.cjs').start({log:false});
 const browser=await playwright[engine].launch(engine==='chromium'?{executablePath:process.env.BROWSER_BINARY||undefined}:{});
 let page;
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar',serviceWorkers:'block'});
  await context.route(url=>url.hostname!=='127.0.0.1',route=>route.abort());
  page=await context.newPage();page.setDefaultTimeout(20000);const faults=[];page.on('pageerror',e=>faults.push(e.message));
  const sheet=page.locator('#sheet');
  // Whole on the screen once it has arrived: nothing of it is past an edge, and the page never moves sideways.
  const whole=async(locator,name)=>{let b;const inside=()=>b&&b.x>=-1&&b.x+b.width<=391;for(const until=Date.now()+5000;Date.now()<until;await page.waitForTimeout(50)){b=await locator.boundingBox();if(inside())break;}assert.ok(inside(),name+' is whole on the screen: '+JSON.stringify(b));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+': the page has one width');};
  const tab=route=>page.locator(`.tabbar [data-tab="${route}"]`);

  // 1) A wrong password is told, the right one opens the home page.
  await page.goto(server.addresses.console);
  const way=page.locator('#login-form');await way.locator('[name=email]').fill('admin@example.test');
  await way.locator('[name=password]').fill('not the password');await way.locator('[type=submit]').tap();
  await way.locator('[role=alert]').filter({hasText:/\S/}).waitFor();
  await way.locator('[name=password]').fill(server.password);await way.locator('[type=submit]').tap();
  await page.locator('.today-kpi strong[data-count]').first().waitFor();await whole(page.locator('.tabbar'),'the bottom bar');

  // 2) The orders, one of them in full, and the way back to the same list.
  await tab('orders').tap();
  const cards=page.locator('#page .order-card');await cards.first().waitFor();assert.ok(await cards.count()>=3,'the made-up orders');
  const number=await cards.first().locator('.order-number').textContent();
  await cards.first().tap();await sheet.locator('.order-manage').waitFor();
  assert.ok((await sheet.locator('#sheet-title').textContent()).includes(number.trim()),'the order that was pressed');await whole(sheet,'the order');
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.equal(new URL(page.url()).hash.startsWith('#orders'),true,'back closes the order and stays in the orders');

  // 3) The filters rise as a sheet, count what they leave and go away with their answer.
  const filters=page.locator('#page details.popover:has([data-order-filter])').first();
  await filters.locator('summary').tap();await filters.locator('.popover-panel').waitFor();await whole(filters.locator('.popover-panel'),'the filters');
  const status=filters.locator('select[data-order-filter]').first(),choices=await status.locator('option').evaluateAll(list=>list.map(o=>o.value).filter(Boolean));
  assert.ok(choices.length,'a filter has its choices');await status.selectOption(choices[0]);
  await page.locator('#page details.popover[open] .popover-foot .primary').tap();
  await page.waitForFunction(()=>!document.querySelector('#page details.popover[open]'));

  // 4) The products: the list and a search that finds one, then none.
  await page.locator('.tab-more').tap();await page.locator('.sidebar .nav-item[data-routes~=catalogue]').tap();const lines=page.locator('#page .cat-line');await lines.first().waitFor();
  const name=(await lines.first().locator('.cat-line-text > b').evaluate(b=>b.lastChild.textContent)).trim(),find=page.locator('#page input[type=search]').first();
  await find.fill(name);await page.waitForFunction(text=>[...document.querySelectorAll('#page .cat-line')].every(x=>x.textContent.includes(text))&&document.querySelector('#page .cat-line'),name);
  await find.fill('لا شيء بهذا الاسم');await page.locator('#page .empty').waitFor();await find.fill('');await lines.first().waitFor();await find.blur(); // While the keyboard is open the bar is away.

  // 5) A new order: what is missing is told at its field, the server computes the total, and the order opens.
  await tab('orders').tap();await page.locator('#page [data-action="order-new"]').first().tap();
  const form=sheet.locator('#order-create'),send=form.locator('[type=submit]');await form.waitFor();await send.tap();
  await form.locator('.field-error').filter({hasText:/\S/}).first().waitFor();
  await form.locator('[name=phone]').fill('0941111111');await form.locator('[name=name]').fill('زبونة التجربة');
  for(const field of ['province','area']){const box=form.locator(`[name=${field}]`);await box.locator('option:not([value=""]):not([disabled])').first().waitFor({state:'attached'});await box.selectOption(await box.locator('option:not([value=""]):not([disabled])').first().getAttribute('value'));}
  await form.locator('[name=address]').fill('شارع التجربة، بناء 3');
  const pick=form.locator('[data-pick=product] input').first();await pick.tap();await form.locator('[data-pick=product] [role=option]').first().tap();
  await page.waitForFunction(()=>{const box=document.querySelector('#order-quote');return box&&!box.classList.contains('is-loading')&&box.querySelector('.total');});
  await whole(send,'the last step of the form');await send.tap();
  await sheet.locator('.order-manage').waitFor();assert.match(await sheet.locator('#sheet-title').textContent(),/الطلب #\d+/);
  await sheet.getByRole('button',{name:'رجوع'}).first().tap();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  assert.deepEqual(faults,[]);
  console.log('console engines browser: the main journeys on a phone in '+engine);
 }catch(error){
  if(page&&process.env.SHOTS){require('node:fs').mkdirSync(process.env.SHOTS,{recursive:true});await page.screenshot({path:process.env.SHOTS+'/'+engine+'.png'}).catch(()=>{});}
  throw error;
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
