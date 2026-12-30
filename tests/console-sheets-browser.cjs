// The sheets of a phone under a finger (console-sheets.js, plans/038 and 039): they follow it, close by the speed of the pull,
// give way upwards, are caught on their way, ask before typed text goes, and the filters leave the way they came.
const test=require('node:test'),assert=require('node:assert/strict');
const {open,PHONE}=require('./console-live-harness.cjs');
const FILTERS='.popover[data-popover=filters]',PANEL=FILTERS+'>.popover-panel',MORE='#sidebar',MENU='.tabbar [data-action=menu]';

/** A finger: down(x,y), move(y) by steps with their time, rest(ms), up(). Real touches, through the browser. Each carries the
 *  time it is meant to have: on a busy machine the steps arrive late, and a quick pull would otherwise be read as a slow one. */
async function finger(page){
 const cdp=await page.context().newCDPSession(page);let x=0,y=0,clock=0;
 const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points,timestamp:clock/1000});
 return {
  down:async(a,b)=>{x=a;y=b;clock=Math.max(clock,Date.now());await send('touchStart',[{x,y}]);},
  move:async(to,ms=200)=>{const from=y,steps=Math.max(1,Math.round(ms/16)),t=Date.now(),began=clock;for(let i=1;i<=steps;i++){y=from+(to-from)*i/steps;clock=began+ms*i/steps;await send('touchMove',[{x,y}]);const left=t+ms*i/steps-Date.now();if(left>0)await page.waitForTimeout(left);}},
  rest:async ms=>{await page.waitForTimeout(ms);clock+=ms;},
  up:()=>send('touchEnd',[]),
 };
}
const top=(page,sel)=>page.locator(sel).evaluate(n=>n.getBoundingClientRect().top);
const still=async(page,sel)=>{let was=NaN;for(let i=0;i<80;i++){const now=await top(page,sel);if(now===was)return now;was=now;await page.waitForTimeout(60);}throw Error('never rests');};
const head=async(page,sel)=>{const b=await page.locator(sel).boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
const near=(a,b,by,what)=>assert.ok(Math.abs(a-b)<=by,`${what}: ${a} and ${b}`);
const openFilters=async page=>{await page.locator(FILTERS+'>summary').click();await page.locator(PANEL).waitFor();return still(page,PANEL);};

test('the filters follow the finger one to one, come back from a short pull and leave by a long one',async t=>{
 const page=await open(t,'orders',{size:PHONE}),f=await finger(page),rest=await openFilters(page),at=await head(page,PANEL+' .popover-sheet-head b');
 await f.down(...at);await f.move(at[1]+30,100);await page.waitForTimeout(50);const slack=await top(page,PANEL)-rest;await f.move(at[1]+90,150);await page.waitForTimeout(50);
 assert.ok(slack>8&&slack<=30,'it starts with it: '+slack);near(await top(page,PANEL)-rest,60+slack,1,'the sheet under the finger');
 const shade=await page.locator(FILTERS+'>summary').evaluate(n=>Number(getComputedStyle(n,'::before').opacity));
 assert.ok(shade<.98&&shade>.5,'the shade goes with it: '+shade);
 await f.rest(120);await f.up();
 near(await still(page,PANEL),rest,1,'home again');
 assert.equal(await page.locator(FILTERS).evaluate(n=>n.open),true);
 await f.down(...at);await f.move(780,300);await f.up();
 await page.waitForFunction(s=>!document.querySelector(s).open,FILTERS);
});
test('a short quick pull closes, a pull up gives way and comes back',async t=>{
 const page=await open(t,'orders',{size:PHONE}),f=await finger(page),rest=await openFilters(page),at=await head(page,PANEL+' .popover-sheet-head b');
 await f.down(...at);await f.move(at[1]-200,200);const up=rest-await top(page,PANEL);
 assert.ok(up>8&&up<80,'it gives way less than the finger goes: '+up);
 const under=await page.locator(PANEL).evaluate(n=>[getComputedStyle(n).boxShadow,getComputedStyle(n).backgroundColor]);
 assert.ok(under[0].includes(under[1]+' 0px '),'its own colour goes on under it: '+under);
 await f.rest(120);await f.up();near(await still(page,PANEL),rest,1,'home again');
 assert.equal(await page.locator(PANEL).evaluate(n=>n.style.boxShadow),'');
 await f.down(...at);await f.move(at[1]+130,48);await f.up();
 await page.waitForFunction(s=>!document.querySelector(s).open,FILTERS);
});
test('what is under the head scrolls and never closes the sheet',async t=>{
 const page=await open(t,'orders',{size:{width:390,height:560}}),f=await finger(page);await openFilters(page);const rest=await top(page,PANEL);
 await page.locator(PANEL).evaluate(n=>{const far=document.createElement('div');far.style.height='600px';n.append(far);});
 const y=420;await f.down(195,y);await f.move(y-150,200);await f.up();await page.waitForTimeout(200);
 assert.ok(await page.locator(PANEL).evaluate(n=>n.scrollTop)>40,'it scrolled');
 await f.down(195,y-150);await f.move(y+80,60);await f.up();await page.waitForTimeout(400);
 assert.equal(await page.locator(FILTERS).evaluate(n=>n.open),true);near(await top(page,PANEL),rest,1,'in its place');
});
test('«المزيد» is caught while it leaves and comes back with the finger',async t=>{
 const page=await open(t,'orders',{size:PHONE}),f=await finger(page);
 await page.locator(MENU).click();const rest=await still(page,MORE),grip=await head(page,MORE+' .sheet-grip');
 await f.down(...grip);await f.move(grip[1]+260,90);
 // Caught at the very moment it is seen half way out, as a finger would: a touch from here would come some frames later.
 const caught=page.evaluate(async rest=>{
  const s=document.querySelector('#sidebar'),grip=s.querySelector('.sheet-grip'),at=()=>s.getBoundingClientRect().top;
  const send=(type,y)=>grip.dispatchEvent(new PointerEvent(type,{pointerId:77,isPrimary:true,pointerType:'touch',bubbles:true,cancelable:true,clientX:195,clientY:y}));
  await new Promise(r=>document.addEventListener('pointerup',r,{once:true}));let was=at();
  for(;;){await new Promise(requestAnimationFrame);if(at()>was+20)break;}
  const y=at()+12;send('pointerdown',y);const start=at(),list=[];
  for(let i=0;i<8;i++){await new Promise(requestAnimationFrame);list.push(at());}
  send('pointermove',y-40);const moved=at();await new Promise(r=>setTimeout(r,120));send('pointerup',y-40);
  await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
  return {rest,start,list,moved};
 },rest);
 await f.up();const c=await caught;
 assert.ok(c.start>rest+100&&c.start<844,'on its way: '+JSON.stringify(c));assert.ok(c.list.every(y=>Math.abs(y-c.start)<=1),'it stands under the finger: '+JSON.stringify(c));
 near(c.start-c.moved,40,1,'and goes with it');
 if(c.moved<rest+(844-rest)*.45)near(await still(page,MORE),rest,1,'open again');
 else{await page.waitForFunction(()=>!document.querySelector('.workspace.menu-open'));await page.locator(MENU).click();near(await still(page,MORE),rest,1,'opened again');}
 assert.equal(await page.locator('.workspace.menu-open').count(),1);
 // Pulled from the name beside its bar: the press that ends the pull opens nothing.
 const name=await head(page,MORE+' .brand');await f.down(...name);await f.move(820,150);await f.up();
 await page.waitForFunction(()=>!document.querySelector('.workspace.menu-open'));
 assert.equal(new URL(page.url()).hash,'#orders');
 // And it opens again from its button, in its place.
 await page.locator(MENU).click();near(await still(page,MORE),rest,1,'opened again');
});
test('a form with typed text stays and asks; an untouched one leaves',async t=>{
 const page=await open(t,'orders',{size:PHONE}),f=await finger(page);
 await page.locator('.tabbar').waitFor();await page.evaluate(()=>location.hash='teams');await page.locator('[data-action=edit][data-value^="team"]').first().click();
 const sheet='#sheet[open]';await page.locator(sheet+' form').waitFor();const rest=await still(page,sheet),at=[240,rest+14];
 await f.down(...at);await f.move(at[1]+520,200);await f.up();await page.locator(sheet).waitFor({state:'detached'}).catch(()=>{});
 assert.equal(await page.locator(sheet).count(),0);
 await page.locator('[data-action=edit][data-value^="team"]').first().click();await page.locator(sheet+' form').waitFor();near(await still(page,sheet),rest,1,'the same sheet rises again');
 await page.locator(sheet+' [name=name]').fill('فريق الربيع');
 await f.down(...at);await f.move(at[1]+520,200);await f.up();
 await page.locator('dialog[open]:not(#sheet)').waitFor();near(await still(page,sheet),rest,1,'it stays while it asks');
 assert.equal(await page.locator(sheet+' [name=name]').inputValue(),'فريق الربيع');
});
test('the filters leave the way they came in .2 s, and a press behind them counts meanwhile',async t=>{
 const page=await open(t,'orders',{size:PHONE});await openFilters(page);
 const seen=await page.evaluate(async([FILTERS,PANEL])=>{
  const d=document.querySelector(FILTERS),panel=document.querySelector(PANEL),rest=panel.getBoundingClientRect().top,from=performance.now(),list=[];
  d.querySelector('[data-action=popover-close]').click();
  let behind=null;
  while(performance.now()-from<420){await new Promise(requestAnimationFrame);const shown=panel.checkVisibility({contentVisibilityAuto:true});list.push([performance.now()-from,shown?panel.getBoundingClientRect().top-rest:null]);if(!behind&&list.length>1){const hit=document.elementFromPoint(195,200);behind=[hit!==d.querySelector('summary')&&!panel.contains(hit),shown];}}
  return {list,behind};
 },[FILTERS,PANEL]);
 const moving=seen.list.filter(([,y])=>y>0);
 assert.ok(moving.length>=3&&moving.every(([,y],i)=>!i||y>=moving[i-1][1]),'it goes down: '+JSON.stringify(seen.list.slice(0,8)));
 assert.deepEqual(seen.behind,[true,true],'what is behind answers while it is seen');
 const gone=seen.list.find(([,y])=>y===null);assert.ok(gone&&gone[0]<330,'gone in time: '+gone);
});
test('with reduced motion the sheet stands or is gone, and still follows the finger',async t=>{
 const page=await open(t,'orders',{size:PHONE,options:{reducedMotion:'reduce'}}),f=await finger(page);
 await page.locator(FILTERS+'>summary').click();const rest=await top(page,PANEL),at=await head(page,PANEL+' .popover-sheet-head b');near(await still(page,PANEL),rest,0,'there at once');
 await f.down(...at);await f.move(at[1]+100,200);assert.ok(await top(page,PANEL)>rest+60);
 await f.rest(120);await f.up();await page.waitForTimeout(34);near(await top(page,PANEL),rest,1,'back at once');
 await f.down(...at);await f.move(780,200);await f.up();await page.waitForTimeout(50);assert.equal(await page.locator(FILTERS).evaluate(n=>n.open),false);
});
test('on a desktop the same head pulls nothing',async t=>{
 const page=await open(t,'orders');await page.locator(FILTERS+'>summary').click();const rest=await top(page,PANEL);
 const b=await page.locator(PANEL).boundingBox();await page.mouse.move(b.x+20,b.y+8);await page.mouse.down();await page.mouse.move(b.x+20,b.y+90,{steps:6});
 near(await top(page,PANEL),rest,0,'it stays');await page.mouse.up();
});
test('the Back gesture closes a sheet and stays in the section, where the browser lends it',async t=>{
 // Escape and the Back gesture of Android reach the same CloseWatcher; here it is asked itself.
 const page=await open(t,'orders',{size:PHONE,setup:()=>{window.watchers=[];if(window.CloseWatcher)window.CloseWatcher=class extends window.CloseWatcher{constructor(){super();window.watchers.push(this);}};}});
 const back=()=>page.evaluate(()=>window.watchers.at(-1).requestClose());
 await openFilters(page);await back();await page.waitForFunction(s=>!document.querySelector(s).open,FILTERS);
 await page.locator(MENU).click();await page.locator('.workspace.menu-open').waitFor();await back();await page.waitForFunction(()=>!document.querySelector('.workspace.menu-open'));
 assert.equal(new URL(page.url()).hash,'#orders');
 await page.locator(MENU).click();await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.workspace.menu-open'));
});
test('a sheet that stays open while the list behind it is drawn again does not rise again',async t=>{
 const page=await open(t,'orders',{size:PHONE}),STATUS='.popover[data-popover=status]';
 await page.locator(STATUS+'>summary').click();const rest=await still(page,STATUS+'>.popover-panel');
 const tops=await page.evaluate(async sel=>{const out=[],from=performance.now();document.querySelectorAll(sel+' .facet-row')[1].click();while(performance.now()-from<500){await new Promise(requestAnimationFrame);const p=document.querySelector(sel+'[open]>.popover-panel');out.push(p?Math.round(p.getBoundingClientRect().bottom):null);}return out;},STATUS);
 assert.ok(tops.every(y=>y===PHONE.height),rest+': '+tops);
 await page.locator(STATUS+' [data-action=popover-close]').click();await page.waitForTimeout(300);
 const again=await page.evaluate(async sel=>{const out=[];document.querySelector(sel+'>summary').click();for(let i=0;i<12;i++){await new Promise(requestAnimationFrame);out.push(document.querySelector(sel+'>.popover-panel').getBoundingClientRect().top);}return out;},STATUS);
 assert.ok(new Set(again.map(Math.round)).size>3,'the next time it rises: '+again);
});
