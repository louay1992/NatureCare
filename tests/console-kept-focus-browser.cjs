// Where the keyboard stands when a filter of the orders is cleared: its chip is gone, so the next one takes the focus, and after
// the last one the button of the filters.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,faults,settle}=await open({viewport}),name=viewport.width+': ';
  const at=()=>page.evaluate(()=>{const e=document.activeElement;return e.dataset.value||e.closest('[data-popover]')?.dataset.popover||e.nodeName;});
  const chips=()=>page.locator('#page [data-action=order-filter-clear]').evaluateAll(l=>l.map(b=>b.dataset.value));
  const press=async()=>{await page.keyboard.press('Enter');await page.waitForTimeout(200);await settle();};
  await page.evaluate(()=>{location.hash='orders';});await page.waitForTimeout(150);await settle();
  await page.locator('#page [data-order-filter=date]').selectOption('today');await settle();
  await page.evaluate(()=>document.querySelector('#page [data-action=order-status][data-value=delivered]').click());await settle();await page.keyboard.press('Escape');
  await page.locator('#page [data-order-filter=search]').fill('هبة');await page.clock.fastForward(500);await settle();
  const had=await chips();assert.equal(had.length,3,name+had);
  await page.locator(`#page [data-action=order-filter-clear][data-value="${had[0]}"]`).focus();await press();
  assert.equal(await at(),had[1],name+'the next chip takes the focus');
  await press();await press();
  assert.deepEqual(await chips(),[]);assert.equal(await at(),'filters',name+'after the last one, the button of the filters');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console kept focus browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
