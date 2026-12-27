// What went wrong is seen: a refusal of the server, written in a window longer than the screen, is brought in front of the person
// and never left behind the bar with its buttons: node tests/console-problem-seen-browser.cjs
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),at='2026-12-20T10:00:00Z';
const request={id:id(1),request_no:1,captain_id:id(6),captain:'سامي',kind:'payment',method:'cash',amount:1000,status:'pending',note:'دفعة',created_at:at,proof:null};
const others=(from,status)=>Array.from({length:4},(_,i)=>({...request,id:id(from+i),request_no:from+i,status}));
const answers={admin_captain_payment_requests:{rows:[request],counts:{pending:1,approved:0,rejected:0,cancelled:0,all:1},pending_total:1000,pending_by_captain:{},captains:[],can_decide:true},
 admin_captain_payment_request:{...request,captain_balance:100000,captain_delivery:0,captain_shipping:0,can_decide:true,others:others(10,'pending'),recent:others(20,'approved')}};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  Object.assign(mode.answers,answers);
  mode.fail=route=>/admin_decide_captain_payment_request$/.test(route.request().url())?route.fulfill(json(400,{code:'P0001',message:'رصيد الكابتن أقل من المبلغ'})):route.fulfill(json(200,mode.reply(route)));
  await page.evaluate(()=>{location.hash='captain-requests';});await page.waitForTimeout(150);await settle();
  await page.locator('#page [data-action=creq-open]').locator('visible=true').first().click();await settle();
  await page.locator('#sheet [data-action=creq-confirm]').click();await page.waitForTimeout(500);await page.locator('#sheet').evaluate(s=>s.scrollTo(0,0));
  await page.locator('#sheet [data-action=creq-approve]').click();await page.waitForFunction(()=>/رصيد/.test(document.querySelector('#creq-error').textContent));await page.waitForTimeout(700);
  assert.equal(await page.locator('#creq-error').evaluate(x=>{const r=x.getBoundingClientRect(),on=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return Boolean(on&&(on===x||x.contains(on)));}),true,name+'the refusal of the server can be read');
  // A double press on «اعتماد» is one press: it asks for the confirmation, and does not give it.
  await page.locator('#sheet [data-action=creq-cancel-step]').click();mode.sent.length=0;
  await page.locator('#sheet [data-action=creq-confirm]').dblclick();await page.waitForTimeout(150);await settle();
  assert.ok(!mode.sent.includes('admin_decide_captain_payment_request'),name+'nothing was approved');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console problem seen browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
