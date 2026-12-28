// Captain operations in the console (follow-ups, decision requests, round closings, order edit log) against local,
// synthetic server responses. Nothing here reaches a real service.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const fixture=`
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 window.calls=[];
 const future=h=>new Date(Date.now()+h*36e5).toISOString(),past=h=>new Date(Date.now()-h*36e5).toISOString();
 const followups=[
  {id:'f1',order_id:'o1',order_no:501,customer:'زبون مؤجل',captain:'كابتن المزة',area:'المزة',province:'دمشق',order_status:'no_answer',kind:'postpone',
   due_at:future(2),deliver_from:'2026-12-02T07:00:00Z',deliver_to:'2026-12-02T10:00:00Z',confirmed:false,reason:'customer_request',note:'يفضّل المساء',
   shared_note:'موعد مقترح',postpone_count:3,escalated:true,due:false,delivery_due:false,
   events:[{kind:'changed',actor_kind:'captain',at:past(1),data:{deliver_from:'2026-12-02T07:00:00Z',deliver_to:'2026-12-02T10:00:00Z',confirmed:false,reason:'customer_request'}},
    {kind:'created',actor_kind:'captain',at:past(30),data:{deliver_from:'2026-12-01T07:00:00Z',deliver_to:'2026-12-01T09:00:00Z',confirmed:true}}]},
  {id:'f2',order_id:'o2',order_no:502,customer:'زبون مؤكد',captain:'كابتن حلب',area:'الفرقان',province:'حلب',order_status:'closed',kind:'postpone',
   due_at:past(3),deliver_from:past(1),deliver_to:future(3),confirmed:true,reason:'not_available',postpone_count:1,escalated:false,due:true,delivery_due:true,events:[]},
  {id:'f3',order_id:'o2',order_no:502,customer:'زبون مؤكد',captain:'كابتن حلب',area:'الفرقان',province:'حلب',order_status:'closed',kind:'call',
   due_at:future(1),confirmed:null,reason:null,postpone_count:0,escalated:false,due:false,delivery_due:false,
   events:[{kind:'snoozed',actor_kind:'captain',at:past(0.5),data:{minutes:15,due_at:future(1)}}]}
 ];
 const pick={postponed:f=>f.kind==='postpone',due:f=>f.due,overdue:f=>f.delivery_due,repeated:f=>f.kind==='postpone'&&f.postpone_count>=2,calls:f=>f.kind==='call'};
 const decisions=[
  {id:'d1',order_id:'o1',order_no:501,reason:'price',note:'الزبون يطلب خصماً على المنتج',status:'open',answer:null,captain:'كابتن المزة',customer:'زبون مؤجل',total:150000,order_status:'in_delivery',created_at:past(2)},
  {id:'d2',order_id:'o2',order_no:502,reason:'address',note:'العنوان غير واضح',status:'open',answer:null,captain:'كابتن حلب',customer:'زبون مؤكد',total:90000,order_status:'closed',created_at:past(5)},
  {id:'d3',order_id:'o2',order_no:502,reason:'other',note:'سؤال سابق',status:'closed',answer:'تم',answered_by:'الإدارة',answered_at:past(20),captain:'كابتن حلب',customer:'زبون مؤكد',total:90000,order_status:'closed',created_at:past(30)}
 ];
 const rounds=[{id:'r1',round_no:12,captain_id:'c1',captain:'كابتن المزة',period_from:past(10),period_to:past(1),status:'submitted',paid_since:20000,custody_now:110000,
  snapshot:{currency:'ل.س',delivered:[{order_no:498,customer:'زبون مسلّم',amount:75000,at:past(4)}],
   postponed:[{order_no:501,customer:'زبون مؤجل',deliver_from:'2026-12-02T07:00:00Z',deliver_to:'2026-12-02T10:00:00Z',confirmed:false}],
   returns:[{order_no:497,customer:'زبون رافض',status:'returned',pieces:2,at:past(6)}],
   money:{opening:50000,collections:75000,pickups:10000,payments:0,wallet_fees:7000,adjustments:12000,closing:120000}}}];
 window.holdAnswer=false;window.failAnswer=true;
 const order=id=>({id,order_no:id==='o1'?501:502,status:'in_delivery',customer_name:id==='o1'?'زبون مؤجل':'زبون مؤكد',customer_phone:'0912345678',customer_address:'دمشق',
  total:150000,items_total:140000,delivery_fee:10000,created_at:past(40),order_source:'admin',captain_id:'c1',area_id:null});
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:table=>{const q={then:(ok,err)=>answer(table==='captains'?[{id:'c1',name:'كابتن المزة',active:true},{id:'c2',name:'كابتن حلب',active:true}]:[]).then(ok,err)};
    for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:(name,args={})=>{
   window.calls.push([name,args]);
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
   if(name==='working_orders')return answer([order('o1'),order('o2')]);
   if(name==='admin_followups'){
    const counts=Object.fromEntries(Object.entries(pick).map(([k,f])=>[k,followups.filter(f).length]));
    return answer({counts,rows:followups.filter(pick[args.p_filter])});
   }
   if(name==='admin_decisions'){
    const counts={};for(const d of decisions)counts[d.status]=(counts[d.status]||0)+1;
    return answer({counts,rows:decisions.filter(d=>args.p_status==='all'||d.status===args.p_status)});
   }
   if(name==='admin_answer_decision'){
    if(window.failAnswer){window.failAnswer=false;return Promise.resolve({data:null,error:{message:'تعذر الوصول إلى الخادم'}});}
    const d=decisions.find(x=>x.id===args.p_id);
    const done=()=>{Object.assign(d,{answer:args.p_answer,status:args.p_close?'closed':'answered',answered_by:'qa',answered_at:new Date().toISOString()});return {data:d,error:null};};
    return window.holdAnswer?new Promise(resolve=>{window.releaseAnswer=()=>resolve(done());}):Promise.resolve(done());
   }
   if(name==='admin_rounds')return answer({open:rounds.filter(r=>r.status==='submitted').length,rows:rounds.filter(r=>(args.p_status==='all'||r.status===args.p_status)&&(!args.p_captain||r.captain_id===args.p_captain))});
   if(name==='admin_captain_app_versions')return answer([
    {captain_id:'c1',name:'كابتن المزة',active:true,devices:[{device_id:'d1',app_version:'3.6.0',version_code:36000,channel:'production',platform:'android',os_version:'14',model:'Samsung SM-A155F',last_seen_at:past(1)}]},
    {captain_id:'c2',name:'كابتن حلب',active:true,devices:[{device_id:'d2',app_version:'3.7.0',version_code:37000,channel:'production',platform:'android',os_version:'13',model:'Pixel 7',last_seen_at:past(0)},
     {device_id:'d3',app_version:'3.7.91',version_code:37091,channel:'preview',platform:'android',os_version:'13',model:'Pixel 7',last_seen_at:past(2)}]},
    {captain_id:'c3',name:'كابتن حمص',active:false,devices:[]}]);
   if(name==='admin_ack_round'){const r=rounds.find(x=>x.id===args.p_id);Object.assign(r,{status:'acknowledged',admin_note:args.p_note,acknowledged_at:new Date().toISOString()});return answer(r);}
   if(name==='admin_order_revisions')return answer(args.p_order==='o1'?{revision:2,revisions:[
    {revision:2,actor_kind:'admin',actor_name:'مدير التشغيل',reason:'طلب الزبون',at:past(1),changes:[
     {field:'total',before:140000,after:150000},
     {field:'items',before:[{product_id:'p1',name:'زيت الأرغان',qty:1,unit_price:40000},{product_id:'p2',name:'صابون الغار',qty:2,unit_price:10000}],
      after:[{product_id:'p1',name:'زيت الأرغان',qty:2,unit_price:40000},{product_id:'p3',name:'كريم الورد',qty:1,unit_price:30000}]}]},
    {revision:1,actor_kind:'marketer',actor_name:'مسوّقة الاختبار',reason:null,at:past(3),changes:[{field:'address',before:'دمشق',after:'دمشق، المزة'}]}]}
    :{revision:0,revisions:[]});
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  if(pathname==='/downloads/latest.json'){res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({apps:{captain:{versionName:'3.7.0',versionCode:37000}}}));return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?
   r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),main=page.locator('#main');
  const all=name=>page.evaluate(key=>window.calls.filter(c=>c[0]===key).map(c=>c[1]),name);
  const last=async name=>(await all(name)).at(-1);

  // 1) Follow-ups: tabs carry the server counts, each opens its own filter, a row opens the event history.
  await page.goto(origin+'/console#followups');
  await page.getByRole('heading',{level:1,name:'متابعة الكباتن'}).waitFor();
  const tab=name=>main.getByRole('tab',{name:new RegExp('^'+name)});
  await main.locator('tr[data-ops-followup]').first().waitFor();
  assert.equal(await tab('المؤجلة').getAttribute('aria-selected'),'true');
  for(const [name,count] of [['المؤجلة','2'],['المستحقة','1'],['المتأخرة','1'],['متكررة التأجيل','1'],['مواعيد الاتصال','1']])
   assert.equal(await tab(name).locator('.ops-count').textContent(),count,name+' count');
  assert.ok((await all('admin_followups')).some(a=>a.p_filter==='postponed'&&a.p_offset===0),'the list opens on the postponed filter');
  assert.equal(await main.locator('tr[data-ops-followup]').count(),2);
  const first=main.locator('tr[data-ops-followup="f1"]');
  await first.getByText('مقترح',{exact:true}).waitFor();
  await first.getByText('مُصعّد للإدارة',{exact:true}).waitFor();
  await first.getByText('طلب الزبون',{exact:true}).waitFor();
  await main.locator('tr[data-ops-followup="f2"]').getByText('مؤكد',{exact:true}).waitFor();
  // The delivery window is shown in Damascus time (UTC+3), as the customer hears it: 07:00Z–10:00Z is from 10 to 1.
  await first.getByText('2 كانون الأول، من 10 إلى 1',{exact:true}).waitFor();
  // The province appears because the list spans two provinces.
  await first.getByText('دمشق',{exact:true}).waitFor();
  await tab('مواعيد الاتصال').click();
  await main.locator('tr[data-ops-followup="f3"]').waitFor();
  assert.equal((await last('admin_followups')).p_filter,'calls');
  assert.equal(await tab('مواعيد الاتصال').getAttribute('aria-selected'),'true');
  assert.equal(await main.locator('tr[data-ops-followup]').count(),1);
  await tab('المتأخرة').click();
  await main.locator('tr[data-ops-followup="f2"]').waitFor();
  assert.equal((await last('admin_followups')).p_filter,'overdue');
  await tab('المؤجلة').click();
  await first.waitFor();
  await first.locator('td').nth(1).click();
  await sheet.getByRole('heading',{name:/متابعة الطلب/}).waitFor();
  await sheet.getByRole('heading',{name:'سجل المتابعة'}).waitFor();
  await sheet.getByText('تغيّر الموعد',{exact:true}).waitFor();
  await sheet.getByText('أُنشئت المتابعة',{exact:true}).waitFor();
  await sheet.getByText(/يفضّل المساء/).waitFor();

  // 2) The order edit log in the order sheet: who, when, reason, before and after, items as readable lines.
  await sheet.getByRole('button',{name:'عرض الطلب'}).click();
  const log=sheet.locator('.order-revisions');
  await log.getByRole('heading',{name:'سجل التعديلات'}).waitFor();
  assert.equal((await last('admin_order_revisions')).p_order,'o1');
  await log.getByText('التعديل 2',{exact:true}).waitFor();
  await log.getByText('الإدارة · مدير التشغيل',{exact:true}).waitFor();
  await log.getByText(/طلب الزبون/).waitFor();
  await log.locator('.ops-before').getByText('140,000 ل.س',{exact:true}).waitFor();
  await log.locator('.ops-after').getByText('150,000 ل.س',{exact:true}).waitFor();
  await log.getByText('زيت الأرغان: الكمية 1 ← 2',{exact:true}).waitFor();
  await log.getByText('أُضيف كريم الورد × 1 بسعر 30,000 ل.س',{exact:true}).waitFor();
  await log.getByText('أُزيل صابون الغار × 2',{exact:true}).waitFor();
  await log.getByText('المسوّقة · مسوّقة الاختبار',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'إغلاق'}).click();
  // An order without revisions shows no section.
  await main.locator('tr[data-ops-followup="f2"] [data-action="ops-followup"]').click();
  await sheet.getByRole('button',{name:'عرض الطلب'}).click();
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_order_revisions'&&c[1].p_order==='o2'));
  await sheet.locator('.order-actions').waitFor();
  assert.equal(await sheet.locator('.order-revisions').count(),0);
  await sheet.getByRole('button',{name:'إغلاق'}).click();

  // 3) Home: the captains' items lead to the same screens.
  await page.locator('.sidebar .nav-item[href="/console#home"]').click();
  const home=main.locator('[data-captain-ops-slot]');
  await home.getByText('طلبا قرار من الكباتن بانتظار الرد',{exact:true}).waitFor();
  await home.getByText('جولة مقفلة واحدة بانتظار المراجعة',{exact:true}).waitFor();

  // 4) Decisions: answer with validation, a server error that keeps the text, disabled while saving, then the payload.
  await home.getByRole('button',{name:'فتح طلبات القرار'}).click();
  await page.getByRole('heading',{level:1,name:'قرارات الكباتن'}).waitFor();
  await main.locator('.ops-decision').first().waitFor();
  assert.equal(await tab('مفتوحة').locator('.ops-count').textContent(),'2');
  assert.equal(await tab('مغلقة').locator('.ops-count').textContent(),'1');
  assert.equal((await last('admin_decisions')).p_status,'open');
  const request=main.locator('.ops-decision').filter({hasText:'الزبون يطلب خصماً على المنتج'});
  await request.getByText('السعر',{exact:false}).first().waitFor();
  await request.getByText(/كابتن المزة/).waitFor();
  await request.getByRole('button',{name:'الرد على الطلب'}).click();
  await sheet.getByRole('heading',{name:/طلب قرار/}).waitFor();
  const before=(await all('admin_answer_decision')).length;
  await sheet.getByRole('button',{name:'إرسال الرد',exact:true}).click();
  await sheet.getByRole('alert').getByText('يلزم كتابة الرد أولًا.').waitFor();
  assert.equal((await all('admin_answer_decision')).length,before,'an empty answer never reaches the server');
  await sheet.getByLabel('رد الإدارة').fill('وافقنا على خصم 5%');
  await sheet.getByRole('button',{name:'إرسال الرد',exact:true}).click();
  await sheet.getByRole('alert').getByText('تعذر الوصول إلى الخادم').waitFor();
  assert.equal(await sheet.getByLabel('رد الإدارة').inputValue(),'وافقنا على خصم 5%','the answer is kept after an error');
  await page.evaluate(()=>{window.holdAnswer=true;});
  await sheet.getByRole('button',{name:'إرسال وإغلاق'}).click();
  await page.waitForFunction(()=>typeof window.releaseAnswer==='function');
  assert.equal(await sheet.getByRole('button',{name:'جارٍ الإرسال…'}).isDisabled(),true);
  assert.equal(await sheet.getByRole('button',{name:'إرسال الرد',exact:true}).isDisabled(),true);
  await page.evaluate(()=>window.releaseAnswer());
  await sheet.waitFor({state:'hidden'});
  assert.deepEqual(await last('admin_answer_decision'),{p_id:'d1',p_answer:'وافقنا على خصم 5%',p_close:true});
  await main.locator('.ops-decision').filter({hasText:'العنوان غير واضح'}).waitFor();
  assert.equal(await main.locator('.ops-decision').count(),1,'the closed request leaves the open list');
  await tab('مغلقة').click();
  await main.locator('.ops-decision').filter({hasText:'وافقنا على خصم 5%'}).waitFor();
  assert.equal((await last('admin_decisions')).p_status,'closed');

  // 5) Rounds: the details sheet, the "review only" note, and the acknowledgement payload.
  await page.locator('#section-tabs a[href="/console#rounds"]').click();
  const round=main.locator('.ops-round').first();
  await round.waitFor();
  assert.equal((await last('admin_rounds')).p_status,'submitted');
  assert.equal(await tab('بانتظار المراجعة').locator('.ops-count').textContent(),'1');
  await main.getByText(/لا يستلم نقدًا ولا بضاعة/).waitFor();
  await round.getByRole('button',{name:'تفاصيل الجولة'}).click();
  await sheet.getByRole('heading',{name:/الجولة/}).first().waitFor();
  await sheet.getByText('#498 · زبون مسلّم',{exact:true}).waitFor();
  await sheet.getByText('#501 · زبون مؤجل',{exact:true}).waitFor();
  await sheet.getByText('#497 · زبون رافض',{exact:true}).waitFor();
  await sheet.getByText(/تُستلم الطرود عبر مسار المرتجعات/).waitFor();
  const money=sheet.locator('.ops-money');
  for(const [label,value] of [['رصيد العهدة عند البداية','50,000 ل.س'],['تحصيلات الطلبات','+75,000 ل.س'],['طلبات قبض صرفها الكابتن','-10,000 ل.س'],['دفعات سلّمها للإدارة','0 ل.س'],['أجور طلبات مدفوعة من الرصيد','-7,000 ل.س'],['تسويات','+12,000 ل.س'],['دفعات استُلمت بعد الإقفال','20,000 ل.س'],['عهدة الكابتن الآن','110,000 ل.س']])
   assert.equal(await money.locator('.line-item').filter({hasText:label}).locator('b').last().textContent().then(t=>t.replace(/[\u2066-\u2069]/g,'')),value,label);
  assert.equal(await money.locator('.line-item.total strong').textContent(),'120,000 ل.س');
  // The signed rows add up to the closing custody, wallet order fees included (#91).
  const signed=await money.locator('.line-item:not(.total)').evaluateAll(rows=>rows.slice(0,6).map(r=>Number(r.querySelector('b').textContent.replace(/[^0-9-]/g,''))));
  assert.equal(signed.reduce((a,b)=>a+b,0),120000,'rows add up to the closing custody');
  const note=sheet.locator('.ops-review-note');
  await note.waitFor();
  assert.ok(await note.isVisible());
  assert.match(await note.textContent(),/لا يستلم نقدًا ولا بضاعة/);
  await sheet.getByLabel('ملاحظة للكابتن (اختيارية)').fill('روجعت مع المستودع');
  await sheet.getByRole('button',{name:'تأكيد المراجعة'}).click();
  // The round stays, reviewed, with what is left to do in it (console-round-payment-browser.cjs).
  await sheet.getByText('سُجّلت مراجعة الجولة').waitFor();await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
  await sheet.waitFor({state:'hidden'});
  assert.deepEqual(await last('admin_ack_round'),{p_id:'r1',p_note:'روجعت مع المستودع'});
  await main.getByText('لا جولات هنا').waitFor();
  await tab('روجعت').click();
  await main.locator('.ops-round').getByText('روجعت',{exact:true}).waitFor();
  assert.equal((await last('admin_rounds')).p_status,'acknowledged');
  await main.getByLabel('الكابتن',{exact:true}).selectOption('c2');
  await main.getByText('لا نتائج مطابقة').waitFor();
  assert.equal((await last('admin_rounds')).p_captain,'c2');

  // App versions: each captain with the build on each device, compared with the published release.
  await page.locator('#section-tabs a[href="/console#versions"]').click();
  await page.getByRole('heading',{level:1,name:'إصدارات تطبيق الكابتن'}).waitFor();
  await main.getByText('آخر إصدار منشور: 3.7.0',{exact:false}).waitFor();
  for(const [name,count] of [['كل الكباتن','3'],['يحتاج تحديثًا','1'],['لم يُبلّغ بعد','1']])
   assert.match(await tab(name).textContent(),new RegExp(count));
  const card=id=>main.locator(`[data-version-captain="${id}"]`);
  assert.match(await card('c1').textContent(),/يحتاج تحديثًا[\s\S]*3\.6\.0[\s\S]*Samsung SM-A155F · Android 14/);
  assert.match(await card('c2').textContent(),/محدّث[\s\S]*3\.7\.0[\s\S]*3\.7\.91[\s\S]*معاينة/);
  assert.match(await card('c3').textContent(),/لم يُبلّغ بعد[\s\S]*موقوف[\s\S]*3\.7\.0 أو أحدث/);
  await tab('يحتاج تحديثًا').click();
  assert.deepEqual(await main.locator('[data-version-captain]').evaluateAll(n=>n.map(x=>x.dataset.versionCaptain)),['c1']);
  await tab('لم يُبلّغ بعد').click();
  assert.deepEqual(await main.locator('[data-version-captain]').evaluateAll(n=>n.map(x=>x.dataset.versionCaptain)),['c3']);
  assert.equal((await all('admin_captain_app_versions')).length,1,'switching sections does not reload');

  // A phone-width check: no horizontal page overflow on the follow-ups screen.
  await page.setViewportSize({width:375,height:800});
  // Phones reach the other sections through «المزيد» in the bottom bar, and follow-ups are cards there.
  await page.locator('.tabbar').getByRole('button',{name:'المزيد',exact:true}).click();
  // The sheet is pressed when it stands: on a busy machine a press while it rises lands beside its row.
  await page.locator('.sidebar').evaluate(n=>Promise.all(n.getAnimations().map(a=>a.finished.catch(()=>{}))));
  await page.locator('.sidebar .nav-item[data-routes~="followups"]').click();
  await page.locator('#section-tabs a[href="/console#followups"]').click();
  await main.locator('.record-card[data-ops-followup]').first().waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'no horizontal page scroll at 375px');
  assert.deepEqual(errors,[]);
  console.log('Captain operations browser: follow-up tabs and history, order edit log, decision answers, round review, app versions.');
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
