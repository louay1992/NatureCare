// Where the keyboard stands when a filter of the orders is cleared: its chip is gone, so the next one takes the focus, and after
// the last one the button of the filters.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  mode.answers.admin_marketer_programme={club_schema:1,claims:[],tiers:[1,2].map(n=>({id:n,title:'مستوى '+n,threshold:(n-1)*100,benefits:''})),campaigns:[],collections:[],voucher_schema:1,voucher_metrics:{},vouchers:[],settings:{level_days:30,validity_days:null}};
  mode.answers.admin_team_filters={supervisors:[{id:'s1',name:'سلمى',teams:1}],managers:[],deputies:[]};
  mode.answers.admin_team_directory={total:1,offset:0,limit:50,summary:{teams:1,active:1,approved:3,capacity:100,team_requests:0},rows:[{id:'t1',team_no:1,name:'فريق الشام',code:'SHAM201',active:true,marketers:3,capacity:100,pending:0,supervisor_id:'s1',supervisor:'سلمى',captains:[]}]};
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
  // The collection: a filter that is a switch keeps the focus too.
  await page.evaluate(()=>{location.hash='finance';});await page.waitForTimeout(150);await settle();
  await page.getByRole('button',{name:'مبالغ مستحقة فقط'}).locator('visible=true').first().focus();await press();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'مبالغ مستحقة فقط',name+'the switch keeps the focus');
  // «مسح الفلاتر» leaves with the filters it cleared: in a phone's sheet the way on takes the focus, on a desk the search.
  await page.evaluate(()=>{location.hash='teams';});await page.locator('#page select option[value="s1"]').first().waitFor({state:'attached'});await settle();
  const phone=viewport.width<=760,filters=page.locator('#page [data-popover="team-filters"]');
  if(phone){await filters.locator('summary').focus();await press();}
  await (phone?filters:page.locator('#page')).locator('select').locator('visible=true').first().selectOption('s1');await settle();
  await (phone?filters:page.locator('#page')).getByRole('button',{name:'مسح الفلاتر',exact:true}).focus();await press();
  assert.equal(await page.evaluate(()=>{const e=document.activeElement;return e.matches('.popover-done')?'way on':e.matches('input[type=search]')?'search':e.nodeName;}),phone?'way on':'search',name+'the focus after the filters are cleared');
  assert.equal(await filters.evaluateAll(l=>l.some(d=>d.open)),phone,name+'the sheet stays');await page.keyboard.press('Escape');
  // A question is read with its words: they describe its window.
  await page.evaluate(()=>{location.hash='points';});await page.waitForTimeout(150);await settle();await page.evaluate(()=>document.querySelector('[data-club-section="tiers"]').click());
  await page.locator('form[data-programme-form=tier] [name=title]').first().fill('زهرة أولى');await page.evaluate(()=>{location.hash='finance';});
  const confirm=page.locator('#confirm');await confirm.waitFor();
  assert.match(await confirm.evaluate(d=>document.getElementById(d.getAttribute('aria-describedby'))?.textContent||''),/لم تُحفظ/,name+'the words of the question are read with it');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console kept focus browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
