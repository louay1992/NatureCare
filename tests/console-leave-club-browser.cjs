// What is typed in the forms that stand on a page of NatureCare Plus (the levels, the validity of the points): another
// section of the club asks first, a save of one form leaves the text of the others, and closing the page warns.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const tiers=[1,2,3].map(id=>({id,title:'مستوى '+id,threshold:(id-1)*100,benefits:''}));

const claims=[1,2].map(n=>({id:'claim'+n,request_no:n,reward_name:'علبة هدايا',marketer:'سارة',recipient_name:'',state:'pending',stage:'pending',kind:'gift',cost:100,revision:0,address:'',created_at:'2026-12-20T10:00:00Z'}));

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  mode.answers.admin_marketer_programme={club_schema:1,claims,tiers,campaigns:[],collections:[],voucher_schema:1,voucher_metrics:{},vouchers:[],settings:{level_days:30,validity_days:null}};
  mode.answers.admin_design_studio={edit:true,approve:true,campaigns:[],samples:[],offers:[]};
  const confirm=page.locator('#confirm'),asked=()=>confirm.evaluate(d=>d.open);
  const answer=async text=>{await confirm.getByText('مغادرة التعديل؟').waitFor({timeout:3000});await confirm.getByRole('button',{name:text,exact:true}).click();await page.waitForTimeout(80);};
  const warns=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
  const section=id=>page.evaluate(s=>document.querySelector('[data-club-section="'+s+'"]').click(),id);
  await page.evaluate(()=>{location.hash='points';});await page.waitForTimeout(150);await settle();
  await section('tiers');
  const level=i=>page.locator('form[data-programme-form=tier]').nth(i),title=i=>level(i).locator('[name=title]');
  await title(0).waitFor();

  // Nothing typed: the sections change at once.
  await section('campaigns');assert.equal(await asked(),false);await section('tiers');await title(0).waitFor();

  await title(0).fill('زهرة أولى');await title(1).fill('زهرة ثانية');
  assert.equal(await warns(),true,name+'closing the page warns');
  await section('store');await page.waitForTimeout(150);
  assert.equal(await asked(),true,name+'another section of the club asks first');await answer('متابعة التعديل');
  assert.deepEqual([await title(0).inputValue(),await title(1).inputValue()],['زهرة أولى','زهرة ثانية'],name+'and a no keeps the text');

  // One level is saved: the page is drawn again, and what is typed in the other stays.
  mode.sent.length=0;await level(1).locator('button[type=submit]').click();await page.waitForTimeout(200);await settle();
  assert.ok(mode.sent.some(n=>n.endsWith('/marketer_club_tiers'))&&mode.sent.includes('admin_marketer_programme'),name+'saved, then read again');
  assert.deepEqual([await title(0).inputValue(),await title(1).inputValue()],['زهرة أولى','مستوى 2'],name+'the other level keeps its text');
  assert.equal(await warns(),true,name+'and is still unsaved');
  await level(0).locator('button[type=submit]').click();await page.waitForTimeout(200);await settle();
  assert.equal(await warns(),false,name+'all saved: nothing is asked');
  await section('store');assert.equal(await asked(),false);await section('tiers');await title(0).fill('زهرة');
  await section('campaigns');await answer('مغادرة دون حفظ');await title(0).waitFor({state:'detached'});assert.equal(await warns(),false,name+'a yes goes on in the same press');

  // Its side panel: Escape again and again closes a window by force in Chrome; the typed text comes back with it.
  await section('store');const panel=page.locator('.club-drawer'),offer=panel.locator('[name=name]');
  await page.locator('[data-club-act=new-offer]').locator('visible=true').first().click();await offer.fill('عرض الشتاء');
  for(let i=0;i<9;i++){await page.keyboard.press('Escape');await page.waitForTimeout(250);assert.equal(await panel.evaluate(d=>d.open),true,name+'Escape '+(i+1)+': the panel stays');}
  assert.equal(await offer.inputValue(),'عرض الشتاء');
  const question=page.locator('.club-confirm');if(!await question.evaluate(d=>d.open))await panel.locator('[data-club-close]').first().click();
  await question.locator('[data-answer=yes]').click();await panel.waitFor({state:'hidden'});assert.equal(await warns(),false);

  // A prize request: its panel closes when another one opens. What was typed waits in it, and closing the page warns.
  await section('claims');const open1=async n=>page.locator('[data-club-act=toggle-claim][data-id=claim'+n+']').click(),address=n=>page.locator('form[data-claim=claim'+n+'] [name=recipient_address]');
  await open1(1);await address(1).fill('المزة، شارع 7');await open1(2);await address(2).waitFor();assert.equal(await address(1).count(),0);
  assert.equal(await warns(),true,name+'a closed request with typed text');
  await open1(1);assert.equal(await address(1).inputValue(),'المزة، شارع 7',name+'the text is back with its request');
  await section('store');await answer('مغادرة دون حفظ');await panel.waitFor({state:'attached'});assert.equal(await warns(),false,name+'left on purpose');
  await section('claims');if(!await address(1).count())await open1(1);assert.equal(await address(1).inputValue(),'',name+'and gone');

  // The design studio keeps its draft while the page is open: another section asks nothing, closing the page warns.
  await section('design-studio');const design=page.locator('.ds form [name=title]');await design.waitFor();assert.equal(await warns(),false);
  await design.fill('عناية المساء');assert.equal(await warns(),true,name+'an unsaved design');
  await section('campaigns');assert.equal(await asked(),false);await section('design-studio');assert.equal(await design.inputValue(),'عناية المساء',name+'the draft is still there');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console leave club browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
