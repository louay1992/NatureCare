// From the quick search to where it leads, with something typed on the page: the leave question comes first, and nothing opens over it.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const team='00000000-0000-4000-8000-000000000007';
const tiers=[1,2].map(n=>({id:n,title:'مستوى '+n,threshold:(n-1)*100,benefits:''}));
const data={categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[],audit:[],teams:[{id:team,name:'فريق الياسمين',join_code:'YAS-1',active:true}],memberships:[],media:[],settings:{}};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',confirm=page.locator('#confirm'),sheet=page.locator('#sheet');
  Object.assign(mode.answers,{commerce_admin_data:data,admin_marketer_programme:{club_schema:1,claims:[],tiers,campaigns:[],collections:[],voucher_schema:1,voucher_metrics:{},vouchers:[],settings:{level_days:30,validity_days:null}}});
  await page.reload();await page.waitForSelector('#page>*');await settle();
  await page.evaluate(()=>{location.hash='points';});await page.waitForTimeout(150);await settle();
  await page.evaluate(()=>document.querySelector('[data-club-section="tiers"]').click());await page.locator('form[data-programme-form=tier] [name=title]').first().fill('زهرة أولى');
  await page.keyboard.press('Control+k');await page.locator('#global-search').fill('الياسمين');await settle();
  await page.locator(`#search-results button[data-value="team:${team}"]`).first().click();await page.waitForTimeout(150);
  assert.equal(await confirm.evaluate(d=>d.open),true,name+'the question comes first');
  assert.equal(await sheet.evaluate(d=>d.open),false,name+'and nothing opens over it');
  assert.deepEqual(faults,[]);await context.close();
  // An order is found by its customer, for a member of staff who may read the orders.
  const it=await open({viewport}),order={id:'00000000-0000-4000-8000-000000000041',order_no:41,status:'new',customer_name:'هبة الياسمين',customer_phone:'0944000410',total:55,created_at:'2026-12-20T10:00:00Z'};
  Object.assign(it.mode.answers,{my_access:{role:'staff',perms:['console:orders:write','console:teams:read'],is_owner:false},console_section_data:data,admin_order_directory:{rows:[order],total:1,counts:{}}});
  await it.page.evaluate(()=>{location.hash='teams';});await it.page.reload();await it.page.waitForSelector('#page>*');await it.settle();
  await it.page.keyboard.press('Control+k');await it.page.locator('#global-search').fill('هبة');await it.page.waitForTimeout(300);await it.settle();
  assert.equal(await it.page.locator('#search-results button[data-value="order:'+order.id+'"]').count(),1,name+'the order of that customer');
  await it.context.close();
 }
 console.log('console quick way browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
