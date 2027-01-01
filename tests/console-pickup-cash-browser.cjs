// «هل نقد الكابتن يكفي؟»: the filter of the pickups whose captain is short, the notice in the record, and the choice of a
// captain with his cash beside his name (admin_pickup_cash, 20261231084000_pickup_captain_cash.sql), from the pickups and from the
// balances. The stand-in server below computes the answer by the same rule as the function.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');

const LONG='عبد الرحمن محمد الحموي الدمشقي';
const fixture=()=>{
 const o=window.opts={cash:'ok',figures:true,access:{role:'full'},short:true,...window.opts};
 window.DELIVERY_CONFIG=window.DELIVERY_CONFIG||{};
 const session={user:{id:'admin-test',email:'admin@example.test'},access_token:'fixture'};
 const captains=window.captains=[['fadi','فادي منصور',60000],['samer','سامر الخطيب',1250000],['nizar','نزار شاهين',620000],['rabi','ربيع العلي',480000],['abd',LONG,390000],['huda','مازن الحلبي',900000]].map(([id,name,custody])=>({id,name,custody:o.custody?.[id]??custody,reserved:o.reserved?.[id]||0}));
 const areas=[['a-qadam','القدم','p-dam','fadi'],['a-mazzeh','المزة','p-dam','samer'],['a-barzeh','برزة','p-dam','abd'],['a-midan','الميدان','p-dam','nizar'],['a-kfr','كفرسوسة','p-dam','rabi'],['a-shahba','الشهباء','p-ale','huda']].map(([id,name,province_id,captain_id])=>({id,name,province_id,captain_id,active:true}));
 const provinces=[{id:'p-dam',name:'دمشق',active:true},{id:'p-ale',name:'حلب',active:true}];
 const row=(no,name,area,amount,captain,status='pending')=>{const a=areas.find(x=>x.name===area);return {id:'w-'+no,request_no:no,status,name,recipient_name:name,recipient_phone:'0933000011',amount,fee:10000,net:amount-10000,area_id:a.id,area:a.name,province_id:a.province_id,province:provinces.find(p=>p.id===a.province_id).name,captain_id:captain,captain:captains.find(c=>c.id===captain)?.name||null,requested_at:'2026-12-27T1'+(no%10)+':10:00Z'};};
 const rows=window.rows=[row(1042,'لينا مراد','المزة',400000,null),row(1041,'رنا عيسى','القدم',o.short?250000:50000,'fadi'),row(1040,'نور الهدى عبد الكريم الحلبي','المزة',130000,'rabi'),row(1039,'ميس الشامي','برزة',200000,'abd'),
  row(1038,'سارة خليل','برزة',o.short?250000:50000,'abd'),row(1037,'هبة ناصر','كفرسوسة',220000,'rabi'),row(1036,'دانا سليمان','المزة',300000,'samer'),
  ...Array.from({length:12},(_,i)=>({...row(1000+i,'مستلمة '+(i+1),'المزة',20000,'samer','paid'),requested_at:'2026-11-1'+(i%10)+'T10:00:00Z'}))];
 window.calls=[];window.cashGates=[];window.writeGate=null;window.auth=null;
 window.hold=()=>{o.cash='hold';};window.release=(mode='ok')=>{o.cash=mode;for(const go of window.cashGates.splice(0))go();};
 // The rule of admin_pickup_cash.
 const cash=id=>{
  const w=id&&rows.find(x=>x.id===id),waiting=rows.filter(x=>x.status==='pending'&&x.captain_id).sort((a,b)=>a.request_no-b.request_no);
  if(id&&!w)return {error:{code:'PT400',message:'طلب القبض غير موجود'}};
  if(w&&w.status!=='pending')return {error:{code:'PT409',message:'تمت معالجة طلب القبض'}};
  const sum=list=>list.reduce((n,x)=>n+x.amount,0),upto=x=>sum(waiting.filter(y=>y.captain_id===x.captain_id&&y.request_no<=x.request_no)),cashOf=c=>c.custody-c.reserved,held=c=>cashOf(captains.find(x=>x.id===c));
  const rated=captains.map(c=>{
   const mine=waiting.filter(x=>x.captain_id===c.id&&x!==w),promised=sum(mine),free=cashOf(c)-promised;
   const state=!w?(free>=0?'enough':'short'):free>=w.amount?'enough':cashOf(c)>=w.amount?'promised':'short';
   return {id:c.id,name:c.name,state,promised_count:mine.length,...o.figures&&{custody:c.custody,promised,free,missing:Math.max((w?w.amount:0)-free,0),...c.reserved&&{reserved:c.reserved}}};
  }).sort((a,b)=>['enough','promised','short'].indexOf(a.state)-['enough','promised','short'].indexOf(b.state)||a.name.localeCompare(b.name,'ar'));
  return {data:{figures:o.figures,request:w?{id:w.id,request_no:w.request_no,amount:w.amount,fee:w.fee,captain_id:w.captain_id}:null,captains:rated,
   assigned:waiting.map(x=>({id:x.id,request_no:x.request_no,captain_id:x.captain_id,state:held(x.captain_id)>=upto(x)?'enough':held(x.captain_id)>=x.amount?'promised':'short'}))}};
 };
 const settings={enabled:true,min:1000,fee:10000,manager_rate:0,deputy_rate:0},names=()=>captains.map(({id,name})=>({id,name}));
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:f=>{window.auth=f;return {data:{subscription:{unsubscribe(){}}}};},stopAutoRefresh:()=>{},signOut:async()=>({error:null})},
  from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
  rpc:async(name,args)=>{
   window.calls.push([name,args||null]);let data=[];
   if(o.slow)await new Promise(r=>setTimeout(r,o.slow));
   if(name==='my_access')data=o.access;
   if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
   if(name==='commerce_admin_data')data={categories:[],provinces,areas,audit:[],teams:[],memberships:[],media:[]};
   if(name==='commerce_operations_summary')data={waiting:[],waiting_count:0,reservations:[]};
   if(name==='earnings_admin_overview')data={withdrawals:structuredClone(rows.filter(w=>w.status==='pending').map(({province,province_id,status,recipient_name,...w})=>w)),captains:names(),settings,totals:{},negative:[]};
   if(name==='earnings_admin_pickups'){
    const {p_captain:c,p_province:p,p_status:s}=args||{},scope=rows.filter(w=>(!c||w.captain_id===c)&&(!p||w.province_id===p)),is={pending:w=>w.status==='pending',unassigned:w=>w.status==='pending'&&!w.captain_id,paid:w=>w.status==='paid',rejected:w=>w.status==='rejected',cancelled:()=>false};
    if(s&&!is[s])return {data:null,error:{code:'P0001',message:'حالة غير معروفة'}};
    const found=scope.filter(w=>!s||is[s](w)),n=k=>scope.filter(is[k]).length,open=scope.filter(is.pending);
    data=structuredClone({requests:found,total:found.length,filters:{captain:c||null,province:p||null,status:s||null},captains:names(),filter_captains:names(),provinces,settings,counts:{all:scope.length,pending:n('pending'),unassigned:n('unassigned'),paid:n('paid'),rejected:n('rejected'),cancelled:0,pending_amount:open.reduce((t,w)=>t+w.amount,0),pending_net:open.reduce((t,w)=>t+w.net,0)}});
   }
   if(name==='admin_pickup_cash'){
    if(o.cash==='hold')await new Promise(go=>window.cashGates.push(go));
    if(o.cash==='missing')return {data:null,error:{code:'PGRST202',message:'Could not find the function public.admin_pickup_cash in the schema cache'}};
    if(o.cash==='fail'||o.cash==='fail-one'&&args?.p_request)return {data:null,error:{code:'57014',message:'canceling statement due to statement timeout'}};
    const got=cash(args?.p_request);return {data:got.data??null,error:got.error??null};
   }
   if(name==='earnings_admin_assign_withdrawal'){
    if(window.writeGate)await window.writeGate;
    const w=rows.find(x=>x.id===args.p_id);if(w.status!=='pending')return {data:null,error:{code:'P0001',message:'تمت معالجة طلب السحب سابقاً'}};
    w.captain_id=args.p_captain;w.captain=captains.find(c=>c.id===args.p_captain)?.name||null;data=null;
   }
   return {data,error:null};
  },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
};
const PHONE={width:390,height:844},DESK={width:1440,height:900};
const READER={role:'staff',perms:['console:pickups:read']};
const shots=process.env.CASH_SHOTS;
/** What is written, without the marks of direction. */
const plain=text=>text.replace(/[\u2066-\u2069\u200e\u200f]/g,'').replace(/[\u00a0\s]+/g,' ').trim();

(async()=>{
 const root=path.resolve('dist'),types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
 const server=http.createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost'),file=path.join(root,pathname==='/console'?'console.html':pathname);
  try{const body=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(body);}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const only=process.env.CASH_ONLY?.split('|'),wrong=[];
  const run=async(name,options,steps)=>{
   if(only&&!only.some(part=>name.includes(part)))return;
   const {viewport=PHONE,route='pickups',opts={},motion='reduce'}=options,mobile=viewport.width<=760;
   const context=await browser.newContext({serviceWorkers:'block',viewport,isMobile:mobile,hasTouch:mobile,reducedMotion:motion});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'text/javascript',body:`const LONG=${JSON.stringify(LONG)};window.opts=${JSON.stringify(opts)};(${fixture})();`}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.setDefaultTimeout(8000);
   await page.goto(origin+'/console#'+route);
   const sheet=page.locator('#sheet'),chip=page.locator('[data-action="pickup-status"][data-value="short"]');
   const it={page,sheet,chip,rows:page.locator('#page [data-action="pickup-details"]'),
    open:no=>page.locator(`#page [data-action="pickup-details"][data-value="w-${no}"]`).click(),
    pick:id=>sheet.locator(`.pc-cap:has(input[value="${id}"])`),go:sheet.locator('button[type="submit"]'),said:sheet.locator('[data-pc-said]'),
    writes:()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='earnings_admin_assign_withdrawal').map(c=>c[1])),
    text:async where=>plain(await where.innerText()),
    gates:n=>page.waitForFunction(n=>window.cashGates.length>=n,n),
    wide:async()=>{const [d,s]=await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,(()=>{const s=document.getElementById('sheet');return s.open?s.scrollWidth-s.clientWidth:0;})()]);assert.ok(d<=0&&s<=0,`${name}: nothing scrolls sideways (${d}, ${s})`);},
    // The filter is there before its number is known.
    says:async words=>{await page.waitForFunction(words=>(document.querySelector('[data-action="pickup-status"][data-value="short"]')?.innerText||'').replace(/\s+/g,' ').trim()===words,words).catch(async()=>assert.equal(plain(await chip.innerText()),words));},
    ready:()=>sheet.locator('.pc-list[aria-busy="false"]').waitFor(),
    order:()=>sheet.locator('.pc-list > .pc-rows > [data-captain]').evaluateAll(all=>all.map(x=>x.dataset.captain)),
    async shot(file){if(shots){await page.evaluate(()=>document.fonts.ready.then(()=>0));await page.screenshot({path:path.join(shots,file+'.png')});}}};
   try{await page.waitForSelector(route==='rewards'?'#page [data-value^="earn-assign:"]':'#page [data-action="pickup-status"]');await steps(it);assert.deepEqual(faults,[],name);}
   catch(e){if(process.env.CASH_ALL){wrong.push(name);console.error('FAILED: '+name+': '+e.message.replace(/\s+/g,' ').slice(0,260));return;}console.error('FAILED: '+name);if(shots)await page.screenshot({path:path.join(shots,'failed.png')}).catch(()=>0);throw e;}
   finally{await context.close();}
  };

  await run('the filter, the notice and another captain',{},async({page,says,sheet,chip,rows,open,pick,go,said,writes,text,wide,shot})=>{
   await chip.waitFor();await says('نقد لا يكفي 2');
   const order=await page.locator('[data-action="pickup-status"]').evaluateAll(all=>all.map(b=>b.dataset.value));
   assert.deepEqual(order,['','pending','unassigned','short','paid','rejected','cancelled']);
   await chip.click();await page.waitForFunction(()=>document.querySelectorAll('#page [data-action="pickup-details"]').length===2);
   const asked=await page.evaluate(()=>window.calls.filter(c=>c[0]==='earnings_admin_pickups').at(-1)[1]);assert.equal(asked.p_status,'pending','the server knows «قيد المتابعة», not this filter');
   assert.match(await text(rows.nth(0)),/#1041.*نقد الكابتن لا يكفي الآن/);assert.match(await text(rows.nth(1)),/#1039|#1038/);assert.match(await text(rows.nth(1)),/نقد الكابتن لا يكفي كل طلباته/);
   await wide();await shot('phone-1-short');
   const place=await page.evaluate(()=>{scrollTo(0,140);return scrollY;});
   await open(1041);await sheet.getByRole('heading',{name:/طلب القبض \u2066?#1041/}).waitFor();
   assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي الآن. معه بحسب حسابه 60,000 ل.س والمبلغ 250,000 ل.س.');
   const main=sheet.locator('.sheet-footer .button.primary');assert.equal(await main.count(),1);assert.equal(await text(main),'إعادة الإسناد','one action leads');
   await wide();await shot('phone-2-record');await main.click();
   await sheet.getByRole('heading',{name:/إعادة إسناد طلب القبض \u2066?#1041/}).waitFor();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();
   assert.match(await text(sheet.locator('.sheet-head')),/رنا عيسى · القدم، دمشق/);
   const held=sheet.locator('.pc-held');assert.equal(await text(held),'فادي منصور كابتن المنطقة ينقصه 190,000 ل.س معه 60,000 ل.س');
   assert.equal(await sheet.locator('input[value="fadi"]').count(),0,'who has it is not a choice');
   assert.deepEqual(await sheet.locator('.pc-list > .pc-rows > [data-captain]').evaluateAll(all=>all.map(x=>x.dataset.captain)),['samer','nizar','rabi','abd'],'enough, then alone, then the smallest shortage');
   assert.equal(await sheet.locator('.pc-away [data-captain="huda"]').count(),1);assert.equal(await pick('huda').isVisible(),false,'the captains of another province are folded');
   assert.ok(await go.isDisabled());assert.equal(await text(said),'يلزم اختيار كابتن آخر');
   await pick('rabi').click();assert.equal(await text(said),'ربيع العلي · ينقصه 120,000 ل.س لطلبيه السابقين');assert.equal(await text(go),'إسناد رغم النقص');
   assert.match(await text(pick('rabi')),/وُعد منه لطلبي قبض آخرين − 350,000 ل.س هذا الطلب − 250,000 ل.س ينقصه للطلبين السابقين 120,000 ل.س يسلّم هذا الطلب الآن، ثم لا يكفي ما يبقى معه للطلبين السابقين\./);
   await wide();await shot('phone-4-promised');
   await pick('samer').click();assert.match(await text(pick('samer')),/معه الآن 1,250,000 ل.س وُعد منه لطلب قبض آخر − 300,000 ل.س هذا الطلب − 250,000 ل.س يبقى معه 700,000 ل.س/);
   assert.equal(await text(said),'سامر الخطيب · يبقى معه 700,000 ل.س');assert.equal(await text(go),'إعادة الإسناد');await shot('phone-3-reassign');
   // Two presses while the first one is on its way.
   await page.evaluate(()=>{window.writeGate=new Promise(r=>window.writeDone=r);const b=document.querySelector('#sheet button[type=submit]');b.click();b.click();document.querySelector('#sheet form').requestSubmit?.();});
   await page.evaluate(()=>window.writeDone());
   await page.getByText('أُسند طلب القبض \u2066#1041\u2069 إلى سامر الخطيب.').waitFor();
   assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'samer'}],'one assignment, by the same call');
   await page.waitForFunction(()=>!document.getElementById('sheet').open&&document.querySelectorAll('#page [data-action="pickup-details"]').length===1);
   await says('نقد لا يكفي 1');assert.equal(await chip.getAttribute('aria-selected'),'true');
   const [now,end]=await page.evaluate(()=>[scrollY,document.documentElement.scrollHeight-innerHeight]);assert.ok(Math.abs(now-Math.min(place,end))<=2,`the list stays where it was (${place}, now ${now} of ${end})`);await shot('phone-6-result');
  });

  await run('nobody has enough',{opts:{custody:{samer:390000,nizar:150000,rabi:340000,abd:20000,huda:0,fadi:60000}}},async({page,sheet,open,pick,go,said,writes,text,shot})=>{
   const card=page.locator('#page [data-value="w-1042"]'),top=()=>card.evaluate(x=>Math.round(x.getBoundingClientRect().top));await card.waitFor();await page.evaluate(()=>scrollTo(0,260));const place=await top();
   await open(1042);await sheet.getByRole('button',{name:'إسناد لكابتن'}).click();
   await sheet.getByRole('heading',{name:/^إسناد طلب القبض \u2066?#1042/}).waitFor();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();
   await sheet.locator('.pc-none').waitFor();assert.equal(await text(sheet.locator('.pc-none')),'لا كابتن في دمشق يكفي نقده الآن. كابتن المنطقة أولًا، ثم الأقرب إلى المبلغ.');
   assert.equal(await sheet.locator('.pc-list > .pc-rows > [data-captain]').first().getAttribute('data-captain'),'samer','the captain of the area first');
   assert.equal(await text(said),'يلزم اختيار كابتن');await pick('nizar').click();
   assert.match(await text(pick('nizar')),/ينقصه 250,000 ل.س الإسناد ممكن، ولا يسلّم المبلغ قبل أن يحصّل 250,000 ل.س على الأقل\./);assert.equal(await text(go),'إسناد رغم النقص');await shot('phone-5-not-enough');
   await go.click();await page.getByText('أُسند طلب القبض \u2066#1042\u2069 إلى نزار شاهين.').waitFor();assert.deepEqual(await writes(),[{p_id:'w-1042',p_captain:'nizar'}],'a warning, never a block');
   await page.waitForFunction(()=>/نزار شاهين/.test(document.querySelector('#page [data-value="w-1042"]')?.textContent||'')&&!document.querySelector('.pickup-loading'));assert.ok(Math.abs(await top()-place)<=2,'its card is where it was pressed');
  });

  await run('the office',{},async({page,sheet,open,pick,go,writes,text})=>{
   await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await pick('').click();assert.equal(await text(go),'إرجاع الطلب للمكتب');
   await go.click();await page.getByText('أُلغي إسناد طلب القبض \u2066#1041\u2069، ويُصرف من المكتب.').waitFor();assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:null}]);
  });

  await run('no pickup is short',{opts:{short:false}},async({page,says,chip,rows,text,shot})=>{
   await chip.waitFor();await says('نقد لا يكفي 0');await chip.click();
   await page.getByText('لا نتائج مطابقة').waitFor();assert.equal(await rows.count(),0);await shot('phone-zero');
   await page.locator('#page').getByRole('button',{name:'مسح البحث والفلاتر'}).click();await rows.nth(5).waitFor();
  });

  // Slow: the amount and the names first; the words land in their places and nothing moves.
  await run('a slow answer',{},async({page,sheet,chip,open,pick,go,said,text,gates,shot})=>{
   await chip.waitFor();await open(1041);await page.evaluate(()=>window.hold());await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();
   await gates(1);await sheet.getByRole('heading',{name:/إعادة إسناد/}).waitFor();await page.waitForTimeout(450);
   assert.match(await text(sheet.locator('.pc-need')),/المبلغ الكامل 250,000 ل.س/);assert.ok(await pick('samer').getByText('سامر الخطيب').isVisible());
   assert.equal(await sheet.getByText('جارٍ قراءة النقد…').isVisible(),true);await shot('phone-slow');
   const boxes=()=>sheet.evaluate(s=>[...s.querySelectorAll('.pc-held,.pc-cap,.pc-away summary,.pc-list h3')].filter(x=>x.getClientRects().length).map(x=>{const r=x.getBoundingClientRect();return [x.dataset.captain||x.className||x.tagName,Math.round(r.top),Math.round(r.height)];}));
   const before=await boxes();await page.evaluate(()=>window.release());await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();
   assert.deepEqual(await boxes(),before,'nothing jumps when the words arrive');
   // Chosen before the answer: the choice stays, and an assignment does not wait for it.
   await page.evaluate(()=>window.hold());await sheet.locator('.record-back').click();await sheet.getByRole('heading',{name:/^طلب القبض \u2066?#1041/}).waitFor();
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await gates(1);await pick('samer').click();assert.equal(await go.isDisabled(),false);assert.equal(await text(said),'سامر الخطيب');
   await page.evaluate(()=>window.release());await pick('samer').getByText('يبقى معه').waitFor();assert.equal(await text(said),'سامر الخطيب · يبقى معه 700,000 ل.س');
  });

  await run('a failed read',{opts:{cash:'fail-one'}},async({page,sheet,chip,open,pick,go,writes,text,wide,shot})=>{
   await chip.waitFor();await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();
   await sheet.getByText('تعذّر عرض النقد').waitFor();assert.equal(await sheet.locator('[data-captain]').count(),5,'the names as today');
   assert.doesNotMatch(await text(sheet.locator('.pc-list')),/معه|ينقصه|يكفي|المبالغ من/);await wide();await shot('phone-failed');
   await page.evaluate(()=>{window.opts.cash='ok';});await sheet.getByRole('button',{name:'إعادة المحاولة'}).click();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();
   assert.equal(await sheet.getByText('تعذّر عرض النقد').count(),0);
   await page.evaluate(()=>{window.opts.cash='fail-one';});await sheet.locator('.record-back').click();await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.getByText('تعذّر عرض النقد').waitFor();
   await pick('nizar').click();assert.equal(await text(go),'إعادة الإسناد');await go.click();
   await page.getByText('أُسند طلب القبض \u2066#1041\u2069 إلى نزار شاهين.').waitFor();assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'nizar'}]);
  });
  await run('a failed read of the list',{opts:{cash:'fail'}},async({page,says,chip,rows,text,wide,shot})=>{
   const told=page.locator('.pc-fail');await told.waitFor();assert.match(await text(told),/تعذّر عرض النقد/);await rows.nth(6).waitFor();assert.equal(await text(chip),'نقد لا يكفي —','unknown is not zero');
   await chip.click();assert.equal(await page.getByText('لا نتائج مطابقة').count(),0,'it never says that none is short');await wide();await shot('phone-list-failed');
   await page.evaluate(()=>{window.opts.cash='ok';});await told.getByRole('button',{name:'إعادة المحاولة'}).click();
   await page.waitForFunction(()=>document.querySelectorAll('#page [data-action="pickup-details"]').length===2);await says('نقد لا يكفي 2');assert.equal(await told.count(),0);
  });

  // The server as it is until the migration is applied: the console as it is today.
  for(const [viewport,route] of [[PHONE,'pickups'],[DESK,'pickups'],[DESK,'rewards']])await run('a server without the function, '+route+' '+viewport.width,{viewport,route,opts:{cash:'missing'}},async({page,sheet,chip,open,writes,text})=>{
   if(route==='pickups'){
    await page.locator('#page [data-action="pickup-details"]').first().waitFor();await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_pickup_cash'));await page.waitForTimeout(300);
    assert.equal(await chip.count(),0);await open(1041);await sheet.getByRole('heading',{name:/طلب القبض \u2066?#1041/}).waitFor();
    assert.equal(await sheet.locator('.sheet-footer .record-close').count(),1);assert.equal(await sheet.locator('.sheet-footer.pc-lead').count(),0);
   }
   assert.equal(await page.locator('.pc-fail,.pc-note').count(),0);assert.doesNotMatch(await text(page.locator('body')),/نقد الكابتن|تعذّر عرض النقد|نقد لا يكفي/);
   await (route==='pickups'?sheet.getByRole('button',{name:'إعادة الإسناد'}):page.locator('#page [data-value="earn-assign:w-1041"]')).click();
   await sheet.getByLabel('الكابتن',{exact:true}).selectOption('nizar');await sheet.getByRole('button',{name:'حفظ التعديل'}).click();await page.getByText('حُفظت التغييرات على الخادم.').waitFor();
   assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'nizar'}]);
   await page.waitForTimeout(150);assert.equal((await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_pickup_cash').length)),1,'asked once');
  });

  for(const when of ['read','write'])await run('someone was faster, seen by the '+when,{},async({page,says,sheet,chip,open,pick,go,text})=>{
   await chip.waitFor();await open(1041);const taken=()=>page.evaluate(()=>{const w=window.rows.find(x=>x.request_no===1041);w.status='paid';});
   if(when==='read')await taken();await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();
   if(when==='write'){await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();await pick('samer').click();await taken();await go.click();}
   await page.getByText('تمت معالجة طلب القبض').waitFor();await page.waitForFunction(()=>!document.getElementById('sheet').open);
   await page.waitForFunction(()=>/تم الصرف/.test(document.querySelector('#page [data-value="w-1041"]')?.textContent||''));await says('نقد لا يكفي 1');
  });
  await run('another captain was given meanwhile',{},async({page,sheet,chip,open,text})=>{
   await chip.waitFor();await open(1041);await page.evaluate(()=>{const w=window.rows.find(x=>x.request_no===1041);w.captain_id='nizar';w.captain='نزار شاهين';});
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.getByText('أُسند الطلب إلى نزار شاهين قبل قليل.').waitFor();
   assert.match(await text(sheet.locator('.pc-held')),/نزار شاهين/);assert.equal(await sheet.locator('input[value="nizar"]').count(),0);assert.equal(await sheet.locator('input[value="fadi"]').count(),1);
   await sheet.locator('.record-back').click();await sheet.locator('.transfer-facts').getByText('الكابتن نزار شاهين').waitFor();assert.equal(await sheet.locator('.pc-note').count(),0,'the record under it says so too');
  });

  // Without the finance section: words, and no figure of a captain anywhere in the page.
  await run('an account without finance',{opts:{figures:false,custody:{fadi:60777,samer:1250777,nizar:620777,rabi:480777,abd:390777,huda:900777},access:{role:'staff',perms:['console:pickups:write']}}},async({page,says,sheet,chip,open,pick,go,said,text,shot})=>{
   // The marks of the build are not of the page: its number is the second of its commit, and 1798767770 has 777 in it.
   const clean=async()=>assert.doesNotMatch(await page.evaluate(()=>{const all=document.documentElement.cloneNode(true);all.querySelectorAll('meta[name="source-commit"],meta[name="diagnostics-build"]').forEach(x=>x.remove());return all.outerHTML.replace(/[,\u00a0]/g,'');}),/777|223\b/,'no figure of a captain');
   await chip.waitFor();await says('نقد لا يكفي 2');await clean();await open(1041);assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي الآن.');
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();
   assert.match(await text(sheet.locator('.pc-held')),/عهدته لا تكفي/);assert.match(await text(pick('rabi')),/يكفي لهذا الطلب فقط/);
   await pick('rabi').click();assert.equal(await text(said),'ربيع العلي · يكفي لهذا الطلب فقط');assert.equal(await text(go),'إسناد رغم النقص');await clean();await shot('phone-no-finance');
  });
  await run('an account that only reads pickups',{opts:{access:READER,figures:false}},async({page,says,sheet,chip,open,text})=>{
   await chip.waitFor();await says('نقد لا يكفي 2');await open(1041);assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي الآن.');
   const seen=await sheet.locator('.sheet-footer .button').evaluateAll(all=>all.filter(b=>b.getClientRects().length).map(b=>b.textContent.trim()));assert.deepEqual(seen,['إغلاق'],'nothing to assign, and a way out');
   await page.evaluate(()=>document.querySelector('#sheet [data-action="edit"]')?.click());assert.equal(await sheet.locator('form').count(),0);
  });

  // An answer that comes after the window was left draws nothing.
  await run('late answers',{viewport:DESK},async({page,sheet,chip,open,gates})=>{
   await chip.waitFor();const start=async()=>{await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await gates(1);};
   await page.evaluate(()=>window.hold());await start();await sheet.locator('[data-action="close"]').first().click();await page.waitForFunction(()=>!document.getElementById('sheet').open);
   await open(1042);await sheet.getByRole('heading',{name:/^طلب القبض \u2066?#1042/}).waitFor();const kept=await sheet.innerHTML();
   await page.evaluate(()=>window.release());await page.waitForTimeout(200);assert.equal(await sheet.innerHTML(),kept,'the record that is open now stays as it is');
   await page.evaluate(()=>window.hold());await start();await page.evaluate(()=>{location.hash='#coverage';});await page.waitForFunction(()=>document.getElementById('main').dataset.route==='coverage');
   await page.evaluate(()=>window.release('taken'));await page.waitForTimeout(200);assert.equal(await sheet.evaluate(s=>s.open),false);assert.equal(await page.locator('.pc-cap').filter({visible:true}).count(),0);
   await page.evaluate(()=>{window.opts.cash='ok';location.hash='#pickups';});await chip.waitFor();await page.evaluate(()=>window.hold());await start();
   await page.evaluate(()=>window.auth?.('SIGNED_OUT',null));await page.locator('.login-page').waitFor();await page.evaluate(()=>window.release());await page.waitForTimeout(200);
   assert.equal(await page.locator('.login-page').count(),1);assert.equal(await sheet.evaluate(s=>s.open),false);
  });

  await run('beside the list on a desktop',{viewport:DESK},async({page,says,sheet,chip,pick,go,text,wide,shot})=>{
   await chip.waitFor();const row=page.locator('#page [data-pickup-row="w-1041"]');await row.locator('.amount').click();
   await sheet.getByRole('heading',{name:/طلب القبض \u2066?#1041/}).waitFor();assert.ok(await sheet.evaluate(s=>s.classList.contains('docked')),'the whole row opens it, beside the list');assert.ok(await row.evaluate(r=>'current' in r.dataset));
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();await pick('samer').click();assert.ok(await row.evaluate(r=>'current' in r.dataset));await wide();await shot('desktop');
   await sheet.getByRole('button',{name:'رجوع',exact:true}).last().click();await sheet.getByRole('heading',{name:/^طلب القبض \u2066?#1041/}).waitFor();
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();await pick('samer').click();await go.click();
   await page.getByText('أُسند طلب القبض \u2066#1041\u2069 إلى سامر الخطيب.').waitFor();await page.waitForFunction(()=>/1\s*$/.test(document.querySelector('[data-action="pickup-status"][data-value="short"]')?.textContent||''));
   // The record beside its list follows a list that was read again.
   await page.locator('#page [data-pickup-row="w-1039"] h3').click();await sheet.locator('.pc-note').waitFor();await page.evaluate(()=>{window.captains.find(c=>c.id==='abd').custody=5000000;});
   await page.getByRole('button',{name:'تحديث القبض',exact:true}).click();await sheet.locator('.pc-note').waitFor({state:'detached'});await says('نقد لا يكفي 0');
  });
  await run('from the balances',{viewport:DESK,route:'rewards'},async({page,sheet,pick,go,writes,shot})=>{
   await page.locator('#page [data-value="earn-assign:w-1041"]').click();await sheet.getByRole('heading',{name:/إعادة إسناد طلب القبض \u2066?#1041/}).waitFor();
   assert.ok(await sheet.evaluate(s=>s.classList.contains('docked')));await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('samer').getByText('يكفي',{exact:true}).waitFor();assert.equal(await pick('huda').isVisible(),false);await shot('desktop-balances');
   await pick('samer').click();await go.click();await page.getByText('أُسند طلب القبض \u2066#1041\u2069 إلى سامر الخطيب.').waitFor();
   assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'samer'}]);await page.waitForFunction(()=>/مع الكابتن سامر الخطيب/.test(document.querySelector('#page [data-pickup-row="w-1041"]')?.textContent||''));
  });
  await run('from the balances on a phone, before the server said it knows',{route:'rewards',opts:{cash:'hold'}},async({page,sheet,pick,gates})=>{
   await gates(1);await page.locator('#page [data-value="earn-assign:w-1041"]').click();await sheet.getByRole('heading',{name:/إعادة إسناد طلب القبض \u2066?#1041/}).waitFor();
   await pick('samer').click();await page.evaluate(()=>window.release());await pick('samer').getByText('يبقى معه').waitFor();
  });
  await run('from the balances, and the server turns out not to know it',{route:'rewards',opts:{cash:'hold'}},async({page,sheet,pick,gates,writes})=>{
   await gates(1);await page.locator('#page [data-value="earn-assign:w-1041"]').click();await pick('nizar').click();await page.evaluate(()=>window.release('missing'));
   const field=sheet.getByLabel('الكابتن',{exact:true});await field.waitFor();assert.equal(await field.inputValue(),'nizar','what was chosen stays chosen');
   await sheet.getByRole('button',{name:'حفظ التعديل'}).click();await page.getByText('حُفظت التغييرات على الخادم.').waitFor();assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'nizar'}]);
  });

  // ---- after the review of the first screens ----
  const NOBODY={samer:390000,nizar:150000,rabi:340000,abd:20000,huda:0,fadi:60000};
  await run('01 what he must collect for this pickup',{opts:{custody:{...NOBODY,abd:-5000}}},async({sheet,chip,open,pick,said,text,ready,order})=>{
   await chip.waitFor();await open(1042);await sheet.getByRole('button',{name:'إسناد لكابتن'}).click();await ready();
   assert.match(await text(pick('samer')),/ينقصه 10,000 ل.س/,'without his other pickups');assert.deepEqual(await order(),['samer','rabi','nizar','fadi','abd'],'the area, then the nearest to the amount');
   assert.match(await text(pick('abd')),/ينقصه 405,000 ل.س لا نقد معه/,'a balance below zero counts as it is');
   await pick('samer').click();assert.equal(await text(said),'سامر الخطيب · ينقصه 10,000 ل.س');assert.match(await text(pick('samer')),/ينقصه لكل طلباته 310,000 ل.س .*قبل أن يحصّل 10,000 ل.س على الأقل/);
  });
  await run('02 the sentence of the record',{opts:{custody:{fadi:-5000}}},async({page,sheet,chip,open,text})=>{
   await chip.waitFor();await open(1041);assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي الآن. لا نقد معه بحسب حسابه، والمبلغ 250,000 ل.س.');
   await sheet.getByRole('button',{name:'رجوع',exact:true}).first().click();await page.waitForFunction(()=>!document.getElementById('sheet').open);
   await open(1039);assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي كل طلباته. معه بحسب حسابه 390,000 ل.س، وطلباته كلها 450,000 ل.س ومنها هذا الطلب.');
  });
  await run('03 the explanation is read first',{},async({sheet,chip,open,text,ready})=>{
   await chip.waitFor();await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();
   const about=sheet.locator('.pc-list .pc-about'),box=await about.boundingBox(),foot=await sheet.locator('.sheet-footer').boundingBox(),first=await sheet.locator('.pc-list .pc-cap').first().boundingBox();
   assert.equal(await text(about),'المبالغ من حساب الكابتن لدى الشركة، وليست عدًّا لما في يده.');assert.ok(box.y+box.height<foot.y&&box.y<first.y,'over the captains, in sight without a scroll');
   assert.match(await text(sheet.locator('.pc-form > .sheet-body > .pc-about')),/^يصل إشعار إلى الكابتن عند الإسناد\.$/);
  });
  // The list's own read failed, so nothing says the order before the answer.
  for(const figures of [true,false])await run('04 the order after a late answer, '+(figures?'figures':'words'),{opts:{cash:'fail',figures},motion:'no-preference'},async({page,sheet,open,pick,gates,ready,order,shot})=>{
   await page.locator('.pc-fail').waitFor();const start=async()=>{await page.evaluate(()=>window.hold());await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await gates(1);await page.waitForTimeout(450);};
   await start();const before=await order();await page.evaluate(()=>window.release());await ready();const sorted=await order();assert.notDeepEqual(sorted,before);assert.deepEqual(sorted.slice(0,2),['samer','nizar'],'untouched: sorted once');
   assert.ok(await sheet.evaluate(s=>s.getAnimations({subtree:true}).some(a=>a.effect.target.matches('.pc-cap'))),'with a short move');const sort=sheet.getByRole('button',{name:'ترتيب بحسب النقد'});assert.equal(await sort.count(),0);
   await sheet.locator('.record-back').click();await sheet.getByRole('heading',{name:/^طلب القبض/}).waitFor();await page.evaluate(()=>window.hold());await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await gates(1);await page.waitForTimeout(450);
   const rows=await order();await pick('abd').click();await page.evaluate(()=>window.release());await ready();assert.deepEqual(await order(),rows,'touched: the rows stay');if(figures)await shot('phone-late-order');
   await sort.click();assert.deepEqual(await order(),sorted);assert.equal(await pick('abd').locator('input').isChecked(),true);assert.equal(await page.evaluate(()=>document.activeElement.closest('.pc-ask')&&document.activeElement.tagName),'H3');assert.equal(await sort.count(),0);
  });
  await run('05 a record that left its list',{viewport:DESK},async({page,sheet,chip,open,pick,text,ready,shot})=>{
   const gone=sheet.getByText('تغيّر هذا الطلب أو لم يعد ضمن القائمة.'),filter=name=>page.locator('.pickup-status-tabs').getByRole('tab',{name}).click(),acts=()=>sheet.locator('.sheet-footer .button').evaluateAll(all=>all.filter(b=>b.getClientRects().length).map(b=>b.textContent.trim()));
   await chip.waitFor();await open(1041);await sheet.locator('.pc-note').waitFor();await filter(/المصروفة/);await gone.waitFor();assert.deepEqual(await acts(),['إغلاق'],'nothing is decided from it');assert.equal(await sheet.locator('.pc-note').count(),1);await shot('desktop-gone');
   await filter(/^الكل/);await gone.waitFor({state:'detached'});assert.ok((await acts()).includes('إعادة الإسناد'),'back in the list, as it was');
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await pick('nizar').click();await filter(/المصروفة/);await page.waitForFunction(()=>!document.querySelector('.pickup-loading')&&!document.querySelector('#page [data-pickup-row="w-1041"]'));await page.waitForTimeout(150);
   assert.equal(await pick('nizar').locator('input').isChecked(),true,'a choice over it is left alone');await sheet.locator('.sheet-footer').getByRole('button',{name:'رجوع',exact:true}).click();await gone.waitFor();
  });
  for(const viewport of [PHONE,DESK,{width:320,height:640}])await run('06 the first answer moves nothing, '+viewport.width,{viewport,opts:{cash:'hold'}},async({page,says,sheet,chip,gates,text,shot})=>{
   await gates(1);await page.locator('#page [data-action="pickup-details"][data-value="w-1036"]').waitFor();assert.equal(await text(chip),'نقد لا يكفي —','its place is there from the first drawing');await shot('first-'+viewport.width);
   const at=()=>page.evaluate(()=>[...document.querySelectorAll('#page [data-action="pickup-details"]')].map(x=>[x.dataset.value,Math.round(x.getBoundingClientRect().top),Math.round(x.getBoundingClientRect().height)].join()).concat([...document.querySelectorAll('[data-action="pickup-status"]')].map(b=>b.dataset.value+'@'+Math.round(b.getBoundingClientRect().left))));
   const before=await at();await page.evaluate(()=>window.release());await page.locator('#page').getByText('نقد الكابتن لا يكفي الآن').waitFor();assert.deepEqual(await at(),before);await says('نقد لا يكفي 2');
   // Read again, the cards without a mark take their own height.
   await page.getByRole('button',{name:'تحديث القبض',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.pickup-loading')&&!document.querySelector('.pc-mark.is-empty'));
  });
  await run('07 the pressed captain keeps his place',{},async({page,sheet,chip,open,pick,ready})=>{
   await chip.waitFor();await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await pick('samer').click();
   const top=id=>pick(id).evaluate(x=>x.getBoundingClientRect().top),press=async id=>{const y=await top(id);await page.touchscreen.tap(180,y+20);await page.waitForFunction(id=>document.querySelector(`#sheet input[value="${id}"]`).checked,id);return y;};
   await sheet.evaluate(s=>{const row=s.querySelector('[data-captain=nizar]');s.scrollTop+=row.getBoundingClientRect().top-s.querySelector('.sheet-head').getBoundingClientRect().bottom-30;});
   const was=await press('nizar');assert.ok(Math.abs(await top('nizar')-was)<=1,`it stays under the finger (${was}, now ${await top('nizar')})`);
   await sheet.evaluate(s=>{const row=s.querySelector('[data-captain=abd]');s.scrollTop+=row.getBoundingClientRect().top-s.querySelector('.sheet-footer').getBoundingClientRect().top+50;});await press('abd');
   await page.waitForFunction(()=>document.querySelector('#sheet [data-captain=abd]').getBoundingClientRect().bottom<=document.querySelector('#sheet .sheet-footer').getBoundingClientRect().top);
  });
  for(const viewport of [PHONE,DESK])await run('08 the number keeps its sign, '+viewport.width,{viewport},async({page,sheet,chip,open,pick,go,ready})=>{
   // Every «#1041» on the page stands in its own left-to-right run, or between the marks of one.
   const bare=()=>page.evaluate(()=>{const out=[],walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walk.nextNode()){const n=walk.currentNode;if(/#\d{4}/.test(n.data)&&n.parentElement.getClientRects().length&&!n.parentElement.closest('bdi')&&/(^|[^\u2066])#\d{4}/.test(n.data))out.push(n.data.trim());}return out;});
   await chip.waitFor();assert.deepEqual(await bare(),[]);await open(1041);await sheet.locator('.pc-note').waitFor();assert.deepEqual(await bare(),[]);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();assert.deepEqual(await bare(),[]);
   await pick('samer').click();await go.click();await page.getByText('إلى سامر الخطيب.').waitFor();assert.deepEqual(await bare(),[]);
  });
  await run('09 the filter never says a false zero',{viewport:DESK},async({page,says,chip,text})=>{
   const province=page.locator('#page [data-filter="province"]'),idle=()=>page.waitForFunction(()=>!document.querySelector('.pickup-loading'));
   await chip.waitFor();await province.selectOption('p-dam');await idle();await says('نقد لا يكفي 2');
   await page.evaluate(()=>{window.opts.slow=500;});await province.selectOption('p-ale');assert.equal(await text(chip),'نقد لا يكفي —','while the rows of the province are on their way');await idle();await says('نقد لا يكفي 0');
   await page.evaluate(()=>{window.opts.slow=0;});await province.selectOption('p-dam');await idle();await page.locator('.pickup-status-tabs').getByRole('tab',{name:/المصروفة/}).click();await idle();assert.equal(await text(chip),'نقد لا يكفي —','the paid ones do not say it');
  });
  await run('10 nothing waits for the cash',{},async({page,chip,rows,gates})=>{
   await chip.waitFor();const most=550+await page.evaluate(()=>{window.hold();window.calls.length=0;return (window.opts.slow||0)*1.3;});
   for(const [name,n] of [['المصروفة',12],['المرفوضة',0],['الملغاة',0]]){const from=Date.now();await page.locator('.pickup-status-tabs').getByRole('tab',{name:new RegExp(name)}).click();await page.waitForFunction(n=>!document.querySelector('.pickup-loading')&&document.querySelectorAll('#page [data-action="pickup-details"]').length===n,n);assert.ok(Date.now()-from<most,name+' waited '+(Date.now()-from));}
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_pickup_cash').length),0,'nor is it read for them');
   const from=Date.now();await page.locator('.pickup-status-tabs').getByRole('tab',{name:/قيد المتابعة/}).click();await page.waitForFunction(()=>!document.querySelector('.pickup-loading')&&document.querySelectorAll('#page [data-action="pickup-details"]').length===7);assert.ok(Date.now()-from<most,'pending waited '+(Date.now()-from));await gates(1);
  });
  await run('11 focus after trying again',{opts:{cash:'fail'}},async({page,sheet,open,ready})=>{
   const told=page.locator('.pc-fail');await told.waitFor();await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await sheet.getByText('تعذّر عرض النقد').waitFor();await page.evaluate(()=>{window.opts.cash='ok';});
   await sheet.getByRole('button',{name:'إعادة المحاولة'}).click();await ready();assert.equal(await page.evaluate(()=>document.activeElement.textContent),'إسناده إلى');
   await sheet.locator('.record-back').click();await sheet.getByRole('heading',{name:/^طلب القبض/}).waitFor();await page.goBack();await page.waitForFunction(()=>!document.getElementById('sheet').open);
   await told.getByRole('button',{name:'إعادة المحاولة'}).click();await told.waitFor({state:'detached'});await page.waitForFunction(()=>/^H[12]$/.test(document.activeElement.tagName));
  });
  await run('11 the ring, the large text and the dots',{viewport:{width:320,height:640}},async({page,sheet,chip,open,pick,ready,wide,shot})=>{
   // A dot between two parts never stands alone at the end of a line.
   const ends=where=>page.evaluate(where=>{const out=[],range=document.createRange();for(const root of document.querySelectorAll(where)){const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),chars=[];while(walk.nextNode()){const n=walk.currentNode;for(let i=0;i<n.data.length;i++)if(/\S/.test(n.data[i])){range.setStart(n,i);range.setEnd(n,i+1);const r=range.getBoundingClientRect();if(r.height)chars.push([n.data[i],r.top,r.bottom]);}}chars.forEach(([c,,bottom],i)=>{if(c==='·'&&chars[i+1]&&chars[i+1][1]>=bottom-2)out.push(root.textContent.trim().slice(0,60));});}return out;},where);
   await chip.waitFor();for(const type of ['normal','large']){
    await page.evaluate(type=>{document.documentElement.dataset.type=type;},type);await wide();assert.deepEqual(await ends('#page [data-pickup-row] .record-card-meta'),[]);
    await open(1039);await sheet.locator('.pc-note').waitFor();await wide();await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await pick('rabi').click();await wide();
    assert.deepEqual(await ends('#sheet .pc-line,#sheet .pc-need small,#sheet .sheet-head p,#sheet .pc-foot p'),[],type);
    const size=await pick('nizar').locator('b').evaluate(b=>parseFloat(getComputedStyle(b).fontSize));assert.ok(type==='normal'?size===16:size>=18,'the large text applies');
    if(type==='large')await shot('width-320-large');
    await sheet.locator('.record-back').click();await sheet.getByRole('heading',{name:/^طلب القبض/}).waitFor();await sheet.locator('.record-back').click();await page.waitForFunction(()=>!document.getElementById('sheet').open);
   }
   await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await sheet.locator('.record-back').focus();for(let i=0;i<4&&!await page.evaluate(()=>document.activeElement.matches('.pc-cap input'));i++)await page.keyboard.press('Tab');
   const ring=await page.evaluate(()=>{const i=document.activeElement;return [getComputedStyle(i.closest('.pc-cap')).outlineStyle,getComputedStyle(i.closest('label')).outlineStyle];});assert.deepEqual(ring,['solid','none'],'round the whole card');
  });
  await run('11 nobody has enough, and it was not expected',{},async({page,sheet,chip,open,pick,gates,ready})=>{
   await chip.waitFor();await open(1042);await page.evaluate(custody=>{for(const c of window.captains)c.custody=custody[c.id];window.hold();},NOBODY);await sheet.getByRole('button',{name:'إسناد لكابتن'}).click();await gates(1);
   const before=await sheet.locator('.pc-list>.pc-rows').boundingBox();await page.evaluate(()=>window.release());await ready();const box=await sheet.locator('.pc-none').boundingBox(),now=await sheet.locator('.pc-list>.pc-rows').boundingBox();
   assert.ok(box.y>=now.y+now.height,'under the captains');assert.equal(Math.round(now.y),Math.round(before.y));
  });
  await run('12 somebody else reassigned it while the window was open',{},async({page,sheet,chip,open,pick,go,writes,said,text,ready,shot})=>{
   const give=(id,name)=>page.evaluate(([id,name])=>{const w=window.rows.find(x=>x.request_no===1041);w.captain_id=id;w.captain=name;},[id,name]);
   await chip.waitFor();await open(1041);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await pick('nizar').click();await give('samer','سامر الخطيب');await go.click();
   await sheet.getByText('أُسند الطلب إلى سامر الخطيب قبل قليل.').waitFor();assert.deepEqual(await writes(),[],'not saved');assert.equal(await pick('nizar').locator('input').isChecked(),true,'the choice is kept');assert.match(await text(said),/^نزار شاهين · يبقى معه/);await shot('phone-changed');assert.equal(await go.isDisabled(),false);
   await go.click();await page.getByText('أُسند طلب القبض \u2066#1041\u2069 إلى نزار شاهين.').waitFor();assert.deepEqual(await writes(),[{p_id:'w-1041',p_captain:'nizar'}]);
  });
  await run('12 no answer in time does not stop an assignment',{},async({page,sheet,chip,open,pick,go,writes,ready})=>{
   await chip.waitFor();await open(1040);await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();await pick('nizar').click();await page.evaluate(()=>window.hold());await go.click();await page.getByText('أُسند طلب القبض \u2066#1040\u2069 إلى نزار شاهين.').waitFor();assert.equal((await writes()).length,1);
  });
  await run('13 cash held by a transfer',{opts:{reserved:{fadi:20000,samer:900000}}},async({sheet,chip,open,pick,said,text,ready,order,shot})=>{
   await chip.waitFor();await open(1041);assert.equal(await text(sheet.locator('.pc-note')),'نقد الكابتن لا يكفي الآن. معه بحسب حسابه 60,000 ل.س، ومنه 20,000 ل.س محجوز لتحويل، والمبلغ 250,000 ل.س.');
   await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();await ready();assert.match(await text(sheet.locator('.pc-held')),/ينقصه 210,000 ل.س/);assert.deepEqual(await order(),['nizar','rabi','samer','abd'],'he can hand over 350,000 of his 1,250,000');
   assert.match(await text(pick('samer')),/يكفي لهذا الطلب فقط معه 1,250,000 ل.س · محجوز منه 900,000 ل.س · وُعد منه 300,000 ل.س/);await pick('samer').click();assert.equal(await text(said),'سامر الخطيب · ينقصه 200,000 ل.س لطلبه السابق');
   assert.match(await text(pick('samer')),/معه الآن 1,250,000 ل.س محجوز لتحويل إلى كابتن آخر − 900,000 ل.س وُعد منه لطلب قبض آخر − 300,000 ل.س هذا الطلب − 250,000 ل.س ينقصه للطلب السابق 200,000 ل.س/,'the sum adds up');await shot('phone-transfer');
  });

  for(const [w,h] of [[320,640],[768,1024],[1920,1080]])await run('width '+w,{viewport:{width:w,height:h}},async({page,sheet,chip,open,pick,wide,shot})=>{
   await chip.waitFor();await wide();await open(1039);await sheet.locator('.pc-note').waitFor();await wide();await sheet.getByRole('button',{name:'إعادة الإسناد'}).click();
   await sheet.locator('.pc-list[aria-busy="false"]').waitFor();await pick('rabi').getByText('يكفي لهذا الطلب فقط').waitFor();await pick('rabi').click();await wide();
   const small=await sheet.evaluate(s=>[...s.querySelectorAll('button,.pc-cap label,summary')].filter(b=>b.getClientRects().length).map(b=>[b.textContent.trim().slice(0,20),Math.round(b.getBoundingClientRect().height)]).filter(x=>x[1]<44));
   if(w<=760)assert.deepEqual(small,[],'every target is 44px or more');await shot('width-'+w);
  });
  if(wrong.length)throw Error(wrong.length+' failed');
  console.log('Console pickup cash passed the filter, the notice, both doors, the states without an answer, words without figures, late answers and five widths.');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1);});
