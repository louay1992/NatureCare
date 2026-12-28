// Every section of the console and its main windows, read by axe-core (MPL-2.0) on a phone (390 px) and a desktop (1440 px),
// light («modern», the usual style) and dark: names, roles, contrast, the order of the headings. The console runs on the repository's own database with
// made-up rows (scripts/invest-preview.cjs), so the sections hold what a person sees and not only their empty states.
// What needs a decision about the design stands in ALLOWED with its reason; anything else fails, and so does an allowance that
// nothing needs any more. A11Y_PART=phone or desktop runs one width.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {launchChromium}=require('./browser-launch.cjs');
const AXE=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');

// rule: [[where the element is (a selector it matches or stands in), why, the width it is needed at], …].
const ALLOWED={
 // The number of a row is 16 px high because the rest of the row opens the record. The same three ways to reach her stand in
 // the record at 34 px and more, and on a touch screen the number takes 42 px (console-customer.css).
 'target-size':[['.contact-open','the figures alone take the pointer in a row that opens the record; the record has the same buttons, larger','desktop']],
 // The drawn phone of the product editor: its second card is faint on purpose, a shape for what follows in the app.
 'color-contrast':[['.phone-card.ghost','a drawing of the next card, and the first says the same words in full','desktop']],
};

const VIEWS=[['phone','modern'],['phone','dark'],['desktop','modern'],['desktop','dark']].filter(([w])=>!process.env.A11Y_PART||w===process.env.A11Y_PART);
const SIZES={phone:{viewport:{width:390,height:844},isMobile:true,hasTouch:true},desktop:{viewport:{width:1440,height:900}}};
// The main windows: where each one is, what is pressed on the way to it, what is open then, and the one width that has it.
const act=(action,value='')=>`#page [data-action="${action}"]${value&&`[data-value^="${value}"]`}`;
const SHEET='#sheet',CLUB='.club-drawer';
const WINDOWS=[
 ['the search','home',['.command-trigger'],'#command'],
 ['the appearance','home',['.nc-theme-trigger'],SHEET],
 ['the notifications','home',['.topbar [data-action=notifications]'],SHEET],
 ['the account','home',['.topbar [data-action=profile]'],SHEET,'desktop'],
 ['«المزيد»','home',['.tab-more'],'.sidebar','phone'],
 ['an order','orders',['#page :is(.order-card,[data-row-order] [data-action=order])'],SHEET],
 ['a new order','orders',[act('order-new')],SHEET],
 ['the filters of the orders','orders',['#page details.popover:has([data-order-filter]) > summary'],'details.popover[open]','phone'],
 ['the exchanges','orders',[act('exchanges')],'#exchange-desk'],
 ['the area','coverage',[act('new-area')],SHEET],
 ['the express hours','coverage',[act('express-panel')],'.ex-dialog'],
 ['a product','catalogue',['#page [role=tab]',act('edit','product')],SHEET],
 ['a warehouse','stock',[act('edit','warehouse')],SHEET],
 ['an invoice','invoices',[act('invoice-new')],SHEET],
 ['a transfer','transfers',[act('transfer-new')],SHEET],
 ['a team','teams',[act('edit','team')],SHEET],
 ['the account of a captain','finance',[act('finance-captain')],SHEET],
 ['a payment','finance',[act('edit','payment')],SHEET,'desktop'],
 ['a voucher','points',['#page .club-hero .button.primary'],CLUB],
 ['an invitation','staff',['#page [role=tab]',act('users-invite-admin')],SHEET],
 ['the settings of the checkout','settings',[act('edit','checkout')],SHEET],
];
// The parts of a section: every tab is looked at too.
const TABS='#page :is([role=tab],.club-tab,[data-action=supply-tab],[data-action=pf-tab])';

(async()=>{
 const server=await require('../scripts/invest-preview.cjs').start({log:false});
 // The first administrator is the system's owner too, so the owner's own sections open.
 await server.exclusive(async()=>{await server.superuser();await server.db.query('insert into subscription_owners(user_id,active) values($1,true) on conflict do nothing',[server.world.uid('admin')]);});
 const browser=await launchChromium({args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 const base=server.addresses.console,found=[],used=new Set();
 try{
  await Promise.all(VIEWS.map(async([width,theme])=>{
   const context=await browser.newContext({...SIZES[width],locale:'ar',serviceWorkers:'block',reducedMotion:'reduce'});
   await context.addInitScript(style=>{
    // The account's own appearance is read once it is known who signed in: every account of this browser gets this one.
    const read=Storage.prototype.getItem;Storage.prototype.getItem=function(key){return String(key).startsWith('naturecare-console-appearance:')?JSON.stringify({style}):read.call(this,key);};
   },theme);
   const page=await context.newPage(),faults=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>faults.push(e.message));
   let flying=0,quiet=Date.now(),hold=null;
   const counted=q=>!q.url().includes('/functions/v1/')&&!q.isNavigationRequest();
   page.on('request',q=>{if(counted(q))flying++;});for(const end of ['requestfinished','requestfailed'])page.on(end,q=>{if(counted(q)){flying--;quiet=Date.now();}});
   await page.route('**/rest/v1/**',async route=>{if(hold)await hold;await route.continue().catch(()=>{});});
   const settle=async()=>{
    const waits=()=>page.evaluate(()=>[...document.querySelectorAll('#page [class*=skeleton],#page .wait-rows,#page [aria-busy=true],dialog[open] [class*=skeleton],dialog[open] [aria-busy=true]')].some(e=>e.getClientRects().length));
    for(const until=Date.now()+15000;Date.now()<until&&(flying>0||Date.now()-quiet<300||await waits());)await page.waitForTimeout(50);
    await page.waitForTimeout(150);
   };
   const at=width+' '+theme;
   const look=async(where,scope)=>{
    const result=await page.evaluate(async([scope,allowed])=>{
     const inside=(rule,node)=>(allowed[rule]||[]).map(([selector])=>selector).find(selector=>node.element?.closest(selector));
     const {violations}=await window.axe.run(scope||document,{elementRef:true,resultTypes:['violations'],runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']});
     return violations.map(v=>({rule:v.id,help:v.help,nodes:v.nodes.map(n=>({allowed:inside(v.id,n),target:n.target.join(' '),html:n.html.slice(0,220),why:(n.any[0]||n.all[0]||n.none[0])?.message?.slice(0,200)||''}))}));
    },[scope,ALLOWED]);
    for(const {rule,help,nodes} of result)for(const node of nodes){
     if(node.allowed){used.add(rule+' @ '+node.allowed);continue;}
     found.push({at,where,rule,help,...node});
    }
   };
   await page.goto(base);await page.locator('form input').first().waitFor();await page.evaluate(AXE);await look('the way in');
   await page.locator('form input').nth(0).fill('admin@example.test');await page.locator('form input').nth(1).fill(server.password);
   await page.locator('form button[type=submit]').first().click();await page.waitForSelector('#page>*',{timeout:30000});await settle();
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.ncStyle),theme,'the theme of this part');
   const sections=await page.evaluate(()=>[...new Set([...document.querySelectorAll('.nav-item')].flatMap(a=>a.dataset.routes.split(' ')))]);
   assert.ok(sections.length>=41,'the owner has every section ('+sections.length+')');
   const go=async route=>{await page.evaluate(to=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();location.hash=to;},route);};
   const only=process.env.ONLY?.split(',');
   for(const route of sections.filter(r=>!only||only.includes(r))){
    // While its answers are held back the section already says what it is.
    let free;hold=new Promise(r=>{free=r;});await go(route);
    await page.waitForFunction(()=>[...document.querySelectorAll('#page h1')].filter(e=>e.textContent.trim()).length===1,null,{timeout:3000,polling:50}).catch(()=>{});
    const waiting=await page.evaluate(()=>[...document.querySelectorAll('#page h1')].filter(e=>e.textContent.trim()).length);
    if(waiting!==1)found.push({at,where:route+' while it loads',rule:'one-h1',help:'one heading of the first level from the first moment',target:'#page',html:waiting+' h1',why:''});
    hold=null;free();await settle();await look(route);
    const tabs=page.locator(TABS).locator('visible=true');
    for(let i=1;i<await tabs.count();i++){await tabs.nth(i).click();await settle();await look(route+', part '+(i+1));}
   }
   for(const [name,route,steps,open,one] of WINDOWS){
    if(one&&one!==width||only&&!only.includes(name))continue;
    try{
    await go(route);await settle();
    for(const step of steps){await page.locator(step).locator('visible=true').first().click();await settle();}
    await page.locator(open[0]==='#'?open+'[open]':open).first().waitFor();await look(name,open);}
    catch(e){found.push({at,where:name,rule:'window',help:String(e.message).slice(0,300),target:open,html:'',why:''});}
    await page.keyboard.press('Escape');await page.waitForTimeout(100);
   }
   for(const fault of faults)found.push({at,where:'the page',rule:'error',help:fault,target:'',html:'',why:''});
   await context.close();
  }));
 }finally{await browser.close();await server.close();}
 const lines=new Map();
 for(const f of found){const key=[f.rule,f.where,f.target].join(' · ');lines.set(key,{...f,at:[...(lines.get(key)?.at||[]),f.at]});}
 if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify([...lines.values()],null,1));
 // An allowance that nothing at its width needed is taken off the list.
 if(!process.env.ONLY)for(const [rule,places] of Object.entries(ALLOWED))for(const [selector,,width] of places)if(VIEWS.some(([w])=>w===width)&&!used.has(rule+' @ '+selector))lines.set(rule+selector,{rule,where:'ALLOWED',at:['every view'],target:selector,why:'nothing needs this allowance any more'});
 assert.deepEqual([...lines.values()].map(f=>`${f.rule} @ ${f.where} (${f.at.join(', ')}): ${f.target} — ${f.why||f.help}`),[],'nothing new');
 console.log('console accessibility browser: every section and its main windows');
})().catch(error=>{console.error(error);process.exit(1);});
