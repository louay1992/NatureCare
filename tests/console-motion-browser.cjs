// The console's small motion (docs/motion-map.ar.md, plans/040 to 043): what arrives once, what is still, what leaves the
// way it came, and what a refresh says. The sheets under a finger have a journey of their own (console-sheets-browser.cjs).
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

/** Every animation and transition that starts is written down (a busy machine draws few frames of them), and
    `extra` sets the server up. */
const watching=(extra='')=>`(()=>{window.started=[];window.ran=[];document.addEventListener('animationstart',e=>window.started.push(e.animationName),true);
 document.addEventListener('transitionrun',e=>window.ran.push([e.target.className||e.target.tagName,e.propertyName,document.getAnimations().find(a=>a.transitionProperty===e.propertyName&&a.effect.target===e.target)?.effect.getTiming().duration]),true);${extra}})()`;
const ran=(page,cls)=>page.evaluate(cls=>window.ran.splice(0).filter(([c])=>c.includes(cls)).map(([,...x])=>x.join(' ')).sort(),cls);
const started=(page,...names)=>page.evaluate(names=>window.started.filter(n=>names.includes(n)).length,names);
const refresh=page=>page.locator('.topbar [data-action=refresh]').click();
const boxes=(page,sel)=>page.locator(sel).evaluateAll(l=>l.map(n=>Math.round(n.getBoundingClientRect().top*10)/10));
const goods=`const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const product=(n,x)=>({id:id(n),name:(n%2?'كريم ':'زيت ')+n,category_id:id(50),category:'العناية بالبشرة',price:2500,price_usd:null,cost:1000,cost_usd:null,manual_prices:true,marketer_profit_cap:20,max_order_qty:null,marketer_points:0,supervisor_points:0,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-12-01T08:00:00Z',created_at:'2026-11-01T08:00:00Z',media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:100,reserved:0},sold_30d:0,published_at:null,fresh:false,popular_rank:null,...x});
 window.replies={admin_catalogue:()=>({products:Array.from({length:30},(_,i)=>product(i+1)),collections:[],tags:[],rankings:null,price_guidance:{},marketer_tiers:{enabled:false,product_ids:[]}})};`;
const catalogue=async(t,size=DESK,options)=>{const page=await open(t,'catalogue',{size,options,setup:watching(goods)});await page.locator(size.width>760?'#page tr.product-row':'#page .cat-line').first().waitFor();await page.waitForTimeout(300);
 // The rows under the screen have a usual height until they are laid out (layRest() in console-app.js).
 await page.locator('#page:not([data-from-top])').waitFor();return page;};

describe('the motion of the console',{concurrency:2},()=>{
test('the charts of the home page are drawn once, and its numbers never count up',async t=>{
 const drawn=['work-home-line-enter','nc-area-enter','nc-split-enter'];
 const page=await open(t,'home',{setup:watching(`new MutationObserver(()=>{if(document.querySelector('.counting,.count-ghost'))window.counted=true;}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});`)});
 await page.locator('.nc-home-line').waitFor();await page.waitForTimeout(1100);
 const first=await started(page,...drawn);assert.ok(first>0,'they are drawn when the page opens');
 await refresh(page);await page.waitForTimeout(1200);
 await page.goto(page.url().replace('#home','#orders'));await page.locator('#page tbody tr').first().waitFor();
 await page.goto(page.url().replace(/#.*/,'#home'));await page.locator('.nc-home-line').waitFor();await page.waitForTimeout(400);
 assert.equal(await started(page,...drawn),first,'and stand still from then on');
 assert.equal(await page.evaluate(()=>window.counted),undefined,'the numbers are there at once');
});
test('the search over everything is there at once',async t=>{
 const page=await open(t,'orders',{setup:watching()});await page.locator('#page tbody tr').first().waitFor();
 const seen=await page.evaluate(()=>{const d=document.querySelector('#command');d.showModal();const out=[d.getAnimations({subtree:false}).length,getComputedStyle(d,'::backdrop').backdropFilter,d.getBoundingClientRect().top>0];d.close();return out;});
 assert.deepEqual(seen,[0,'none',true]);
});
test('the cards of the products arrive once; a search changes them at once',async t=>{
 const page=await catalogue(t);await page.locator('[data-action=cat-view][data-value=cards]').click();
 await page.locator('.product-card').first().waitFor();await page.waitForTimeout(1000);
 const first=await started(page,'card-arrive');assert.ok(first>=12,'they arrive: '+first);
 await page.locator('#page input[type=search]').first().pressSequentially('كريم');await page.waitForFunction(()=>![...document.querySelectorAll('.product-card')].some(n=>n.textContent.includes('زيت')));
 await page.locator('[data-action=cat-view][data-value=table]').click();await page.locator('[data-action=cat-view][data-value=cards]').click();await page.waitForTimeout(400);
 assert.equal(await started(page,'card-arrive'),first);
 assert.equal(await page.locator('.product-card').first().evaluate(n=>getComputedStyle(n).opacity),'1');
});
for(const [name,size,row,box] of [['a desktop',DESK,'#page tr.product-row','#page tr.product-row [data-select-product]'],['a phone',PHONE,'#page .cat-line','#page .cat-line [data-select-product]']])
test('the bar of the ticked products rises over the list on '+name+' and no row moves',async t=>{
 const page=await catalogue(t,size),before=await boxes(page,row),where=()=>page.evaluate(()=>{const b=document.querySelector('.bulk-bar').getBoundingClientRect();return [b.top,b.bottom,innerHeight,b.left,b.right,innerWidth];});
 await page.evaluate(()=>{const seen=window.travel=[];const look=()=>{const b=document.querySelector('.bulk-bar');seen.push(b?Math.round(b.getBoundingClientRect().top):null);requestAnimationFrame(look);};look();});
 await page.locator(box).nth(1).click();await page.locator('.bulk-bar').waitFor();await page.waitForTimeout(450);
 assert.deepEqual(await boxes(page,row),before,'the rows stand while it comes');
 const [top,bottom,height,left,right,width]=await where();assert.ok(bottom<=height&&top>height*.6,'at the bottom of the window: '+top);assert.ok(left>=0&&right<=width);
 const way=(await page.evaluate(()=>window.travel.splice(0))).filter(v=>v!==null);
 assert.ok(way[0]>top+20,'it rises: '+[...new Set(way)].join());assert.ok((await ran(page,'cat-bulk-slot')).includes('transform 220'));
 await page.locator(box).nth(1).click();await page.locator('.bulk-bar').waitFor({state:'detached'});
 const back=(await page.evaluate(()=>window.travel.splice(0))).filter(v=>v!==null);assert.ok(Math.max(...back)>top+20,'it leaves by the same edge');
 assert.deepEqual(await boxes(page,row),before,'and when it is gone');
});
test('the bar is there at once for the keyboard, and at the end of the page it covers and moves nothing',async t=>{
 const page=await catalogue(t),box=page.locator('#page [data-select-product]');
 await box.nth(1).focus();await page.evaluate(()=>{window.still=null;new MutationObserver(()=>{const s=document.querySelector('[data-cat-bulk-slot]');if(window.still===null&&s.childElementCount)window.still=s.getAnimations().length;}).observe(document.querySelector('[data-cat-results]'),{childList:true,subtree:true,attributes:true});});
 await page.keyboard.press('Space');await page.locator('.bulk-bar').waitFor();assert.equal(await page.evaluate(()=>window.still),0);
 await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(100);
 const [last,bar]=await page.evaluate(()=>[[...document.querySelectorAll('[data-cat-results] .pager,[data-cat-results] .table-caption')].pop().getBoundingClientRect().bottom,document.querySelector('.bulk-bar').getBoundingClientRect().top]);
 assert.ok(last<=bar,'the end of the list is above it: '+last+' '+bar);
 const row=await boxes(page,'#page tr.product-row');await page.locator('.bulk-bar [data-action=cat-select-none]').click();await page.locator('.bulk-bar').waitFor({state:'detached'});
 assert.deepEqual(await boxes(page,'#page tr.product-row'),row);
});
test('cleared from the keyboard the bar gives the keyboard back to the boxes; a record closed by Escape is gone at once',async t=>{
 const page=await catalogue(t);await page.locator('#page [data-select-product]').nth(1).focus();await page.keyboard.press('Space');
 await page.locator('.bulk-bar [data-action=cat-select-none]').focus();await page.keyboard.press('Enter');await page.locator('.bulk-bar').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>document.activeElement.matches('[data-select-all],[data-select-product]')),true);
 const orders=await open(t,'orders',{size:DESK});await orders.locator('#page .orders-table tbody tr').nth(1).click();await orders.locator('#sheet.docked[open]').waitFor();
 await orders.keyboard.press('Escape');await orders.waitForFunction(()=>!document.querySelector('#sheet').open);
 assert.equal(await orders.locator('#sheet').evaluate(n=>n.dataset.motion||''),'');
});
test('with less motion the bar comes and goes at once',async t=>{
 const page=await catalogue(t,DESK,{reducedMotion:'reduce'});await page.locator('#page [data-select-product]').nth(1).click();
 assert.equal(await page.locator('[data-cat-bulk-slot]').evaluate(n=>n.getAnimations().length),0);
 await page.locator('.bulk-bar [data-action=cat-select-none]').click();assert.equal(await page.locator('.bulk-bar').count(),0);
});
test('«تراجع» comes and goes by the same edge in 0.24 s and stays 7 seconds; a plain message leaves faster',async t=>{
 const page=await open(t,'home',{setup:watching()});await page.locator('.nav-item').first().waitFor({state:'attached'});
 await page.evaluate(()=>{for(const n of [160,159])Object.assign(server.order(n),{status:'new',captain_id:null,captain:null,captain_phone:null});
  window.moves=[];new MutationObserver(l=>{for(const r of l){const n=r.target;if(!n.matches?.('.nc-message')||n.dataset.state!=='leaving'&&n.dataset.state!=='shown')continue;const c=getComputedStyle(n);
   const away=n.cloneNode(true);away.dataset.state=n.dataset.state==='shown'?'entering':'leaving';away.style.transition='none';n.parentNode.append(away);const y=new DOMMatrix(getComputedStyle(away).transform).m42;away.remove();
   window.moves.push({state:n.dataset.state,ms:parseFloat(c.transitionDuration)*1000,y,at:performance.now()});}}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-state']});});
 await page.locator('.nav-item[href$="#orders"]').click();await page.locator(`[data-pick="${uuid(160)}"]`).check();
 await page.locator('.nc-pickbar[data-state=shown]').getByRole('button',{name:'إسناد لكابتن المنطقة'}).click();
 const undo=page.locator('.nc-message',{hasText:'أُسند الطلب #160'});await undo.waitFor();await undo.waitFor({state:'detached'});
 const [came,went]=await page.evaluate(()=>[window.moves.find(m=>m.state==='shown'),window.moves.find(m=>m.state==='leaving')]);
 assert.equal(came.ms,240);assert.equal(went.ms,240);assert.equal(went.y,came.y,'the same way');assert.ok(came.y<0);
 // The time it stays is counted in steps, so a busy machine adds to it.
 const stay=went.at-came.at;assert.ok(stay>6500&&stay<12000,'it stays about 7 s: '+stay);
 await page.evaluate(()=>{window.moves.length=0;Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}},configurable:true});});
 await page.locator('[data-row-order]').first().click();const link=page.locator('[data-action=link-copy]').locator('visible=true').first();
 await link.click();const plain=page.locator('.nc-message',{hasText:'نُسخ رابط'});await plain.click();await plain.waitFor({state:'detached'});
 const last=await page.evaluate(()=>window.moves.filter(m=>m.state==='leaving').pop());assert.ok(last.ms<240,'faster: '+last.ms);
});
test('folded details open and close with their height and a fade in 0.2 s, at once for the keyboard and with less motion',async t=>{
 const heights=async(page,press)=>{await page.evaluate(()=>{const d=document.querySelector('.chart-table');window.tall=[d.offsetHeight];const from=performance.now();(function look(){window.tall.push(d.offsetHeight);if(performance.now()-from<900)requestAnimationFrame(look);})();});
  await press();await page.waitForTimeout(950);return [...new Set(await page.evaluate(()=>window.tall))];};
 const grows=l=>l.every((v,i)=>!i||v>l[i-1]);
 const page=await open(t,'home',{setup:watching()});const fold=page.locator('.chart-table summary').first();await fold.waitFor();await page.waitForTimeout(1000);
 await fold.scrollIntoViewIfNeeded();const out=await heights(page,()=>fold.click());
 assert.ok(grows(out),'it opens by its height: '+out);assert.equal(await page.locator('.chart-table').first().evaluate(d=>getComputedStyle(d,'::details-content').overflow),'visible');
 const back=await heights(page,()=>fold.click());assert.ok(grows([...back].reverse()),'and closes by it: '+back);assert.equal(back.at(-1),out[0]);
 await fold.focus();assert.equal((await heights(page,()=>page.keyboard.press('Enter'))).length,2,'the keyboard is not kept waiting');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal((await heights(page,()=>fold.click())).length,2,'less motion'); // In the moment of the press it has not moved yet; without the motion it would stand open there.
 await page.emulateMedia({reducedMotion:'no-preference'});await page.mouse.click(2,2);
 assert.deepEqual(await page.evaluate(()=>{const d=document.querySelector('.chart-table'),s=d.querySelector('summary'),out=[],style=()=>getComputedStyle(d,'::details-content');if(d.open)throw Error('open');
  const low=d.offsetHeight;s.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));out.push(d.open,d.offsetHeight-low<40,style().transitionProperty.split(', ').slice(0,2).join(),style().transitionDuration.split(', ').slice(0,2).join());return out;}),[true,true,'block-size,opacity','0.2s,0.2s']);
});
const petals=8,flower=page=>page.locator('#page .empty-icon .nc-bloom');
test('the flower opens once when the last request for a decision is answered, and stands from then on',async t=>{
 const page=await open(t,'decisions',{setup:watching()});await page.locator('[data-ops-decision]').first().waitFor();
 const again=()=>page.locator('[data-action=ops-refresh]').click(),kept=await page.evaluate(()=>{window.kept=server.decisions;server.decisions=[];return window.kept.length;});assert.equal(kept,3);
 await again();await flower(page).waitFor();
 const ends=await flower(page).evaluate(n=>Math.max(...n.getAnimations({subtree:true}).map(a=>a.effect.getComputedTiming().endTime)));
 assert.ok(ends>600&&ends<=720,'it is open after about 0.7 s: '+ends);
 await page.waitForTimeout(900);assert.equal(await started(page,'nc-petal')>=petals,true);const first=await started(page,'nc-petal');
 await again();await page.waitForTimeout(300);
 await page.locator('.nav-item[href$="#orders"]').click();await page.locator('#page tbody tr').first().waitFor();await page.goBack();await flower(page).waitFor();await page.waitForTimeout(300);
 assert.equal(await started(page,'nc-petal'),first,'not on every visit');
 assert.equal(await flower(page).locator('i').first().evaluate(n=>getComputedStyle(n).opacity),'1');
 // The tab of what is closed is no queue; and a new request ends again.
 await page.getByRole('tab',{name:'مغلقة'}).click();await page.locator('#page .empty-icon .icon').waitFor();assert.equal(await flower(page).count(),0);
 await page.getByRole('tab',{name:'مفتوحة'}).click();await flower(page).waitFor();
 await page.evaluate(()=>{server.decisions=window.kept;});await again();await page.locator('[data-ops-decision]').first().waitFor();
 await page.evaluate(()=>{server.decisions=[];});await again();await flower(page).waitFor();await page.waitForTimeout(900);
 assert.ok(await started(page,'nc-petal')>first,'once for each ending');
});
test('an empty queue that never had a task keeps its own icon',async t=>{
 const page=await open(t,'decisions',{setup:watching(`Object.defineProperty(window,'server',{configurable:true,set(v){v.decisions=[];Object.defineProperty(v,'decisions',{get:()=>[]});Object.defineProperty(window,'server',{value:v,writable:true});}});`)});
 await page.locator('#page .empty-icon').waitFor();assert.equal(await page.locator('#page .empty-icon .nc-bloom').count(),0);
});
test('the flower opens on the home page when nothing waits any more',async t=>{
 const page=await open(t,'home',{setup:watching()});await page.locator('[data-attention-list] .attention-row').first().waitFor();await page.waitForTimeout(400);
 assert.equal(await flower(page).count(),0);
 await page.evaluate(()=>{Object.assign(server,{attention:[],decisions:[],followups:[],requests:[],express:[],invoices:[],transfers:[]});});await refresh(page);
 await page.getByText('لا شيء يحتاج تدخلك الآن').waitFor();assert.deepEqual(await page.locator('[data-attention-list] .attention-row').allInnerTexts(),[]);
 await flower(page).waitFor();await page.waitForTimeout(900);const first=await started(page,'nc-petal');assert.ok(first>=petals);
 await refresh(page);await page.waitForTimeout(500);assert.equal(await started(page,'nc-petal'),first);
});
test('the bell rings once when a new notice has come, not under the pointer',async t=>{
 const page=await open(t,'home',{setup:watching(`window.notices=[{title:'قديم',body:'—',created_at:'2026-12-20T08:00:00Z',kind:'x'}];`)}),bell=page.locator('.topbar [data-action=notifications]');
 await page.locator('.today-kpi strong').first().waitFor();await page.waitForTimeout(300);
 await bell.hover();await page.waitForTimeout(150);await refresh(page);await page.waitForTimeout(500);
 assert.equal(await started(page,'nc-chime'),0,'nothing new, no ringing');
 await page.evaluate(()=>window.notices.unshift({title:'جديد',body:'—',created_at:'2026-12-21T08:00:00Z',kind:'x'}));
 await refresh(page);await page.waitForFunction(()=>window.started.includes('nc-chime'));await page.waitForTimeout(700);
 assert.equal(await page.locator('.is-ringing').count(),0);await refresh(page);await page.waitForTimeout(500);
 assert.equal(await started(page,'nc-chime'),1,'once for one notice');
});
test('one press, one turning mark, and marks that grow from nearly their size',async t=>{
 const page=await open(t,'orders',{size:PHONE});await page.locator('.order-card').first().waitFor();
 const css=await page.evaluate(()=>{
  const presses=[],spins=[],pops={},walk=rules=>{for(const r of rules){
   if(r instanceof CSSKeyframesRule){const frames=[...r.cssRules];if(frames.length===1&&/rotate\(-?360deg\)/.test(frames[0].style.transform))spins.push(r.name);if(/^(creq|offer)-pop$/.test(r.name))pops[r.name]=frames[0].style.transform+' '+frames[0].style.opacity;}
   else{if(r.selectorText?.includes(':active')&&/scale/.test(r.style.transform))presses.push(r.style.transform);if(r.cssRules)walk(r.cssRules);}
  }};
  for(const s of document.styleSheets)walk(s.cssRules);
  const strip=document.createElement('div');strip.className='live-strip';document.querySelector('.workspace').append(strip);
  return {presses:[...new Set(presses)],spins,pops,strip:getComputedStyle(strip).transitionTimingFunction.startsWith('cubic-bezier(0.16, 1'),
   button:[...document.querySelectorAll('.topbar button,#page button.button')].map(b=>{const c=getComputedStyle(b),i=c.transitionProperty.split(', ').indexOf('transform'),d=c.transitionDuration.split(', ');return i<0?'':d[i%d.length];}).filter((v,i,a)=>v&&a.indexOf(v)===i)};
 });
 assert.deepEqual(css.presses,['scale(0.97)']);assert.deepEqual(css.spins,['nc-spin']);
 assert.deepEqual(css.pops,{'creq-pop':'scale(0.9) 0','offer-pop':'scale(0.9) 0'});
 assert.deepEqual(css.button,['0.16s']);assert.ok(css.strip,'the strip of new changes leaves fast at first');
});
/** What a reader hears in the region of the results, one entry for each time it was said. */
const listening=watching(`window.said=[];new MutationObserver(l=>{for(const r of l){const p=(r.target.nodeType===1?r.target:r.target.parentElement)?.closest?.('[data-result-said]');if(p&&p.textContent)window.said.push(p.textContent.replace(/[\u2066-\u2069]/g,''));}}).observe(document,{subtree:true,childList:true,characterData:true});`);
const said=page=>page.evaluate(()=>window.said),hears=async(page,...all)=>{await page.waitForFunction(n=>window.said.length>=n,all.length).catch(()=>{});await page.waitForTimeout(900);assert.deepEqual(await said(page),all);};
test('a refresh and a search say once, politely, how many there are',async t=>{
 const page=await open(t,'orders',{setup:listening});await page.locator('#page tbody tr').first().waitFor();await page.waitForTimeout(1200);
 assert.deepEqual(await said(page),[],'opening a section says nothing by itself');
 await refresh(page);await hears(page,'60 طلبًا');
 assert.deepEqual(await page.locator('[data-result-said]').evaluateAll(l=>l.map(n=>[n.getAttribute('role'),n.getAttribute('aria-live'),n.closest('#page')])),[['status','polite',null]]);
 await page.locator('#page [data-order-filter=search]').pressSequentially('11',{delay:120});await hears(page,'60 طلبًا','15 طلبًا');
 await page.locator('#page [data-order-filter=search]').fill('115');await hears(page,'60 طلبًا','15 طلبًا','طلبان');
 await page.locator('#page [data-order-filter=search]').fill('لا أحد');await hears(page,'60 طلبًا','15 طلبًا','طلبان','لا نتائج مطابقة');
});
for(const [route,n] of [['teams','60 فريقًا'],['staff','60 كابتنًا'],['stock','مستودعان'],['invoices','4 فواتير'],['transfers','3 مناقلات'],['followups','3 متابعات'],['decisions','3 طلبات'],['captain-requests','3 طلبات']])
test('the refresh of '+route+' is answered with its number',async t=>{
 const page=await open(t,route,{setup:listening});await page.locator('#page [data-result]').first().waitFor();await page.waitForTimeout(300);
 await refresh(page);await hears(page,n);
});
test('the quick search says how many it found, inside its own window',async t=>{
 const page=await open(t,'orders',{setup:listening});await page.locator('#page tbody tr').first().waitFor();
 await page.keyboard.press('Control+k');await page.locator('#global-search').pressSequentially('الطلبات',{delay:60});
 await page.waitForFunction(()=>window.said.length);const shown=await page.locator('#search-results .search-result').count();
 assert.match((await said(page)).join(),new RegExp('^('+shown+' (نتائج|نتيجة)|نتيجة واحدة|نتيجتان)$'));assert.ok(await page.locator('#command [data-result-said]').count());
});
test('a refresh that fails tells its failure and no number',async t=>{
 const page=await open(t,'orders',{setup:listening});await page.locator('#page tbody tr').first().waitFor();
 await page.evaluate(()=>{window.replies={admin_order_directory:()=>Promise.reject(Object.assign(Error('x'),{code:'XX000'}))};});
 await refresh(page);await page.waitForTimeout(3000);assert.deepEqual(await said(page),[]);
});
});
