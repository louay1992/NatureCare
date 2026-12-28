// What a list shows until its first answer (finding 57): grey rows in the place and at the height of its own, only when the answer
// takes longer than 150 ms, «…» for every count that is not known, and an error in their place when it fails.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,uuid,DESK,PHONE}=require('./console-live-harness.cjs');

const ROW='#page :is(tbody tr,.order-card,.record-cards>*,.cat-line,.list>.list-row)';
// The list and the call that fills it.
const LISTS=[['orders','admin_order_directory'],['stock','admin_inventory_warehouses'],['invoices','inventory_invoice_page'],['transfers','stock_transfer_page'],['teams','admin_team_directory'],
 ['staff','admin_user_directory'],['followups','admin_followups'],['decisions','admin_decisions'],['captain-requests','admin_captain_payment_requests'],['catalogue','admin_catalogue']];
const products=Array.from({length:30},(_,n)=>({id:uuid(3000+n),name:'منتج '+(n+1),status:'published',active:true,app_published:true,category_id:null,category:'عناية',sales_unit:'قطعة',price:50000+n,cost:30000,qty:20,available:20,tags:[],collections:[],issues:[],media:[]}));
/** The console on its home page, with the files of every section here: only the answers are slow. */
async function visit(t,size,options={}){
 const page=await open(t,'home',{size,options,setup:rows=>{
  window.replies={admin_catalogue:()=>({products:rows,collections:[],tags:[],rankings:{new_count:20,new_days:30,popular_count:20,popular_days:30}}),admin_availability_overview:()=>({schema:1,products:[],provinces:[]})};
  window.greys=0;addEventListener('animationstart',e=>{if(e.animationName==='wait-in')window.greys++;},true);
 },arg:products});
 await page.locator('#page .today-kpi,#page .attention-row').first().waitFor();
 await page.evaluate(()=>import('/console-parts.js').then(m=>m.bringAll()));
 return page;
}
const seen=async page=>{await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getComputedTiming().endTime<1e4).map(a=>a.finished.catch(()=>{}))));return page.evaluate(ROW=>{
 const rect=e=>{const r=e.getBoundingClientRect();return {top:Math.round(r.top+scrollY),height:Math.round(r.height)};},shown=e=>e.getClientRects().length>0;
 const greys=[...document.querySelectorAll('#page .wait-rows>i')].filter(shown),rows=(greys.length?greys:[...document.querySelectorAll(ROW)].filter(e=>shown(e)&&!e.closest('details:not([open])'))).slice(0,6).map(rect);
 // Above the list: the bars, the tabs and the search, by their place.
 const above=[...document.querySelectorAll('#page :is(h1,h2,[role=tab],.page-search,.team-chip,.orders-bar,.creq-stat,summary)')].filter(shown).map(e=>[(e.id||e.dataset.value||e.dataset.popover||e.className||e.tagName)+'',Math.round(e.getBoundingClientRect().top+scrollY)]);
 return {grey:!!document.querySelector('#page .wait-rows'),visible:[...document.querySelectorAll('#page .wait-rows')].some(e=>shown(e)&&+getComputedStyle(e).opacity>0),rows,above:above.filter(([what],i)=>above.findIndex(x=>x[0]===what)===i&&!above.some((x,j)=>j>i&&x[0]===what)),
  // Those two are known from what the console reads when it opens.
  counts:[...document.querySelectorAll('#page :is([role=tab] b,.team-chip b,.creq-stat strong,.rank-option b)')].filter(e=>shown(e)&&!e.closest('[data-value=memberships],[data-value=categories]')).map(e=>e.textContent.trim())};
},ROW);};

describe('until a list has its first answer',{concurrency:3},()=>{
for(const [name,size] of [['phone',PHONE],['desk',DESK]])test('grey rows stand where the rows will be, and nothing moves when they come: '+name,async t=>{
 const page=await visit(t,size),moved=[],wrong=[];
 for(const [route,call] of LISTS){
  await page.evaluate(()=>{location.hash='home';});await page.waitForTimeout(80);
  await page.evaluate(call=>{window.held={[call]:new Promise(go=>{window.go=go;})};window.replies[call]&&(window.kept=window.replies[call],window.replies[call]=args=>new Promise(go=>{window.go=()=>go(window.kept(args));}));},call);
  await page.evaluate(to=>{location.hash=to;},route);
  await page.waitForFunction(()=>[...document.querySelectorAll('#page .wait-rows')].some(e=>e.getClientRects().length&&+getComputedStyle(e).opacity===1),null,{timeout:5000}).catch(()=>{});
  const before=await seen(page);
  if(!before.visible){wrong.push(route+': no grey rows');await page.evaluate(()=>window.go());continue;}
  if(before.counts.includes('0'))wrong.push(route+': a count that is not known says 0 ('+before.counts.join(' ')+')');
  await page.evaluate(call=>{window.go();if(window.kept){window.replies[call]=window.kept;window.kept=null;}},call);
  if(!await page.waitForFunction(ROW=>!document.querySelector('#page .wait-rows')&&[...document.querySelectorAll(ROW)].some(e=>e.getClientRects().length),ROW,{timeout:4000}).catch(()=>null)){wrong.push(route+': no row came: '+(await page.locator('#page').innerText()).slice(0,200));continue;}
  const after=await seen(page);
  if(Math.abs(before.rows[0].top-after.rows[0].top)>4)moved.push(`${route}: the first row ${before.rows[0].top} → ${after.rows[0].top}`);
  // The rows of one list differ a little among themselves: the grey ones are as tall as most.
  const usual=after.rows.map(r=>r.height).sort((a,b)=>a-b)[after.rows.length-1>>1];
  if(Math.abs(before.rows[0].height-usual)>Math.max(6,usual*.1))moved.push(`${route}: the height of a row ${before.rows[0].height} → ${usual}`);
  for(const [what,top] of before.above){const now=after.above.find(x=>x[0]===what);if(now&&Math.abs(now[1]-top)>3)moved.push(`${route}: ${what} ${top} → ${now[1]}`);}
 }
 assert.deepEqual(wrong,[]);assert.deepEqual(moved,[]);
});

test('an answer that comes quickly shows no grey rows at all, and a repaint while waiting keeps them',async t=>{
 const page=await visit(t,PHONE);
 await page.evaluate(()=>{window.serverDelay=40;window.greys=0;});
 for(const [route] of LISTS){await page.evaluate(to=>{location.hash=to;},route);await page.waitForFunction(()=>!document.querySelector('#page .wait-rows'));}
 assert.equal(await page.evaluate(()=>window.greys),0);
 // A slow answer, and the console draws the section again meanwhile: the grey rows stay, without a second wait.
 const slow=await visit(t,PHONE);
 await slow.evaluate(()=>{window.serverDelay=4000;location.hash='transfers';});
 await slow.waitForFunction(()=>{const e=document.querySelector('#page .wait-rows');return e&&+getComputedStyle(e).opacity===1;});
 const least=await slow.evaluate(async()=>{let least=1,draws=0;const seen=new MutationObserver(()=>draws++);seen.observe(document.querySelector('#page'),{childList:true,subtree:true});
  document.querySelector('.topbar [data-action=refresh]').click();
  for(const end=performance.now()+400;performance.now()<end;){await new Promise(requestAnimationFrame);const e=document.querySelector('#page .wait-rows');least=Math.min(least,e?+getComputedStyle(e).opacity:0);}
  return {least,draws};});
 assert.ok(least.draws>0,'the section was drawn again');assert.equal(least.least,1);
});

test('a refresh that finds grey rows says no number until the rows are there, and then says it once',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await visit(t,size),wrong=[];
  // The accounts for training have a server of their own. Without an answer the teams say a fault, and a fault takes the place of the number.
  await page.route('**/api/training',r=>r.fulfill({json:{users:[],accounts:[],teams:[]}}));
  await page.evaluate(()=>{window.said=[];new MutationObserver(l=>{for(const r of l){const p=(r.target.nodeType===1?r.target:r.target.parentElement)?.closest?.('[data-result-said]');if(p?.textContent)window.said.push(p.textContent);}}).observe(document.body,{subtree:true,childList:true,characterData:true});});
  for(const [route,call] of LISTS){
   // Every reading of this list waits, not the first alone.
   await page.evaluate(call=>{window.said=[];const gate=new Promise(go=>{window.go=go;});window.held=new Proxy({},{get:(_,name)=>name===call?gate:undefined,deleteProperty:()=>true});},call);
   await page.evaluate(to=>{location.hash='home';location.hash=to;},route);
   await page.locator('#page .wait-rows').first().waitFor();
   await page.evaluate(()=>document.querySelector('.topbar [data-action=refresh]').click());await page.waitForTimeout(1400);
   const early=await page.evaluate(()=>[document.querySelectorAll('#page .wait-rows').length,window.said,[...document.querySelectorAll('#page [data-result]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.result)]);
   if(!early[0]||early[1].length||early[2].length)wrong.push(route+' while it waits: '+JSON.stringify(early));
   await page.evaluate(()=>{window.held={};window.go();});
   await page.waitForFunction(()=>window.said.length,null,{timeout:5000}).catch(()=>{});await page.waitForTimeout(600);
   const said=await page.evaluate(()=>window.said);
   if(said.length!==1)wrong.push(route+': '+JSON.stringify(said));
  }
  assert.deepEqual(wrong,[]);
 }
});

test('a list that could not be read says so in the place of its grey rows, with a way to read it again',async t=>{
 for(const size of [PHONE,DESK]){
  const page=await visit(t,size);
  for(const [route,call] of LISTS){
   await page.evaluate(call=>{window.replies[call]=()=>new Promise((_,no)=>setTimeout(()=>no(new Error('statement timeout')),500));},call);
   await page.evaluate(to=>{location.hash='home';location.hash=to;},route);
   await page.locator('#page .wait-rows').first().waitFor();
   await page.waitForFunction(()=>!document.querySelector('#page .wait-rows'));
   assert.ok(await page.locator('#page [role=alert]:visible').count(),route+': the failure is said');
   assert.ok(await page.locator('#page').getByRole('button',{name:'إعادة المحاولة'}).first().isVisible(),route);
   assert.ok(!(await seen(page)).counts.includes('…'),route+': what could not be read is not on its way');
  }
 }
});
});
