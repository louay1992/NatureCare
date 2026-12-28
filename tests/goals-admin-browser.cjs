// «أهدافي وتحدّي الفريق» in the admin console, against a stubbed server (no production network).
// GOALS_ADMIN_SHOTS=<dir> saves screenshots (device scale factor 2).
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
(async()=>{
 const root=path.resolve(__dirname,'..','dist'),shots=process.env.GOALS_ADMIN_SHOTS;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const types={js:'application/javascript',css:'text/css',svg:'image/svg+xml',ttf:'font/ttf'};
 const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;
  if(pathname==='/__goals_admin'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-feedback.css"></head><body><div id="main" style="padding:24px 16px;max-width:1450px;margin-inline:auto"><div id="host"></div></div><div id="toast"></div></body></html>');return;}
  const f=path.join(root,pathname);res.setHeader('Content-Type',types[f.split('.').pop()]||'application/octet-stream');res.end(await fs.readFile(f));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.address().port;
  // fixture: 'fresh' (everything off, nothing decided, nothing announced), 'full' (four challenges in every state),
  // 'down' (the challenge list is refused once, with the server's own words).
  const open=async({fixture='full',delay=0,...options}={})=>{
   const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:2,...options}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
   await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin+'/__goals_admin');
   await page.evaluate(async({fixture,delay})=>{
    const {createGoalsAdmin}=await import('/console-goals-admin.js');
    const {watchTabs}=await import('/console-ui.js');watchTabs();// the console's own sliding tab indicator
    const day=864e5,now=Date.now(),iso=d=>new Date(now+d*day).toISOString(),full=fixture!=='fresh';
    const settings={personal_goals_enabled:full,team_challenges_enabled:full,challenge_funding_enabled:full,
     challenge_close_policy:full?'at_target':null,challenge_value_basis:full?'company_price':null,challenge_settle_hours:full?48:null,
     challenge_max_days:31,challenge_max_prize:null,updated_at:iso(-2)};
    const usage=full?{goals:37,owners:21,support_open:3}:{goals:0,owners:0,support_open:0};
    const terms={close_policy:'at_target',value_basis:'company_price',settle_hours:48,sharing:'by_contribution',counts:{source:'customer_orders',new_orders_only:true,returned:'not_counted'}};
    const base={currency:'SYP',min_qty:1,product:null,close_reason:null,reached_at:null,settle_due_at:null,closed_at:null,stock:{state:'not_needed'},terms};
    const challenges=full?[
     {...base,terms:{...terms,version:2,settle_hours:0,counts:{...terms.counts,source:'customer_and_balance'}},id:'c-run',title:'تحدّي سيروم الورد',team:'فريق دمشق',team_id:'t1',sponsor:'هدى',metric:'product_units',target:40,product:{id:'p1',name:'سيروم الورد'},prize:300000,
      join_closes_at:iso(-3),starts_at:iso(-3),ends_at:iso(11),state:'open',phase:'running',published_at:iso(-4),hold:{held:300000,released:0,paid:0},
      members:[{name:'ليلى'},{name:'رنا'},{name:'سمر'}],total:30,percent:75,
      rows:[{member_id:'m-layla',name:'ليلى',contribution:15,estimated_share:150000,share:null,share_state:null},{member_id:'m-rana',name:'رنا',contribution:9,estimated_share:90000,share:null,share_state:null},{member_id:'m-samar',name:'سمر',contribution:6,estimated_share:60000,share:null,share_state:null}],
      signals:[],events:[{kind:'published',at:iso(-4),actor:'هدى',data:{held:300000}}]},
     {...base,id:'c-reached',title:'تحدّي كريم الليل',team:'فريق اللاذقية',team_id:'t4',sponsor:'سوسن',metric:'product_orders',min_qty:2,target:20,product:{id:'p2',name:'كريم الليل'},prize:200000,
      join_closes_at:iso(-9),starts_at:iso(-9),ends_at:iso(5),state:'reached',phase:'settling',published_at:iso(-10),reached_at:iso(-1),settle_due_at:iso(1),hold:{held:200000,released:0,paid:0},
      members:[{name:'غادة'},{name:'يارا'}],total:20,percent:100,
      rows:[{member_id:'m-ghada',name:'غادة',contribution:12,estimated_share:120000,share:null,share_state:null},{member_id:'m-yara',name:'يارا',contribution:8,estimated_share:80000,share:null,share_state:null}],
      signals:[],events:[{kind:'published',at:iso(-10),actor:'سوسن',data:{held:200000}},{kind:'reached',at:iso(-1),actor:null,data:{total:20}}]},
     {...base,id:'c-settled',title:'سباق نهاية الشهر',team:'فريق حلب',team_id:'t2',sponsor:'منى',metric:'orders',target:50,prize:500000,
      join_closes_at:iso(-30),starts_at:iso(-30),ends_at:iso(-8),state:'settled',phase:'done',published_at:iso(-31),reached_at:iso(-10),settle_due_at:iso(-8),closed_at:iso(-8),hold:{held:500000,released:0,paid:400000},
      members:[{name:'نور'},{name:'دانة'},{name:'سلمى'}],total:50,percent:100,
      rows:[{member_id:'m-nour',name:'نور',contribution:40,estimated_share:null,share:400000,share_state:'paid'},{member_id:'m-dana',name:'دانة',contribution:6,estimated_share:null,share:60000,share_state:'held'},{member_id:'m-salma',name:'سلمى',contribution:4,estimated_share:null,share:40000,share_state:'held'}],
      signals:[{code:'returned_after_settlement',count:2},{code:'one_marketer_most',share:400000},{code:'share_held',count:2}],
      events:[{kind:'published',at:iso(-31),actor:'منى',data:{held:500000}},{kind:'reached',at:iso(-10),actor:null,data:{total:50}},{kind:'settled',at:iso(-8),actor:null,data:{total:50}}]},
     {...base,id:'c-failed',title:'تحدّي الأسبوع الأول',team:'فريق حمص',team_id:'t3',sponsor:'رولا',metric:'sales_value',target:2000000,prize:150000,
      join_closes_at:iso(-40),starts_at:iso(-40),ends_at:iso(-33),state:'failed',phase:'done',close_reason:'not_reached',published_at:iso(-41),closed_at:iso(-33),hold:{held:150000,released:150000,paid:0},
      members:[{name:'ريم'}],total:1250000,percent:62,
      rows:[{member_id:'m-reem',name:'ريم',contribution:1250000,estimated_share:null,share:null,share_state:null}],
      signals:[],events:[{kind:'published',at:iso(-41),actor:'رولا',data:{held:150000}},{kind:'failed',at:iso(-33),actor:null,data:{reason:'not_reached',released:150000}}]},
    ]:[];
    const ga=window.ga={calls:[],fail:fixture==='down'?{admin_team_challenges:'هذا الإجراء للإدارة فقط'}:{},answer:{},delay,dirty:false};
    const find=id=>challenges.find(c=>c.id===id);
    const shareSignal=c=>{const n=c.rows.filter(r=>r.share_state==='held').length;c.signals=c.signals.filter(s=>s.code!=='share_held');if(n)c.signals.push({code:'share_held',count:n});};
    // The stub answers as the SQL functions do: same checks, same words, same results.
    const backend={rpc:async(name,args)=>{
     ga.calls.push([name,structuredClone(args??null)]);
     if(ga.delay)await new Promise(r=>setTimeout(r,ga.delay));
     if(ga.fail[name]){const message=ga.fail[name];delete ga.fail[name];throw Error(message);}
     if(name in ga.answer){const value=ga.answer[name];delete ga.answer[name];return value;}
     if(name==='admin_goal_settings')return structuredClone({...settings,usage});
     if(name==='admin_goal_settings_save'){
      const s={...settings,...args.p_data};
      if(s.challenge_close_policy!==null&&!['at_target','at_end'].includes(s.challenge_close_policy))throw Error('سياسة إغلاق التحدّي غير معروفة');
      if(s.challenge_value_basis!==null&&!['company_price','marketer_price','customer_invoice'].includes(s.challenge_value_basis))throw Error('أساس قيمة المبيعات غير معروف');
      if(s.challenge_settle_hours!==null&&!(s.challenge_settle_hours>=0&&s.challenge_settle_hours<=720))throw Error('مهلة التسوية بين 0 و720 ساعة');
      if(!(s.challenge_max_days>=1&&s.challenge_max_days<=92))throw Error('أقصى مدة للتحدّي بين يوم و92 يوماً');
      if(s.challenge_max_prize!==null&&!(s.challenge_max_prize>0&&Number.isInteger(s.challenge_max_prize)))throw Error('سقف الجائزة رقم صحيح أكبر من صفر');
      if(s.challenge_funding_enabled&&!s.team_challenges_enabled)
       throw Error('لا يُفعَّل حجز الجوائز قبل تفعيل تحدّي الفريق. سياسة الإغلاق ومهلة التثبيت محسومتان في شروط كل تحدٍّ: عند بلوغ الهدف أو بنهاية المدة، دون مهلة');
      Object.assign(settings,s,{updated_at:new Date().toISOString()});return structuredClone(settings);
     }
     if(name==='admin_team_challenges')return structuredClone({settings,challenges,held_total:challenges.reduce((t,c)=>t+c.hold.held-c.hold.paid-c.hold.released,0)});
     if(name==='admin_team_challenge_cancel'){
      const c=find(args.p_id),reason=String(args.p_reason??'').trim();
      if(reason.length<5||reason.length>300)throw Error('اكتب سبب الإلغاء (من 5 إلى 300 حرف)');
      if(!c)throw Error('التحدّي غير موجود');
      if(!['open','reached'].includes(c.state))return false;
      Object.assign(c,{state:'cancelled',phase:'done',close_reason:reason,closed_at:new Date().toISOString()});c.hold.released=c.prize;
      c.rows.forEach(r=>{r.estimated_share=null;});c.events.push({kind:'cancelled',at:c.closed_at,actor:'لؤي',data:{reason,released:c.prize}});return true;
     }
     if(name==='admin_team_challenge_share'){
      const c=find(args.p_id),row=c?.rows.find(r=>r.member_id===args.p_member),reason=String(args.p_reason??'').trim();
      if(!['pay','release'].includes(args.p_action))throw Error('إجراء غير معروف');
      if(reason.length<5||reason.length>300)throw Error('اكتب السبب (من 5 إلى 300 حرف)');
      if(!c||!row)throw Error('الحصة غير موجودة');
      if(row.share_state!=='held')return false;
      if(args.p_action==='pay'){row.share_state='paid';c.hold.paid+=row.share;}else{row.share_state='released';c.hold.released+=row.share;}
      c.events.push({kind:'share_'+args.p_action,at:new Date().toISOString(),actor:'لؤي',data:{member_id:row.member_id,share:row.share,reason}});shareSignal(c);return true;
     }
     throw Error('unexpected rpc '+name);
    }};
    const {createMessages}=await import('/console-feedback.js');
    window.admin=createGoalsAdmin({backend,notify:createMessages().notify,setDirty:v=>{ga.dirty=v;}});
    window.admin.mount(document.querySelector('#host'));
   },{fixture,delay});
   return {page,errors,ws:page.locator('#host')};
  };
  const shot=async(page,name,options={fullPage:true})=>{if(shots){await page.waitForTimeout(500);await page.screenshot({path:path.join(shots,name+'.png'),...options});}};
  const calls=(page,name)=>page.evaluate(n=>window.ga.calls.filter(x=>x[0]===n).map(x=>x[1]),name);
  const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth);
  const number=text=>Number(String(text).replace(/[^\d.-]/g,''));
  const toast=(page,text)=>page.locator('#toast .nc-message').getByText(text,{exact:true}).waitFor();
  const tab=(ws,name)=>ws.getByRole('tab',{name});
  const dialogClosed=page=>page.waitForFunction(()=>!document.querySelector('dialog.ga-dialog')?.open);
  assert.ok(open&&shot&&calls&&fits&&number&&toast&&tab&&dialogClosed);

  // ───────── 1. First view: everything off, nothing decided, nothing announced ─────────
  let {page,errors,ws}=await open({fixture:'fresh',delay:350});
  await ws.getByLabel('جارٍ تحميل التحدّيات').waitFor();
  await shot(page,'01-loading');
  await ws.getByRole('heading',{name:'لا تحدّيات معلنة بعد',exact:true}).waitFor();
  await page.evaluate(()=>{window.ga.delay=0;});
  assert.equal(await tab(ws,/المتابعة/).getAttribute('aria-selected'),'true');
  const flags=ws.getByRole('list',{name:'حالة المفاتيح'});
  for(const line of [/أهدافي\s*متوقف/,/تحدّي الفريق\s*متوقف/,/حجز الجوائز\s*متوقف/])assert.match(await flags.innerText(),line);
  await ws.getByText('لا شيء مالي يعمل قبل تفعيل حجز الجوائز.',{exact:true}).first().waitFor();
  await shot(page,'02-first-view-off');
  await ws.getByRole('button',{name:'فتح التفعيل والسياسات',exact:true}).click();
  assert.equal(await tab(ws,'التفعيل والسياسات').getAttribute('aria-selected'),'true');
  const sw=name=>ws.getByRole('switch',{name,exact:true});
  const funding=sw('حجز الجوائز'),reasons=ws.getByRole('list',{name:'شروط تفعيل حجز الجوائز'});
  assert.deepEqual([await sw('أهدافي').isChecked(),await sw('تحدّي الفريق').isChecked(),await funding.isChecked(),await funding.isDisabled()],[false,false,false,true]);
  assert.equal(await reasons.getByRole('listitem').count(),2);
  assert.equal(await reasons.locator('[data-done="false"]').count(),2,'nothing is satisfied yet');
  // The disabled switch says why, to assistive technology too.
  const describedBy=await funding.getAttribute('aria-describedby');
  assert.match(await page.locator('#'+describedBy).innerText(),/يتاح بعد/);
  assert.equal(await ws.getByRole('radio',{checked:true}).count(),0,'no policy is preselected');
  // The brief settled when a challenge closes and when it pays: the administration reads them, it does not decide them.
  assert.deepEqual(await ws.locator('[data-decision-state]').allInnerTexts(),['لم تُحسم بعد']);
  assert.equal(await ws.getByRole('radio',{name:/إغلاق عند بلوغ الهدف|استمرار الاحتساب/}).count(),0);
  assert.equal(await ws.getByLabel('مهلة تثبيت النتائج بالساعات',{exact:true}).count(),0);
  const settled=ws.getByRole('region',{name:'محسومة في شروط كل تحدٍّ',exact:true});
  assert.match(await settled.innerText(),/عند بلوغ الهدف أو بنهاية المدة، أيهما أسبق/);
  assert.match(await settled.innerText(),/في دورة المعالجة التالية، دون مهلة تثبيت/);
  await ws.getByText(/الإدارة ترى الأعداد فقط/).first().waitFor();
  const savebar=ws.locator('[data-ga-savebar]');
  assert.equal(await savebar.isVisible(),false,'nothing to save yet');
  assert.equal((await calls(page,'admin_goal_settings_save')).length,0);
  await shot(page,'03-settings-off');

  // ───────── 2. Deciding: the funding switch opens only when challenges are on and the three policies are decided ─────────
  await sw('تحدّي الفريق').check();
  assert.equal(await reasons.locator('[data-done="true"]').count(),1);
  assert.equal(await funding.isDisabled(),true);
  await ws.getByRole('radio',{name:/^سعر الشركة/}).check();
  const maxDays=ws.getByLabel('أقصى مدة للتحدّي بالأيام',{exact:true});
  await maxDays.fill('200');
  const save=ws.getByRole('button',{name:'حفظ الإعدادات',exact:true});
  await savebar.getByText('تغييرات غير محفوظة',{exact:true}).waitFor();
  await save.click();
  await ws.getByText('أقصى مدة للتحدّي رقم صحيح بين 1 و92 يومًا.',{exact:true}).waitFor();
  assert.equal((await calls(page,'admin_goal_settings_save')).length,0,'refused before reaching the server');
  await maxDays.fill('31');
  assert.equal(await funding.isDisabled(),false);
  assert.equal(await reasons.locator('[data-done="true"]').count(),2);
  await shot(page,'04-settings-decided-unsaved');
  // A server refusal is shown word for word and nothing typed is lost.
  await page.evaluate(()=>{window.ga.fail.admin_goal_settings_save='سقف الجائزة رقم صحيح أكبر من صفر';});
  await save.click();
  await ws.getByRole('alert').filter({hasText:'سقف الجائزة رقم صحيح أكبر من صفر'}).waitFor();
  assert.equal(await ws.getByRole('radio',{name:/^سعر الشركة/}).isChecked(),true);
  assert.equal(await savebar.isVisible(),true);
  await shot(page,'05-settings-server-error');
  // A double click saves once, and only what changed is sent.
  await page.evaluate(()=>{window.ga.delay=250;});
  await save.dblclick();
  await toast(page,'حُفظت الإعدادات.');
  await page.evaluate(()=>{window.ga.delay=0;});
  const saves=await calls(page,'admin_goal_settings_save');
  assert.equal(saves.length,2,'one refused, one saved: the double click sent a single request');
  assert.deepEqual(saves.at(-1),{p_data:{team_challenges_enabled:true,challenge_value_basis:'company_price'}});
  const barHidden=()=>page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ga-savebar]')).visibility==='hidden');
  await barHidden();
  assert.deepEqual(await ws.locator('[data-decision-state]').allInnerTexts(),['محسومة']);
  assert.match(await flags.innerText(),/تحدّي الفريق\s*مفعّل/);
  assert.equal(await page.evaluate(()=>window.ga.dirty),false);
  // Turning the money on asks first, and says what it starts.
  await funding.check();
  await save.click();
  const dialog=page.getByRole('dialog');
  await page.getByRole('dialog',{name:'تفعيل حجز الجوائز؟'}).waitFor();
  for(const policy of [/عند بلوغ الهدف أو بنهاية المدة، أيهما أسبق/,/سعر الشركة/,/في دورة المعالجة التالية، دون مهلة تثبيت/])assert.match(await dialog.innerText(),policy);
  await shot(page,'06-funding-confirm',{fullPage:false});
  await dialog.getByRole('button',{name:'رجوع',exact:true}).click();
  await dialogClosed(page);
  assert.equal((await calls(page,'admin_goal_settings_save')).length,2);
  assert.equal(await funding.isChecked(),true,'the choice stays for the next save');
  await save.click();
  await dialog.getByRole('button',{name:'تفعيل حجز الجوائز',exact:true}).click();
  await ws.getByText('حجز الجوائز مفعّل: كل تحدٍّ يُعلن يحجز جائزته كاملة من رصيد المشرفة.',{exact:true}).waitFor();
  assert.deepEqual((await calls(page,'admin_goal_settings_save')).at(-1),{p_data:{challenge_funding_enabled:true}});
  assert.match(await flags.innerText(),/حجز الجوائز\s*مفعّل/);
  // A decision taken back to «undecided» takes the funding switch with it, in the same save.
  await barHidden();
  await ws.getByRole('button',{name:'إرجاع «كيف تُحسب قيمة المبيعات؟» إلى غير محسوم',exact:true}).click();
  assert.deepEqual([await funding.isChecked(),await funding.isDisabled()],[false,true]);
  assert.equal(await ws.getByRole('radio',{checked:true}).count(),0);
  await save.click();
  await barHidden();
  assert.deepEqual((await calls(page,'admin_goal_settings_save')).at(-1),{p_data:{challenge_funding_enabled:false,challenge_value_basis:null}});
  // Turning challenges off is sent together with funding off (the server requires both in one call).
  await ws.getByRole('radio',{name:/^سعر المسوّقة/}).check();
  await funding.check();
  await save.click();
  await dialog.getByRole('button',{name:'تفعيل حجز الجوائز',exact:true}).click();
  await barHidden();
  assert.deepEqual((await calls(page,'admin_goal_settings_save')).at(-1),{p_data:{challenge_funding_enabled:true,challenge_value_basis:'marketer_price'}});
  await sw('تحدّي الفريق').uncheck();
  assert.deepEqual([await funding.isChecked(),await funding.isDisabled()],[false,true]);
  await save.click();
  await barHidden();
  assert.deepEqual((await calls(page,'admin_goal_settings_save')).at(-1),{p_data:{team_challenges_enabled:false,challenge_funding_enabled:false}});
  // Undo puts the saved values back.
  await maxDays.fill('60');
  await savebar.getByRole('button',{name:'تراجع',exact:true}).click();
  assert.equal(await maxDays.inputValue(),'31');
  await barHidden();
  assert.deepEqual(errors,[]);
  await page.close();

  // ───────── 3. Following: where every prize is, with known totals ─────────
  ({page,errors,ws}=await open({fixture:'full'}));
  const row=id=>ws.locator('article[data-challenge="'+id+'"]');
  const kpi=async name=>number(await ws.locator('[data-kpi="'+name+'"] strong').innerText());
  await row('c-run').waitFor();
  await ws.getByRole('region',{name:'أين جوائز التحدّيات'}).waitFor();
  assert.deepEqual([await kpi('held'),await kpi('paid'),await kpi('released'),await kpi('decisions')],[600000,400000,150000,2]);
  assert.equal(number(await ws.locator('[data-kpi-total]').innerText()),1150000,'held + paid + returned = every announced prize');
  assert.equal(await ws.locator('article[data-challenge]').count(),4);
  for(const [id,word] of [['c-run',/جارٍ/],['c-reached',/بانتظار التثبيت/],['c-settled',/وُزّعت الجائزة/],['c-failed',/لم يكتمل/]])assert.match(await row(id).innerText(),word);
  await shot(page,'10-challenges');
  // Filters and search narrow the list; they never change the money strip.
  await ws.getByRole('button',{name:/^تحتاج قرارك/}).click();
  assert.deepEqual(await ws.locator('article[data-challenge]').evaluateAll(list=>list.map(a=>a.dataset.challenge)),['c-settled']);
  assert.equal(await kpi('held'),600000);
  await ws.getByRole('button',{name:/^الكل/}).click();
  const search=ws.getByLabel('بحث في التحدّيات',{exact:true});
  await search.fill('حمص');
  assert.deepEqual(await ws.locator('article[data-challenge]').evaluateAll(list=>list.map(a=>a.dataset.challenge)),['c-failed']);
  await search.fill('لا يوجد');
  await ws.getByRole('heading',{name:'لا نتائج مطابقة',exact:true}).waitFor();
  await search.fill('');
  assert.equal(await ws.locator('article[data-challenge]').count(),4);
  // One challenge is open at a time; its detail carries the hold, the shares, the notes and the log.
  const toggle=id=>row(id).getByRole('button',{name:/التفاصيل/}),detail=id=>row(id).locator('[data-ga-detail]');
  assert.equal(await toggle('c-run').getAttribute('aria-expanded'),'false');
  await toggle('c-run').click();
  assert.equal(await toggle('c-run').getAttribute('aria-expanded'),'true');
  await detail('c-run').getByText('تقديرية',{exact:true}).first().waitFor();
  // A challenge announced under the second terms states the closing and paying rules the brief settled.
  const announced=detail('c-run').locator('.ga-terms');
  assert.match(await announced.innerText(),/إغلاق التحدّي\s*عند بلوغ الهدف أو بنهاية المدة، أيهما أسبق/);
  assert.match(await announced.innerText(),/صرف الحصص\s*في دورة المعالجة التالية، دون مهلة تثبيت/);
  assert.doesNotMatch(await announced.innerText(),/مهلة التثبيت/);
  await toggle('c-settled').click();
  assert.equal(await toggle('c-run').getAttribute('aria-expanded'),'false');
  assert.equal(await ws.locator('[data-ga-detail]').count(),1);
  const hold=id=>detail(id).locator('[data-hold]').evaluateAll(list=>Object.fromEntries(list.map(el=>[el.dataset.hold,Number(el.dataset.value)])));
  assert.deepEqual(await hold('c-settled'),{held:100000,paid:400000,released:0});
  const sum=detail('c-settled').locator('[data-conservation]');
  assert.equal(await sum.getAttribute('data-balanced'),'true');
  assert.match(await sum.innerText(),/500,000/);
  // Signals are notes to look at: no verdict, no button.
  const notes=detail('c-settled').getByRole('list',{name:'ملاحظات للمراجعة'});
  assert.equal(await notes.getByRole('listitem').count(),3);
  assert.match(await notes.innerText(),/400,000/);
  assert.equal(await notes.locator('button,a,input').count(),0);
  await detail('c-settled').getByText(/دليل للمراجعة وليس حكمًا/).waitFor();
  assert.equal(await detail('c-settled').getByRole('list',{name:'سجل التحدّي'}).getByRole('listitem').count(),3);
  assert.match(await detail('c-settled').locator('[data-member="m-dana"]').innerText(),/محجوزة/);
  assert.match(await detail('c-settled').locator('[data-member="m-nour"]').innerText(),/مصروفة/);
  await shot(page,'11-challenge-detail');

  // ───────── 4. Decisions: a held share is paid or returned, a challenge is stopped; each with a written reason ─────────
  const dlg=page.getByRole('dialog'),member=id=>detail('c-settled').locator('[data-member="'+id+'"]');
  const reasonBox=dlg.getByLabel('السبب (يُحفظ في سجل التحدّي)',{exact:true});
  const shareCalls=()=>calls(page,'admin_team_challenge_share');
  await member('m-dana').getByRole('button',{name:'صرف للمسوّقة',exact:true}).click();
  await page.getByRole('dialog',{name:'صرف حصة دانة؟'}).waitFor();
  const pay=dlg.getByRole('button',{name:'صرف 60,000 ل.س',exact:true});
  await pay.click();
  await dlg.getByText('يلزم كتابة السبب: من 5 إلى 300 حرف.',{exact:true}).waitFor();
  await reasonBox.fill('abc');
  await pay.click();
  await dlg.getByText('يلزم كتابة السبب: من 5 إلى 300 حرف.',{exact:true}).waitFor();
  assert.equal((await shareCalls()).length,0,'a short reason never reaches the server');
  await reasonBox.fill('عاد حسابها إلى العمل بعد التحقق');
  await shot(page,'12-share-dialog',{fullPage:false});
  await page.evaluate(()=>{window.ga.delay=250;});
  await pay.dblclick();
  await toast(page,'صُرفت حصة دانة: 60,000 ل.س.');
  await page.evaluate(()=>{window.ga.delay=0;});
  assert.deepEqual(await shareCalls(),[{p_id:'c-settled',p_member:'m-dana',p_action:'pay',p_reason:'عاد حسابها إلى العمل بعد التحقق'}],'the double click paid once');
  await dialogClosed(page);
  await member('m-dana').getByText('مصروفة',{exact:true}).waitFor();
  assert.equal(await toggle('c-settled').getAttribute('aria-expanded'),'true','the challenge stays open after the list is read again');
  // Somebody else decided it first: the server answers false, nothing is claimed, the list is read again.
  await page.evaluate(()=>{window.ga.answer.admin_team_challenge_share=false;});
  const giveBack=dlg.getByRole('button',{name:'إعادة 40,000 ل.س',exact:true});
  await member('m-salma').getByRole('button',{name:'إعادة للمشرفة',exact:true}).click();
  await page.getByRole('dialog',{name:'إعادة حصة سلمى إلى المشرفة منى؟'}).waitFor();
  await reasonBox.fill('غادرت الفريق قبل التثبيت');
  await giveBack.click();
  await toast(page,'لم تعد هذه الحصة محجوزة. حُدّثت القائمة.');
  await dialogClosed(page);
  await member('m-salma').getByRole('button',{name:'إعادة للمشرفة',exact:true}).click();
  await reasonBox.fill('غادرت الفريق قبل التثبيت');
  await giveBack.click();
  await toast(page,'أُعيدت حصة سلمى إلى منى: 40,000 ل.س.');
  await dialogClosed(page);
  assert.deepEqual((await shareCalls()).at(-1),{p_id:'c-settled',p_member:'m-salma',p_action:'release',p_reason:'غادرت الفريق قبل التثبيت'});
  await member('m-salma').getByText('أُعيدت',{exact:true}).waitFor();
  assert.deepEqual(await hold('c-settled'),{held:0,paid:460000,released:40000});
  assert.equal(await detail('c-settled').locator('[data-conservation]').getAttribute('data-balanced'),'true');
  assert.equal(await detail('c-settled').getByRole('list',{name:'سجل التحدّي'}).getByRole('listitem').count(),5);
  // Each amount counts up in its own animation frame, so wait until every one has reached its value, not only the first.
  await page.waitForFunction(()=>Number(document.querySelector('[data-kpi="held"] strong').textContent.replace(/\D/g,''))===500000&&[...document.querySelectorAll('[data-kpi] strong')].every(el=>Number(el.textContent.replace(/\D/g,''))===Number(el.dataset.value)));
  assert.deepEqual([await kpi('paid'),await kpi('released'),await kpi('decisions')],[460000,190000,0]);
  // Stopping a challenge, by keyboard: Enter opens, Escape closes and focus goes back to the button.
  const cancelCalls=()=>calls(page,'admin_team_challenge_cancel');
  await toggle('c-run').click();
  const stop=detail('c-run').getByRole('button',{name:'إيقاف التحدّي',exact:true});
  await stop.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog',{name:'إيقاف «تحدّي سيروم الورد» استثنائيًا؟'}).waitFor();
  assert.match(await dlg.innerText(),/تعود الجائزة كاملة 300,000 ل\.س إلى رصيد المشرفة هدى/);
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'TEXTAREA');
  await page.keyboard.press('Escape');
  await dialogClosed(page);
  assert.deepEqual(await page.evaluate(()=>[document.activeElement.dataset.gaAct,document.activeElement.dataset.id]),['cancel','c-run']);
  assert.equal((await cancelCalls()).length,0);
  await stop.click();
  const stopReason=dlg.getByLabel('سبب الإيقاف (يُحفظ في سجل التحدّي)',{exact:true}),confirmStop=dlg.getByRole('button',{name:'إيقاف التحدّي وإعادة الجائزة',exact:true});
  await confirmStop.click();
  await dlg.getByText('يلزم كتابة السبب: من 5 إلى 300 حرف.',{exact:true}).waitFor();
  assert.equal((await cancelCalls()).length,0,'no reason, no request');
  await shot(page,'13-cancel-dialog-refused',{fullPage:false});
  // The server's refusal is shown inside the dialog, word for word, and the reason stays.
  await stopReason.fill('خطأ في منتج التحدّي باتفاق مع المشرفة');
  await page.evaluate(()=>{window.ga.fail.admin_team_challenge_cancel='التحدّي غير موجود';});
  await confirmStop.click();
  await dlg.getByRole('alert').filter({hasText:'التحدّي غير موجود'}).waitFor();
  assert.equal(await stopReason.inputValue(),'خطأ في منتج التحدّي باتفاق مع المشرفة');
  await confirmStop.click();
  await toast(page,'أُوقف «تحدّي سيروم الورد» وعادت الجائزة 300,000 ل.س إلى هدى.');
  await dialogClosed(page);
  assert.equal((await cancelCalls()).length,2);
  assert.deepEqual((await cancelCalls()).at(-1),{p_id:'c-run',p_reason:'خطأ في منتج التحدّي باتفاق مع المشرفة'});
  await row('c-run').getByText('أوقفته الإدارة',{exact:true}).first().waitFor();
  await detail('c-run').getByText('خطأ في منتج التحدّي باتفاق مع المشرفة').first().waitFor();
  assert.deepEqual(await hold('c-run'),{held:0,paid:0,released:300000});
  assert.equal(await stop.count(),0,'a closed challenge cannot be stopped again');
  assert.equal(await page.evaluate(()=>!!document.activeElement.closest('article[data-challenge="c-run"]')),true,'focus stays on the challenge');
  await page.waitForFunction(()=>Number(document.querySelector('[data-kpi="held"] strong').textContent.replace(/\D/g,''))===200000&&[...document.querySelectorAll('[data-kpi] strong')].every(el=>Number(el.textContent.replace(/\D/g,''))===Number(el.dataset.value)));
  assert.deepEqual([await kpi('paid'),await kpi('released')],[460000,490000]);
  assert.equal(number(await ws.locator('[data-kpi-total]').innerText()),1150000,'decisions move money between the three; the total never changes');
  await shot(page,'14-after-decisions');
  // The settings tab of a running programme: usage as counts only, the money switch on.
  await tab(ws,'التفعيل والسياسات').click();
  assert.equal(number(await ws.locator('[data-usage="goals"] dd').innerText()),37);
  assert.equal(await ws.getByRole('switch',{name:'حجز الجوائز',exact:true}).isChecked(),true);
  await shot(page,'15-settings-on');
  assert.deepEqual(errors,[]);
  await page.close();

  // ───────── 5. A refused read says so in the server's words and can be retried; a phone; reduced motion ─────────
  ({page,errors,ws}=await open({fixture:'down'}));
  await ws.getByRole('alert').filter({hasText:'هذا الإجراء للإدارة فقط'}).waitFor();
  assert.equal(await ws.locator('article[data-challenge]').count(),0);
  await shot(page,'20-load-error');
  await ws.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
  await ws.locator('article[data-challenge="c-run"]').waitFor();
  assert.equal(await ws.getByRole('alert').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
  ({page,errors,ws}=await open({fixture:'full',viewport:{width:360,height:780},reducedMotion:'reduce'}));
  const phoneRow=id=>ws.locator('article[data-challenge="'+id+'"]');
  await phoneRow('c-settled').waitFor();
  assert.equal(await fits(page),true,'the list fits a 360px phone');
  await shot(page,'30-phone-challenges');
  await phoneRow('c-settled').getByRole('button',{name:/التفاصيل/}).click();
  await phoneRow('c-settled').locator('[data-ga-detail]').waitFor();
  assert.equal(await fits(page),true,'an open challenge fits a 360px phone');
  assert.equal(await phoneRow('c-settled').locator('[data-ga-detail]').evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion: the detail appears in place');
  await shot(page,'31-phone-detail');
  // Every control a thumb has to hit is at least 44px tall.
  const small=await ws.locator('button:visible,[role=tab]:visible').evaluateAll(list=>list.filter(el=>el.getBoundingClientRect().height<44).map(el=>el.textContent.trim()||el.getAttribute('aria-label')));
  assert.deepEqual(small,[]);
  await phoneRow('c-settled').locator('[data-member="m-dana"]').getByRole('button',{name:'صرف للمسوّقة',exact:true}).click();
  const sheet=page.getByRole('dialog');
  await sheet.waitFor();
  const box=await sheet.boundingBox();
  assert.ok(box.x>=0&&box.x+box.width<=360&&box.y>=0&&box.y+box.height<=780,'the dialog stays inside the phone screen');
  assert.equal(await sheet.evaluate(el=>getComputedStyle(el).animationName),'none');
  await shot(page,'32-phone-dialog',{fullPage:false});
  await page.keyboard.press('Escape');
  await dialogClosed(page);
  await tab(ws,'التفعيل والسياسات').click();
  await ws.getByRole('switch',{name:'أهدافي',exact:true}).waitFor();
  assert.equal(await fits(page),true,'the settings fit a 360px phone');
  assert.equal(await ws.locator('.ga-body').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await ws.locator('.club-switch i').first().evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0s');
  await ws.getByRole('switch',{name:'أهدافي',exact:true}).uncheck();
  assert.equal(await ws.locator('[data-ga-savebar]').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  await ws.locator('[data-ga-savebar]').getByText('تغييرات غير محفوظة',{exact:true}).waitFor();
  await shot(page,'33-phone-settings');
  await page.setViewportSize({width:320,height:700});
  assert.equal(await fits(page),true,'the settings fit a 320px phone');
  await tab(ws,/المتابعة/).click();
  await phoneRow('c-settled').locator('[data-ga-detail]').waitFor();
  assert.equal(await fits(page),true,'an open challenge fits a 320px phone');
  await shot(page,'34-phone-320-detail');
  assert.deepEqual(errors,[]);
  await page.close();

  // ───────── 6. The console: its own page between the goals page and NatureCare Plus ─────────
  ({page,errors}=await open({fixture:'fresh'}));
  const routes=await page.evaluate(async()=>(await import('/console-model.js')).ROUTES);
  const at=routes.findIndex(r=>r[0]==='my-goals');
  assert.deepEqual(routes[at]?.slice(0,2),['my-goals','أهدافي وتحدّي الفريق']);
  assert.deepEqual([routes[at-1][0],routes[at+1][0],routes[at][3]],['goals','points','النمو']);
  const pages=await page.evaluate(async()=>{
   const {blankData}=await import('/console-model.js');const {renderPage}=await import('/console-views.js');await (await import('/console-parts.js')).bringAll();
   const state={data:blankData(),route:'my-goals',loaded:true,filters:{},query:'',error:''};
   return {own:renderPage(state),goals:renderPage({...state,route:'goals',catalogue:{programme:{}}}),goalsOff:renderPage({...state,route:'goals'})};
  });
  assert.match(pages.own,/data-goals-admin-slot/);
  assert.doesNotMatch(pages.own,/page-heading/,'the workspace brings its own heading');
  // The goals page links to it whether or not NatureCare Plus is on: this workspace does not depend on it.
  for(const html of [pages.goals,pages.goalsOff])assert.match(html,/data-action="route" data-value="my-goals"/);
  // The app mounts the workspace into its slot, and a statement names the three new ledger entry kinds in Arabic.
  const app=await fs.readFile(path.join(root,'console-app.js'),'utf8');
  assert.match(app,/createGoalsAdmin\(/);
  assert.match(app,/\[data-goals-admin-slot\]/);
  for(const label of ["challenge_hold:'حجز جائزة تحدّي'","challenge_release:'تحرير جائزة تحدّي'","challenge_share:'حصة من جائزة تحدّي'"])assert.ok(app.includes(label),label);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Goals admin browser regression passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
