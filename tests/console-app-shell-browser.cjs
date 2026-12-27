// The console as an app on phones and a list-detail workspace on desktop (owner's mobile-first brief, 4 December
// 2026), driven against local synthetic server answers; nothing here reaches a real service.
// Journey: overview → the postponed-orders indicator → the postponed list with the same filter → the order in full →
// back, on a phone (320 and 390) and on a desktop (1440 and 1920). Also: the bottom bar and «المزيد», orders as cards
// with filters in a bottom sheet and the primary action in thumb reach, back restoring filters, list position and
// focus, the keyboard (on screen on phones, arrows and Escape on desktop), long Arabic text, large text, a slow
// network, reduced motion, the home-screen app manifest, and a section that fails to draw without signing out.
// SHOTS=<dir> also saves a screenshot of every step for review.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const fixture=`
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 const wait=(ms,v)=>new Promise(r=>setTimeout(()=>r(v),ms));
 window.calls=[];window.slow=0;window.breakTeams=false;
 const future=h=>new Date(Date.now()+h*36e5).toISOString(),past=h=>new Date(Date.now()-h*36e5).toISOString();
 const long='مؤسسة الياسمين الدمشقي للعناية الطبيعية بالبشرة والشعر — فرع المزة الغربية';
 const followups=Array.from({length:28},(_,i)=>({id:'f'+i,order_id:'o'+i,order_no:600+i,customer:i===3?long:'زبون مؤجل '+(i+1),captain:i%2?'كابتن المزة':'كابتن حلب',
  area:i===3?'المزة فيلات غربية — قرب دوار الجمارك':'المزة',province:i%3?'دمشق':'ريف دمشق',order_status:'no_answer',kind:'postpone',due_at:future(i),deliver_from:past(2),deliver_to:future(3),
  confirmed:i%2===0,reason:'customer_request',postpone_count:1+i%4,escalated:i===5,due:false,delivery_due:true,
  events:[{kind:'created',actor_kind:'captain',at:past(30),data:{deliver_from:past(2),deliver_to:future(3),confirmed:true}}]}));
 const pick={postponed:f=>f.kind==='postpone',due:f=>f.due,overdue:f=>f.delivery_due,repeated:f=>f.postpone_count>=2,calls:f=>f.kind==='call'};
 const order=i=>({id:'o'+i,order_no:600+i,status:i%5===0?'new':'no_answer',customer_name:i===3?long:'زبون مؤجل '+(i+1),customer_phone:'09123456'+String(i).padStart(2,'0'),
  customer_address:'دمشق',total:150000+i*1000,items_total:140000,delivery_fee:10000,created_at:past(40+i),status_at:past(30),order_source:'marketer_app',captain_id:i%5===0?null:'c1',
  captain:i%5===0?null:'كابتن المزة',area:'المزة',province:'دمشق',stale:i%4===0,products:[{name:'زيت الأرغان',qty:1}],
  items:[{id:'i'+i,product_id:'p1',name:'زيت الأرغان',qty:1,unit_price:140000,line_total:140000}],
  breakdown:{items_total:140000,delivery_fee:10000,total:150000,product_value:120000,cost:80000,supervisor:5000,marketer:10000,manager:1000,deputy:0,company_net:24000},
  events:[],price_requests:[],ledger:[],can:{edit:false,cancel:false,reassign:false,change_marketer:false}});
 const orders=Array.from({length:40},(_,i)=>order(i));
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:table=>{const q={then:(ok,err)=>answer(table==='captains'?[{id:'c1',name:'كابتن المزة',active:true}]:[]).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
  storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
  rpc:(name,args={})=>{
   window.calls.push([name,args]);
   if(name==='my_access')return answer({role:'full',perms:[]});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data'){
    const data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}};
    if(window.holdWorkspace)return new Promise(resolve=>{window.releaseWorkspace=()=>resolve({data,error:null});});
    return answer(data);
   }
   if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
   if(name==='working_orders')return answer(orders.slice(0,10));
   if(name==='admin_attention')return answer({items:[{id:'stale',tone:'red',count:10,oldest:past(50),route:'orders',filter:{stale:true}}],at:new Date().toISOString()});
   if(name==='admin_followups'){const counts=Object.fromEntries(Object.entries(pick).map(([k,f])=>[k,followups.filter(f).length]));
    const out={counts,rows:followups.filter(pick[args.p_filter])};return window.slow?wait(window.slow,{data:out,error:null}):answer(out);}
   if(name==='admin_decisions')return answer({counts:{},rows:[]});
   if(name==='admin_rounds')return answer({open:0,rows:[]});
   if(name==='admin_home_trends'){const day=i=>new Date(Date.now()-(13-i)*864e5).toISOString().slice(0,10),series=Array.from({length:14},(_,i)=>({day:day(i),created:6+(i*7)%9,delivered:4+(i*5)%7,collected:(300+(i*137)%500)*1000,payments:2+i%3})),sum=k=>series.reduce((a,r)=>a+r[k],0);
    return answer({days:14,from:series[0].day,to:series[13].day,currency:'ل.س',series,totals:{created:120,created_delivered:61,delivered:sum('delivered'),collected:sum('collected'),payments:sum('payments')},
     split:{delivered:61,moving:22,postponed:28,ended:9},yesterday:{created:9,delivered:7,collected:850000}});}
   if(name==='admin_order_directory'){const f=args.p_filters||{},rows=orders.filter(o=>!f.stale||o.stale);
    return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows:rows.slice(args.p_offset,args.p_offset+args.p_limit),facets:{all:40,stale:10,waiting:8}});}
   if(name==='admin_order_details'){const o=orders.find(x=>x.id===args.p_order);return answer(o||null);}
   if(name==='admin_order_trace')return answer({entries:[],reserved:[],collection:null});
   if(name==='admin_order_revisions')return answer({revision:0,revisions:[]});
   if(name==='admin_team_directory'&&window.breakTeams)return answer({rows:null});
   if(name==='admin_team_filters'&&window.breakTeams)return answer(null);
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

(async()=>{
 const root=path.resolve('dist'),shots=process.env.SHOTS||'';
 if(shots)await fs.mkdir(shots,{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.json':'application/manifest+json','.png':'image/png','.ttf':'font/ttf'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const open=async(viewport,extra={})=>{
   const phone=viewport.width<=760;
   const context=await browser.newContext({serviceWorkers:'block',viewport,isMobile:phone,hasTouch:phone,...extra});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const shot=async name=>{if(shots){await page.waitForTimeout(450);await page.screenshot({path:path.join(shots,`${viewport.width}-${name}.png`)});}};
   return {context,page,errors,shot};
  };
  const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
  const noSideScroll=async(page,where)=>{const [w,c]=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);assert.ok(w<=c,`${where}: no sideways scrolling (${w} > ${c})`);};
  const inView=async(locator,page,what)=>{const box=await locator.boundingBox(),vp=page.viewportSize();assert.ok(box&&box.y>=0&&box.y+box.height<=vp.height+1&&box.x>=0&&box.x+box.width<=vp.width+1,what+' is fully visible');};

  {
   const {context,page,errors}=await open({width:390,height:844});
   await context.addInitScript(()=>{window.holdWorkspace=true;});
   await page.goto(origin+'/console#home');
   await page.waitForFunction(()=>typeof window.releaseWorkspace==='function');
   await page.waitForFunction(()=>['admin_attention','admin_stock_attention'].every(
    name=>window.calls.some(([called])=>called===name),
   ),null,{timeout:3000});
   assert.equal(await page.locator('[data-action="refresh"]').getAttribute('aria-busy'),'true');
   await page.evaluate(()=>window.releaseWorkspace());
   await page.locator('[data-action="attention-open"][data-value="stale"]').waitFor();
   assert.equal(await page.locator('[data-action="refresh"]').getAttribute('aria-busy'),null);
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---------- Phone ----------
  for(const width of [390,320]){
   const viewport={width,height:width===320?640:844};
   const {context,page,errors,shot}=await open(viewport);
   await page.goto(origin+'/console#home');
   const bar=page.locator('.tabbar');
   await bar.waitFor();
   assert.deepEqual((await bar.locator('.tab-label').allTextContents()).map(t=>t.trim()),['الرئيسية','الطلبات','المؤجلة','التحصيل','المزيد'],'the bottom bar holds the main destinations and «المزيد»');
   assert.equal(await page.locator('.tab-item[data-tab="home"]').getAttribute('aria-current'),'page');
   assert.equal(await page.locator('.breadcrumbs [data-action="menu"]').isVisible(),false,'the bottom bar replaces the header menu button');
   for(const tab of await bar.locator('.tab-item').all()){const b=await tab.boundingBox();assert.ok(b.height>=48&&b.width>=48,'each bar item is a thumb-sized target');}
   // A badge is read with what it counts, after the label; and focus is drawn at 3:1 or more against the page.
   await bar.getByRole('link',{name:/^المؤجلة ?، 28 متابعة متأخرة$/}).waitFor();
   const ring=await bar.locator('.tab-item').first().evaluate(e=>{e.focus();const c=getComputedStyle(e).outlineColor.match(/\d+/g).map(Number);const l=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};const L=.2126*l(c[0])+.7152*l(c[1])+.0722*l(c[2]);return 1.05/(L+.05);});
   assert.ok(ring>=3,`the focus ring stands out from the page (${ring.toFixed(2)}:1)`);
   const barBox=await bar.boundingBox();assert.ok(Math.abs(barBox.y+barBox.height-viewport.height)<=1,'the bar sits on the bottom edge');
   // KPI cards lead on mobile. Check the real attention list below and its direct shortcut.
   await page.locator('.action-home .attention-row').first().waitFor();
   assert.equal(await page.locator('#page .panel').first().evaluate(e=>e.classList.contains('today-panel')),true,'نظرة اليوم comes first');
   const recent=page.locator('.nc-open-orders tbody tr');
   assert.equal(await recent.count(),5,'at most five current open orders are shown');
   assert.equal(await recent.first().locator('.nc-open-link').textContent(),'#600','newest first');
   assert.doesNotMatch(await page.locator('#page').textContent(),/كل شيء يبدأ من هنا/);
   const count=await page.locator('[data-attention-count]').boundingBox();assert.ok(count&&count.height<=30,'the count badge stays on one line');
   await page.locator('[data-today="delivered"] strong').waitFor();
   const [k1,k2]=[await page.locator('[data-today="created"]').boundingBox(),await page.locator('[data-today="delivered"]').boundingBox()];
   assert.ok(Math.abs(k1.y-k2.y)<2&&k1.x>k2.x,"today's numbers sit two to a row");
   await noSideScroll(page,'home');await shot('01-home');

   // «المزيد» opens every other section in a bottom sheet.
   // The sidebar's logo bloomed once when the shell mounted (hidden on the phone); opening «المزيد» does not replay it.
   const bloomStart=()=>page.evaluate(()=>document.querySelector('#sidebar .nc-bloom > i')?.getAnimations()[0]?.startTime??null);
   const bloomedAt=await bloomStart();
   await bar.locator('[data-action="menu"]').click();
   const sidebar=page.locator('#sidebar');
   await page.waitForFunction(()=>document.querySelector('.workspace').classList.contains('menu-open'));
   await page.waitForTimeout(450);
   const sb=await sidebar.boundingBox();assert.ok(Math.abs(sb.y+sb.height-viewport.height)<=2&&sb.width>=viewport.width-1,'«المزيد» rises from the bottom across the screen');
   assert.ok(await sidebar.locator('.nav-item[href$="#investments"]').count(),'every section is reachable from «المزيد»');
   assert.ok(bloomedAt!==null&&await bloomStart()===bloomedAt,'opening «المزيد» does not replay the logo');
   await shot('02-more');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('.workspace').classList.contains('menu-open'));
   assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('sidebar')).display),'flex','«المزيد» slides away instead of vanishing');

   // A tab is a peer: the page fades in place and its title never slides. Back and Forward slide the title the way the
   // history went (plan 036).
   const titleFrom=()=>page.evaluate(()=>{const a=document.querySelector('#page h1')?.getAnimations().find(x=>x.id==='nc-route-title');return a?a.effect.getKeyframes()[0].transform:'none';});
   await bar.locator('.tab-item[data-tab="orders"]').click();
   await page.waitForFunction(()=>location.hash==='#orders');
   assert.ok(await page.evaluate(()=>document.getElementById('page').getAnimations().some(a=>a.id==='nc-route')),'the page fades in');
   assert.equal(await titleFrom(),'none','a tab never slides');
   await page.goBack();await page.waitForFunction(()=>location.hash==='#home');
   assert.equal(await titleFrom(),'translateX(12px)','Back comes from the right');
   await page.goForward();await page.waitForFunction(()=>location.hash==='#orders');
   assert.equal(await titleFrom(),'translateX(-12px)','Forward comes from the left');
   await page.goBack();await page.waitForFunction(()=>location.hash==='#home');

   // The postponed-orders indicator opens the postponed list with the same filter.
   const indicator=page.locator('[data-action="ops-open"][data-value="followups:overdue"]');
   await indicator.waitFor();
   // The whole row is the target, not only its button.
   await page.locator('[data-overview-jump]').click();
   await page.locator('#attention-title:focus').waitFor();
   const heading=page.locator('.attention-row',{has:indicator}).locator('h3');
   await heading.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   const title=await heading.boundingBox();
   await page.mouse.click(title.x+title.width/2,title.y+title.height/2);
   await page.waitForFunction(()=>location.hash==='#followups');
   await page.locator('.record-card').first().waitFor();
   assert.equal((await calls(page,'admin_followups')).at(-1).p_filter,'overdue','the list reads the same filter as the indicator');
   assert.equal(await page.locator('[data-action="ops-tab"][data-value="overdue"]').getAttribute('aria-selected'),'true','the matching tab is selected');
   assert.equal(await page.locator('.tab-item[data-tab="followups"]').getAttribute('aria-current'),'page');
   assert.equal(await page.locator('.ops-table').isVisible(),false,'phones show cards, not the table');
   assert.equal(await page.locator('.record-card').count(),28);
   const longCard=page.locator('.record-card').nth(3);
   const lc=await longCard.boundingBox();assert.ok(lc.x>=0&&lc.x+lc.width<=viewport.width,'a long Arabic name stays inside its card');
   await noSideScroll(page,'postponed list');await shot('03-postponed');

   // Open the 20th card from a scrolled list.
   const card=page.locator('.record-card').nth(19);
   await card.scrollIntoViewIfNeeded();
   const listY=await page.evaluate(()=>scrollY);assert.ok(listY>200,'the list was scrolled');
   const entries=await page.evaluate(()=>history.length);
   await card.click();
   const sheet=page.locator('#sheet');
   await page.waitForFunction(()=>document.querySelector('#sheet')?.open&&document.querySelector('#sheet').classList.contains('record'));
   await page.waitForTimeout(400);
   const sh=await sheet.boundingBox();
   assert.ok(sh.width>=viewport.width-1&&sh.height>=viewport.height-1&&sh.x<=0.5&&sh.y<=0.5,'the record opens full screen');
   assert.ok(await page.evaluate(()=>history.length)>entries,'opening the record adds a back step');
   const back=sheet.locator('.record-back');
   await back.waitFor();assert.equal(await back.getAttribute('aria-label'),'رجوع');
   assert.match(await sheet.locator('#sheet-title').textContent(),/#619/);
   // The filled action within thumb reach moves the task on: it opens the order.
   assert.deepEqual(await sheet.locator('.sheet-footer .button.primary').allTextContents(),['عرض الطلب'],'the primary action of a postponed record opens its order');
   await shot('04-followup-record');

   // The order in full, one step deeper; back returns step by step.
   await sheet.locator('[data-action="order"]').click();
   await page.waitForFunction(()=>/#619/.test(document.querySelector('#sheet-title')?.textContent||'')&&document.querySelector('#sheet .sheet-body')&&!/متابعة الطلب/.test(document.querySelector('#sheet-title').textContent));
   await page.waitForTimeout(350);
   await shot('05-order');
   // What comes next for the order rests on the bottom edge, within thumb reach, and the others are one press away beside it.
   const ways=sheet.locator('.sheet-footer .button').locator('visible=true');
   assert.equal(await ways.count(),2);assert.match(await ways.last().innerText(),/إجراءات أخرى/);
   for(const at of [0,1]){const manage=await ways.nth(at).boundingBox();assert.ok(manage.y+manage.height>=viewport.height-90&&manage.height>=48,'the order actions rest on the bottom edge');}
   await page.goBack();
   await page.waitForFunction(()=>/متابعة الطلب/.test(document.querySelector('#sheet-title')?.textContent||''));
   assert.equal(await sheet.evaluate(d=>d.open),true,'back from the order returns to its postponed record');
   await back.click();
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   await page.waitForFunction(()=>document.activeElement?.closest('.record-card'));
   assert.equal(page.url().endsWith('#followups'),true);
   const restoredY=await page.evaluate(()=>scrollY);
   assert.ok(Math.abs(restoredY-listY)<=4,`back keeps the list position (${restoredY} vs ${listY})`);
   assert.equal(await page.evaluate(()=>document.activeElement?.closest('.record-card')?.dataset.opsFollowup),'f19','focus returns to the same record');
   assert.equal(await page.locator('[data-action="ops-tab"][data-value="overdue"]').getAttribute('aria-selected'),'true','back keeps the filter');
   // Closing a record with its own control (here Escape) drops its history step, which lands later. A hash navigation
   // the browser commits before that step lands is carried back by it, and must still take effect.
   await card.click();
   await page.waitForFunction(()=>document.querySelector('#sheet')?.open&&history.state?.ncSheet===1);
   await page.evaluate(()=>{const go=history.go;history.go=function(d){go.call(history,d);history.go=go;location.hash='#settings';};});
   await page.keyboard.press('Escape');
   assert.ok(await page.waitForFunction(()=>location.hash==='#settings'&&document.querySelector('main')?.dataset.route==='settings'&&history.state?.nc==='route',null,{timeout:3000}).then(()=>true,()=>false),'a hash navigation overtaken by the back step still takes effect');
   await page.goBack();
   await page.waitForFunction(()=>location.hash==='#followups');
   await page.goBack();
   await page.waitForFunction(()=>location.hash==='#home');
   assert.ok(await page.locator('.tab-item[data-tab="home"][aria-current="page"]').count(),'back from a section returns to the previous section');
   await page.goForward();
   await page.waitForFunction(()=>location.hash==='#followups');

   // Orders: compact cards, filters in a bottom sheet, the new-order action in thumb reach.
   await page.locator('.tab-item[data-tab="orders"]').click();
   await page.locator('.order-card').first().waitFor();
   assert.equal(await page.locator('.orders-table').isVisible(),false,'phones show order cards');
   const fab=page.locator('.orders-bar [data-action="order-new"]');
   const fb=await fab.boundingBox(),tb=await bar.boundingBox();
   assert.ok(fb.y+fb.height<=tb.y&&fb.y>viewport.height*0.6,'the primary action floats above the bar, within thumb reach');
   assert.ok(fb.height>=48,'the primary action is a large target');
   await shot('06-orders');
   await page.locator('details[data-popover="filters"] > summary').click();
   const panel=page.locator('details[data-popover="filters"] .popover-panel');
   await page.waitForTimeout(400);
   const pb=await panel.boundingBox();
   assert.ok(Math.abs(pb.y+pb.height-viewport.height)<=2&&pb.width>=viewport.width-1,'filters open in a bottom sheet');
   // Its one way out sits on the bottom edge, under the thumb, and says how many orders the filters leave.
   const done=panel.locator('.popover-done');
   assert.match(await done.innerText(),/^عرض 40 طلبًا$/);
   const db=await done.boundingBox();
   assert.ok(db.y+db.height>=viewport.height-90&&db.height>=48,'the sheet action rests on the bottom edge');
   assert.equal(await panel.locator('.popover-sheet-head [data-action="popover-close"]').isVisible(),false,'one way out of the filters sheet');
   await shot('07-filters');
   // The on-screen keyboard keeps the field and the sheet action visible.
   const field=panel.locator('[data-order-filter="marketer"]');
   await field.focus();
   await page.setViewportSize({width,height:Math.round(viewport.height*0.55)});
   // The keyboard settles for 120 ms, then the page scrolls to the field smoothly: measured once that is over.
   await page.waitForTimeout(700);
   assert.equal(await bar.isVisible(),false,'the bottom bar steps aside while typing');
   await inView(field,page,'the focused field');
   await inView(done,page,'the sheet action');
   await shot('08-keyboard');
   await page.setViewportSize(viewport);
   await done.click();
   await page.waitForFunction(()=>!document.querySelector('details[data-popover="filters"]').open);

   // The overdue indicator for orders opens the orders list with the stale filter.
   await page.locator('.tab-item[data-tab="home"]').click();
   await page.locator('[data-action="attention-open"][data-value="stale"]').click();
   await page.waitForFunction(()=>location.hash==='#orders');
   await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').at(-1)?.[1].p_filters.stale===true);
   assert.ok(await page.locator('.filter-chip').filter({hasText:'متأخرة'}).count(),'the stale filter is shown');
   await noSideScroll(page,'orders');

   // Large text still fits.
   await page.evaluate(()=>{document.documentElement.dataset.type='large';});
   for(const route of ['home','followups','orders']){await page.evaluate(r=>{location.hash=r;},route);await page.waitForTimeout(500);await noSideScroll(page,'large text '+route);}
   assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('#page .record-card-title')).fontSize))>=18,'large text enlarges the phone cards');
   await shot('09-large-text');
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // Reduced motion and a slow network on a phone.
  {
   const {context,page,errors}=await open({width:390,height:844},{reducedMotion:'reduce'});
   await page.goto(origin+'/console#home');await page.locator('.tabbar').waitFor();
   await page.evaluate(()=>{window.slow=1500;});
   await page.locator('[data-action="ops-open"][data-value="followups:overdue"]').click();
   await page.locator('#main [role="status"], #main [aria-busy="true"]').first().waitFor();
   await page.locator('.record-card').first().waitFor({timeout:5000});
   await page.locator('.record-card').first().click();
   await page.waitForFunction(()=>document.querySelector('#sheet').open);
   const moving=await page.evaluate(()=>document.querySelector('#sheet').getAnimations({subtree:true}).filter(a=>a.playState==='running'&&!(a.effect?.getTiming().duration<=1)).length);
   assert.equal(moving,0,'reduced motion opens the record without movement');
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---------- Desktop ----------
  for(const width of [1440,1920]){
   const viewport={width,height:900};
   const {context,page,errors,shot}=await open(viewport);
   await page.goto(origin+'/console#home');
   await page.locator('[data-today="created"] strong').waitFor();
   const [homeList,homeToday,line,split,recent]=await Promise.all(['.action-home','.today-panel','.nc-home-line','.split-panel','.nc-open-orders'].map(selector=>page.locator(selector).boundingBox()));
   const cards=await page.locator('.today-grid [data-today]').evaluateAll(items=>items.map(el=>el.getBoundingClientRect()));
   assert.equal(cards.length,4);
   assert.ok(cards.every((r,i)=>!i||(Math.abs(r.y-cards[0].y)<2&&r.right<=cards[i-1].left)),width+': four KPI cards in RTL reading order');
   assert.ok(line.x>=homeList.x+homeList.width&&Math.abs(line.y-homeList.y)<4&&line.y>=homeToday.y+homeToday.height-1,width+': the chart and the action list side by side below the cards');
   assert.ok(recent.y>=line.y+line.height-1&&split.y>=recent.y+recent.height-1,width+': the open orders under the chart, then the distribution');
   await noSideScroll(page,width+' home');await shot('14-home');
   await page.locator('[data-action="ops-open"][data-value="followups:overdue"]').click();
   await page.locator('.ops-table tbody tr').first().waitFor();
   assert.equal(await page.locator('.tabbar').isVisible(),false,'no bottom bar on desktop');
   assert.equal(await page.locator('.record-cards').isVisible(),false,'desktop shows the table');
   await page.locator('.ops-table tbody tr').nth(2).click();
   await page.waitForFunction(()=>document.querySelector('#sheet').open&&document.querySelector('#sheet').classList.contains('docked'));
   assert.ok(await page.locator('.workspace.has-record').count(),'the list makes room for the record');
   const list=await page.locator('.ops-panel').boundingBox(),rec=await page.locator('#sheet').boundingBox();
   assert.ok(rec.x+rec.width<=list.x+1,'the record sits beside the list, not over it');
   assert.equal(await page.locator('.ops-table tbody tr[data-current]').getAttribute('data-ops-followup'),'f2','the open record is marked in the list');
   const entries=await page.evaluate(()=>history.length);
   await page.locator('.ops-table tbody tr').nth(4).click();
   await page.waitForFunction(()=>/#604/.test(document.querySelector('#sheet-title').textContent));
   assert.equal(await page.evaluate(()=>history.length),entries,'choosing another row swaps the record without stacking');
   await shot('10-split');
   // Keyboard: arrows move through the list and the record follows; Escape closes and returns focus.
   await page.locator('.ops-table tbody tr[data-current] [data-action="ops-followup"]').focus();
   await page.evaluate(()=>{window.left=0;document.querySelector('#sheet').addEventListener('focusin',()=>{window.left++;});});
   await page.keyboard.press('ArrowDown');
   await page.waitForFunction(()=>/#605/.test(document.querySelector('#sheet-title').textContent));
   assert.equal(await page.evaluate(()=>window.left),0,'a step in the list never moves the keyboard into the record');
   assert.equal(await page.evaluate(()=>document.activeElement.closest('tr')?.dataset.opsFollowup),'f5');
   await page.keyboard.press('ArrowUp');
   await page.waitForFunction(()=>/#604/.test(document.querySelector('#sheet-title').textContent));
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#sheet').open&&!document.querySelector('.workspace.has-record'));
   await page.waitForFunction(()=>document.activeElement.closest('tr')?.dataset.opsFollowup==='f4');
   // Orders: the record beside the table, with the important columns kept.
   await page.locator('.sidebar .nav-item[href$="#orders"]').click();
   await page.locator('.orders-table tbody tr').first().waitFor();
   await page.locator('.orders-table tbody tr').first().click();
   await page.waitForFunction(()=>document.querySelector('#sheet').open&&document.querySelector('#sheet').classList.contains('docked'));
   const heads=await page.locator('.orders-table thead th').evaluateAll(t=>t.filter(x=>x.offsetParent).map(x=>x.textContent.trim()));
   for(const h of ['الطلب','الزبون','المبلغ','الحالة'])assert.ok(heads.includes(h),'keeps the column '+h);
   await noSideScroll(page,'orders split');
   await shot('11-orders-split');
   await page.goBack();
   await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.ok(page.url().endsWith('#orders'),'browser back closes the record first');
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---------- Wide desktop ----------
  // The page fills the screen (owner, 26 December 2026): the same small gutter on both sides at every desktop width,
  // level with the top bar, in lists and in the sections that used to have a cap of their own.
  for(const width of [1366,1600,2048,2560]){
   const {context,page,errors}=await open({width,height:1000});
   for(const route of ['home','orders','followups','teams','catalogue']){
    await page.goto(origin+'/console#'+route);
    await page.waitForFunction(r=>location.hash==='#'+r&&document.querySelector('#page')?.children.length>0,route);
    const gap=await page.evaluate(()=>{
     const area=document.querySelector('.workspace-body').getBoundingClientRect(),body=document.querySelector('#page').getBoundingClientRect(),bar=getComputedStyle(document.querySelector('.topbar'));
     return {left:Math.round(body.left-area.left),right:Math.round(area.right-body.right),bar:[parseFloat(bar.paddingLeft),parseFloat(bar.paddingRight)]};
    });
    assert.ok(gap.left<=24&&gap.right<=24,`${width} ${route}: the page fills the screen (left ${gap.left}, right ${gap.right})`);
    assert.ok(gap.bar.every(v=>v<=24),`${width} ${route}: the top bar lines up with the page (${gap.bar})`);
    await noSideScroll(page,width+' '+route);
   }
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---------- Phone in landscape and tablet ----------
  // Between the phone and the desktop the console keeps its sidebar and opens records as a dialog; both must fit.
  for(const viewport of [{width:844,height:390},{width:768,height:1024}]){
   const {context,page,errors,shot}=await open(viewport,{isMobile:true,hasTouch:true});
   await page.goto(origin+'/console#home');await page.locator('[data-today="created"] strong').waitFor();
   await noSideScroll(page,viewport.width+' home');await shot('15-home');
   await page.goto(origin+'/console#followups');
   const opener=page.locator('#page [data-ops-followup] [data-action="ops-followup"]').first();await opener.waitFor();
   await noSideScroll(page,viewport.width+' follow-ups');await shot('12-list');
   await opener.click();const sheet=page.locator('#sheet[open]');await sheet.waitFor();
   await sheet.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));const box=await sheet.boundingBox();
   assert.ok(box.y>=0&&box.y+box.height<=viewport.height+1&&box.x>=0&&box.x+box.width<=viewport.width+1,viewport.width+': the record fits the screen');
   await inView(sheet.locator('.sheet-footer .button').last(),page,viewport.width+': the record action');await shot('13-record');
   await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
   assert.ok(page.url().endsWith('#followups'),viewport.width+': back closes the record and stays in the section');
   assert.deepEqual(errors,[]);await context.close();
  }

  // Personal preferences are local. Cancel must roll back, submit must survive refresh.
  {
   const {context,page,errors}=await open({width:320,height:540});
   await page.goto(origin+'/console#orders');
   const trigger=page.locator('.nc-theme-trigger'),form=page.locator('#appearance-form');
   const attr=k=>page.locator('html').getAttribute('data-nc-'+k);
   // Closing a sheet asynchronously rewinds its own history entry. Check the return
   // to orders before opening a new sheet or starting a conflicting reload.
   const backAtOrders=()=>page.waitForFunction(()=>!document.querySelector('#sheet').open&&
    history.state?.nc==='route'&&history.state.route==='orders'&&location.hash==='#orders');
   await trigger.click();
   for(const name of ['minimal','dark','glass']){
    await form.locator('input[value="'+name+'"]').check();
    assert.equal(await attr('style'),name);
    await noSideScroll(page,name+' appearance');
   }
   await page.keyboard.press('Escape');
   await backAtOrders();
   await page.waitForFunction(()=>document.documentElement.dataset.ncStyle==='modern');
   await trigger.click();
   for(const name of ['dark','compact','reduce'])await form.locator('input[value="'+name+'"]').check();
   const save=form.locator('button[type="submit"]');
   await inView(save,page,'appearance save');
   await save.click();
   await backAtOrders();
   await page.reload();await trigger.waitFor();
   for(const [key,value] of [['style','dark'],['density','compact'],['motion','reduce']])assert.equal(await attr(key),value);
   assert.equal(await page.locator('html').getAttribute('data-motion'),'reduced','the rules that read data-motion=reduced follow the setting too');
   await page.locator('.tab-more').click();
   const pin=page.locator('[data-nc-pin]');
   await pin.click();assert.equal(await pin.getAttribute('aria-pressed'),'false');
   await pin.click();assert.equal(await pin.getAttribute('aria-pressed'),'true');
   await page.keyboard.press('Escape');
   assert.deepEqual(errors,[]);
   await context.close();
  }

  // ---------- Home-screen app and resilience ----------
  {
   const {context,page,errors}=await open({width:1280,height:800});
   await page.goto(origin+'/console#home');await page.locator('.workspace').waitFor();
   const href=await page.locator('link[rel="manifest"]').getAttribute('href');
   const manifest=await (await page.request.get(origin+href)).json();
   assert.equal(manifest.display,'standalone');assert.equal(manifest.dir,'rtl');assert.equal(manifest.lang,'ar');
   assert.ok(manifest.start_url.startsWith('/console'),'the icon opens the console');
   assert.ok(manifest.icons.some(i=>i.sizes==='512x512')&&manifest.icons.some(i=>i.purpose==='maskable'));
   assert.ok(await page.locator('link[rel="apple-touch-icon"]').count(),'iPhone gets its home-screen icon');
   const cdp=await context.newCDPSession(page);
   const {installabilityErrors}=await cdp.send('Page.getInstallabilityErrors');
   // Test contexts are incognito, which alone blocks installing; any other reason is a defect of the manifest or page.
   assert.deepEqual(installabilityErrors.map(e=>e.errorId).filter(id=>id!=='in-incognito'),[],'the browser can install the console');
   // A section that fails to draw shows its own error; the session and the rest of the console stay.
   await page.evaluate(()=>{window.breakTeams=true;});
   await page.goto(origin+'/console#teams');
   await page.locator('.workspace').waitFor();
   await page.waitForTimeout(800);
   assert.equal(await page.locator('#login-form').count(),0,'a drawing failure does not sign the administrator out');
   const failure=page.locator('.page-failure');
   await failure.waitFor();
   assert.match(await failure.textContent(),/تعذّر عرض هذا القسم/);
   assert.equal(await failure.locator('details').evaluate(d=>d.open),false,'technical detail stays folded');
   assert.ok(errors.length<=1);
   await context.close();
  }
  console.log('console app shell: phone (390, 320), reduced motion and slow network, desktop (1440, 1920), full width (1366 to 2560), phone landscape and tablet (844, 768), manifest and resilience passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
