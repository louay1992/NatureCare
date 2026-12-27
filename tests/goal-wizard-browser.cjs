// The goal creation wizard in the admin console, against synthetic records and no production network: the connected
// stepper, validation, values kept across back and forth, the voucher step, the server simulation with its loading,
// error and retry states, publishing, editing an existing goal, the goals page entry and reduced motion.
// GOAL_WIZARD_SHOTS=<dir> saves a screenshot of every step.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
(async()=>{
 const root=path.resolve(__dirname,'..','dist'),shots=process.env.GOAL_WIZARD_SHOTS;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;if(pathname==='/__goal_test'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-feedback.css"></head><body><main id="club"></main><div id="toast"></div></body></html>');return;}const f=path.join(root,pathname);res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(await fs.readFile(f));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined});
  const origin='http://127.0.0.1:'+server.address().port;
  const open=async(options={})=>{
   const page=await browser.newPage({viewport:{width:1280,height:900},...options}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin+'/__goal_test');
   // Load the module graph before constructing the fixture inside the browser.
   await page.addScriptTag({type:'module',url:origin+'/console-club-centre.js'});
   await page.evaluate(async()=>{
    const {createClubCentre}=await import('/console-club-centre.js');
    const host=document.querySelector('#club');
    const goals=[{id:'goal-old',title:'هدف العيد',reward:'قسيمة',metric:'orders',target:12,starts_at:'2026-12-01T06:00:00.000Z',ends_at:'2026-12-20T19:00:00.000Z',active:true,team_id:null,product_id:null,collection_id:null,reward_id:null,minimum_contribution:1,voucher_kind:'percent',voucher_value:10,voucher_cap:20000,voucher_days:14,max_winners:1}];
    const tables={marketer_programme_settings:[{id:true,level_days:30}],marketer_rewards:[{id:'gift-1',name:'حقيبة عرض',kind:'gift',points:100,quantity:3,active:true}],marketer_sales_goals:goals,marketer_home_cards:[]};
    const programme={club_schema:1,claims:[
       {id:'c1',goal_id:'goal-old',role:'supervisor',leader:true,marketer:'رنا',member_id:null,reward_name:'هدف العيد · هدية',kind:'gift',
        request_no:311,created_at:new Date().toISOString(),stage:'pending',state:'pending',cost:0,recipient_name:'رنا',phone:'0933000000',address:'دمشق'}],tiers:[],campaigns:[],collections:[{id:'collection-1',name:'العناية بالبشرة'}],metrics:{},goal_winner_counts:{'goal-old':1},goal_results:[
       {goal_id:'goal-old',title:'هدف العيد',role:'supervisor',marketer:'رنا',member_id:null,progress:13,target:12,eligible:true,voucher_status:'active',prize_stage:'pending',claim_id:'c1'},
       {goal_id:'goal-old',title:'هدف العيد',role:'marketer',marketer:'ليلى',member_id:'m1',progress:12,target:12,eligible:true}],
     voucher_schema:1,voucher_metrics:{issued:2,active:1,used:1,expired:0,credited:15000},
     vouchers:[{id:'v1',code:'NC-7A2F-19C4',marketer:'ليلى',title:'هدف العيد',status:'used',amount:15000,order_no:412,expires_at:'2026-12-30T10:00:00Z'},{id:'v2',code:'NC-0B3D-88E1',role:'supervisor',marketer:'رنا',title:'هدف العيد',source:'goal',kind:'fixed',value:15000,status:'active',expires_at:'2026-12-30T10:00:00Z'}]};
    window.goalCalls=[];window.simulationFailures=Number(window.simulationFailures||0);window.simulationDelay=1200;
    const backend={read:async name=>structuredClone(tables[name]??[]),rpc:async(name,args)=>{window.goalCalls.push([name,structuredClone(args)]);
     if(name==='admin_goal_simulation'){await new Promise(r=>setTimeout(r,window.simulationDelay));if(window.simulationFailures>0){window.simulationFailures--;throw Error('تعذّر الاتصال بالخادم. أعيدي المحاولة.');}
      const t=args.p_goal.target,reached=t<=10?9:t<=30?4:0,winners=args.p_goal.max_winners?Math.min(reached,args.p_goal.max_winners):reached,each=args.p_goal.voucher_kind==='fixed'?args.p_goal.voucher_value:args.p_goal.voucher_kind==='percent'?Math.min(args.p_goal.voucher_cap,9000):0;
      return {window:{days:14},audience:24,marketers:20,supervisors:4,reached,winners,capped:winners<reached,voucher_cost:winners*each,voucher_max:winners*(args.p_goal.voucher_cap||each),prize_cost:0,total_cost:winners*each,median:Math.round(t/2),
       distribution:[{key:'none',count:5},{key:'quarter',count:3},{key:'half',count:4},{key:'three',count:2},{key:'near',count:24-14-reached},{key:'reached',count:reached}],
       leaders:[{name:'ليلى',progress:t+3,reached:true},{name:'رنا',role:'supervisor',progress:t,reached:true},{name:'هدى',progress:Math.max(1,t-2),reached:false}]};}
     // The goals tab reads goal vouchers from the same list as the Vouchers tab (admin_club_vouchers, source goal).
     if(name==='admin_club_vouchers')return {total:programme.vouchers.length,metrics:programme.voucher_metrics,rows:structuredClone(programme.vouchers)};
     return structuredClone(programme);},
     client:{from:table=>({upsert:async row=>{window.goalCalls.push([table,structuredClone(row)]);const list=tables[table];const i=list.findIndex(x=>x.id===row.id);if(i>=0)list[i]=row;else list.push(row);return {error:null};}})}};
    // The goals section of the club centre page, opened on the wizard (the console's «إنشاء هدف» entry).
    const {createMessages}=await import('/console-feedback.js');
    createClubCentre({backend,notify:createMessages().notify,data:()=>({products:[{id:'product-1',name:'سيروم الورد',active:true}],teams:[{id:'team-1',name:'فريق دمشق',active:true}],captains:[]}),section:'goal-wizard'}).mount(host);
   });
   return {page,errors,sheet:page.locator('#club')};
  };
  const shot=async(page,name)=>{if(shots){await page.waitForTimeout(450);await page.locator('#club').screenshot({path:path.join(shots,name+'.png')});}};
  const calls=(page,name)=>page.evaluate(n=>window.goalCalls.filter(x=>x[0]===n).map(x=>x[1]),name);

  // 1. A new goal from the goals page entry: the wizard opens on the first step.
  let {page,errors,sheet}=await open();
  const stepper=sheet.getByRole('list',{name:'خطوات إنشاء الهدف'});await stepper.waitFor();
  const current=async()=>(await sheet.locator('.goal-step [aria-current="step"]').textContent()).trim();
  assert.match(await current(),/^1\s*الأساس$/);
  assert.equal(await sheet.getByText('الخطوة 1 من 5',{exact:true}).first().count(),1);
  await shot(page,'1-basics');
  const next=()=>sheet.getByRole('button',{name:'التالي',exact:true}).click();
  await page.evaluate(()=>{document.querySelector('.goal-stepper-wrap').dataset.probe='kept';});
  await next();
  assert.match(await current(),/الأساس/,'an empty name keeps the first step');
  const said=label=>sheet.getByLabel(label,{exact:true}).evaluate(el=>[el.getAttribute('aria-invalid'),(el.getAttribute('aria-describedby')||'').split(' ').map(id=>document.getElementById(id)?.textContent||'').join(' ').trim()]);
  assert.deepEqual(await said('اسم الهدف كما تراه المشاركة'),['true','هذا الحقل مطلوب.'],'what is wrong is said under the field, in Arabic');
  await sheet.getByLabel('اسم الهدف كما تراه المشاركة',{exact:true}).fill('تحدي سيروم الورد');
  await sheet.getByLabel('معيار الهدف',{exact:true}).selectOption('units');
  await sheet.getByLabel('منتج محدد (اختياري)',{exact:true}).selectOption('product-1');
  await next();
  assert.match(await current(),/الرقم والفترة/);
  assert.equal(await sheet.locator('.goal-step.done').count(),1,'the finished step turns into a check');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.goal-stepper-wrap')).getPropertyValue('--goal-progress').trim()),'0.25');
  assert.equal(await page.evaluate(()=>document.querySelector('.goal-stepper-wrap').dataset.probe),'kept','the stepper is painted in place so its line can fill');
  // 2. Target and period: validation, quick durations.
  await sheet.getByLabel('عدد القطع المطلوبة',{exact:true}).fill('20');
  await sheet.getByLabel('البداية بتوقيت دمشق',{exact:true}).fill('2026-12-05T09:00');
  await sheet.getByLabel('النهاية بتوقيت دمشق',{exact:true}).fill('2026-12-04T09:00');
  await next();
  await sheet.getByText('يلزم جعل النهاية بعد البداية.',{exact:true}).waitFor();
  assert.equal((await said('النهاية بتوقيت دمشق'))[0],'true');
  await sheet.getByRole('button',{name:'أسبوعان',exact:true}).click();
  assert.equal(await sheet.getByLabel('النهاية بتوقيت دمشق',{exact:true}).inputValue(),'2026-12-19T09:00');
  await shot(page,'2-target');
  await next();
  // 3. Audience.
  assert.match(await current(),/الجمهور/);
  await sheet.getByLabel('الفريق',{exact:true}).selectOption('team-1');
  await sheet.getByLabel('الحد الأقصى للفائزات (اختياري)',{exact:true}).fill('3');
  assert.equal(await sheet.getByLabel('الحد الأدنى للطلبات الشخصية',{exact:true}).count(),0,'only for team goals');
  await sheet.getByText(/بمبيعاتها الشخصية فقط/).waitFor();
  await sheet.getByText(/الحد مشترك بين المسوّقات والمشرفات/).waitFor();
  const fitsWizard=()=>page.evaluate(async()=>{
    await Promise.all(document.querySelector('.goal-step-body').getAnimations().map(animation=>animation.finished));
    const box=document.querySelector('.goal-wizard-block').getBoundingClientRect();
    return [...document.querySelectorAll('.goal-wizard-host input,.goal-wizard-host select,.goal-wizard-footer button')].every(e=>{
      const r=e.getBoundingClientRect();return r.left>=box.left && r.right<=box.right;
    });
  });
  assert.equal(await fitsWizard(),true,'audience fields and footer buttons are fully visible');
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await sheet.locator('.club-tab[aria-current="page"]').evaluate(el=>{
    const tab=el.getBoundingClientRect(), track=el.parentElement.getBoundingClientRect();
    return tab.left>=track.left && tab.right<=track.right;
  }),true,'the active goals tab is fully in view');
  await shot(page,'3-audience');
  // Back keeps every value.
  await sheet.getByRole('button',{name:'السابق',exact:true}).click();
  assert.equal(await sheet.getByLabel('عدد القطع المطلوبة',{exact:true}).inputValue(),'20');
  assert.ok(await sheet.locator('.goal-step-body.back').count(),'going back slides from the other side');
  await next();
  assert.equal(await sheet.getByLabel('الحد الأقصى للفائزات (اختياري)',{exact:true}).inputValue(),'3');
  await next();
  // 4. Reward with a fixed voucher.
  assert.match(await current(),/الجائزة/);
  await sheet.getByRole('radio',{name:'مبلغ ثابت إلى الرصيد'}).check();
  await sheet.getByLabel('قيمة القسيمة (ل.س)',{exact:true}).fill('25000');
  await sheet.getByLabel('مدة الصلاحية بالأيام من الإصدار',{exact:true}).fill('10');
  await sheet.locator('.goal-ticket').getByText('قسيمة 25,000 ل.س تُضاف إلى الرصيد',{exact:true}).waitFor();
  await shot(page,'4-reward-voucher');
  await sheet.getByRole('radio',{name:'نسبة من طلب قادم'}).check();
  await sheet.getByLabel('الحد الأعلى للقسيمة (ل.س)',{exact:true}).waitFor();
  await sheet.getByRole('radio',{name:'مبلغ ثابت إلى الرصيد'}).check();
  await sheet.getByLabel('قيمة القسيمة (ل.س)',{exact:true}).fill('25000');
  // 5. Review: the simulation loads with a skeleton, fails once, retries and shows the result.
  await page.evaluate(()=>{window.simulationFailures=1;});
  await next();
  assert.match(await current(),/المراجعة/);
  await sheet.getByLabel('جارٍ حساب المحاكاة').waitFor();
  assert.equal(await sheet.getByRole('button',{name:'نشر الهدف',exact:true}).isDisabled(),true,'no publishing before the simulation');
  await shot(page,'5a-review-loading');
  await sheet.getByText('تعذّر الاتصال بالخادم. أعيدي المحاولة.',{exact:true}).waitFor();
  await shot(page,'5b-review-error');
  await page.evaluate(()=>{document.querySelector('.goal-step-body').dataset.probe='kept';});
  await sheet.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
  await sheet.getByText('يبلغن الهدف',{exact:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>document.querySelector('.goal-step-body').dataset.probe),'kept','the simulation repaints in place without sliding the step again');
  const simulated=(await calls(page,'admin_goal_simulation')).at(-1).p_goal;
  assert.deepEqual([simulated.metric,simulated.target,simulated.product_id,simulated.team_id,simulated.max_winners,simulated.voucher_kind,simulated.voucher_value,simulated.voucher_days,simulated.starts_at],
   ['units',20,'product-1','team-1',3,'fixed',25000,10,'2026-12-05T06:00:00.000Z']);
  const tiles=await sheet.locator('.goal-sim-tiles').first().innerText();
  assert.match(tiles,/3\s*من 24/);assert.match(tiles,/75,000 ل\.س/);assert.match(tiles,/بلغته 4/);
  assert.equal(await sheet.getByRole('listitem').filter({hasText:'يبلغن الهدف'}).count(),1);
  await sheet.getByText('المسوّقات 20 · مشرفات الفرق 4',{exact:true}).waitFor();
  await sheet.locator('.goal-sim-leaders summary').click();
  await sheet.getByText('رنا · مشرفة فريق',{exact:true}).waitFor();
  await shot(page,'5c-review-simulation');
  // Jumping back from the review through the stepper and returning re-runs the simulation only when something changed.
  await sheet.getByRole('button',{name:/^الخطوة 2: الرقم والفترة/}).click();
  await sheet.getByLabel('عدد القطع المطلوبة',{exact:true}).fill('8');
  await sheet.getByRole('button',{name:/^الخطوة 5: المراجعة/}).click();
  await page.waitForFunction(()=>window.goalCalls.filter(x=>x[0]==='admin_goal_simulation').length===3);
  await sheet.getByText('يبلغن الهدف',{exact:true}).first().waitFor();
  await sheet.getByRole('button',{name:/^الخطوة 4: الجائزة/}).click();
  await sheet.getByRole('button',{name:/^الخطوة 5: المراجعة/}).click();
  await sheet.getByText('يبلغن الهدف',{exact:true}).first().waitFor();
  assert.equal((await calls(page,'admin_goal_simulation')).length,3,'unchanged goal: no new simulation');
  await sheet.getByRole('button',{name:'نشر الهدف',exact:true}).click();
  await sheet.getByRole('heading',{name:'نُشر الهدف',exact:true}).waitFor();
  const saved=(await calls(page,'marketer_sales_goals')).at(-1);
  assert.equal(saved.active,true);assert.equal(saved.title,'تحدي سيروم الورد');assert.equal(saved.target,8);assert.equal(saved.voucher_kind,'fixed');
  assert.equal(saved.reward,'قسيمة 25,000 ل.س تُضاف إلى الرصيد','an empty reward text takes the voucher description');
  assert.equal(saved.voucher_cap,null);assert.equal(saved.ends_at,'2026-12-19T06:00:00.000Z');
  assert.equal(await sheet.locator('.goal-step.done').count(),5);
  await shot(page,'6-published');
  await sheet.getByRole('button',{name:'العودة إلى الأهداف',exact:true}).click();
  await page.locator('#toast .nc-message').getByText('تم حفظ الهدف.',{exact:true}).waitFor();
  await sheet.getByText('NC-7A2F-19C4 · ليلى',{exact:true}).waitFor();
  await sheet.getByText('NC-0B3D-88E1 · رنا · مشرفة فريق',{exact:true}).waitFor();
  await sheet.getByText('الفائزات 1 من 1',{exact:true}).waitFor();
  const winner=sheet.locator('.list-row',{hasText:'هدف العيد · رنا · مشرفة فريق'});
  assert.match(await winner.innerText(),/بلغت الهدف · قسيمة فعّالة · طلب الجائزة · قيد المراجعة/);
  await sheet.getByText('هدف العيد · ليلى · مسوّقة',{exact:true}).waitFor();
  await sheet.getByText(/اكتمل عدد الفائزات/).waitFor();
  await shot(page,'7-goals-list');
  // Editing an existing goal opens on the review with every step reachable.
  await sheet.locator('.list-row',{hasText:'هدف العيد'}).getByRole('button',{name:'تعديل',exact:true}).click();
  assert.match(await current(),/المراجعة/);
  await sheet.getByText('قسيمة 10% من قيمة المنتجات المؤهلة قبل الربح، حتى 20,000 ل.س',{exact:true}).waitFor();
  await sheet.getByText('يبلغن الهدف',{exact:true}).first().waitFor();
  await sheet.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
  await sheet.getByRole('heading',{name:'حُفظت المسودة',exact:true}).waitFor();
  const draft=(await calls(page,'marketer_sales_goals')).at(-1);
  assert.deepEqual([draft.id,draft.active,draft.voucher_kind,draft.voucher_cap],['goal-old',false,'percent',20000]);
  await sheet.getByRole('button',{name:'العودة إلى الأهداف',exact:true}).click();
  await sheet.locator('.club-tab[data-club-section="claims"]').click();
  await sheet.getByRole('searchbox',{name:'بحث في الطلبات'}).fill('مشرفة فريق');
  const request=sheet.locator('article[data-claim="c1"]');
  assert.match(await request.innerText(),/رنا · مشرفة فريق/);
  await request.getByRole('button',{name:'تجهيز',exact:true}).click();
  await request.getByRole('button',{name:'إلغاء طلب الجائزة',exact:true}).waitFor();
  await shot(page,'7b-goal-prize');
  await sheet.locator('.club-tab[data-club-section="vouchers"]').click();
  const voucher=sheet.locator('li[data-voucher="v2"]');
  assert.match(await voucher.innerText(),/رنا · مشرفة فريق/);
  await voucher.getByRole('button',{name:'تمديد',exact:true}).click();
  await page.getByLabel('سبب التمديد (اختياري، يصل المشرفة)').waitFor();
  assert.deepEqual(errors,[]);
  await page.close();

  // Narrow screen and reduced motion: same journey, no movement.
  ({page,errors,sheet}=await open({viewport:{width:390,height:844},reducedMotion:'reduce'}));
  await sheet.getByRole('list',{name:'خطوات إنشاء الهدف'}).waitFor();
  await sheet.getByLabel('اسم الهدف كما تراه المشاركة',{exact:true}).fill('هدف قصير');
  await sheet.getByLabel('معيار الهدف',{exact:true}).selectOption('team_orders');
  await next();
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.goal-step-body')).animationName),'none');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.goal-stepper-fill')).transitionDuration),'0s');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'no horizontal scroll');
  await shot(page,'8-mobile-reduced');
  await sheet.getByLabel('عدد طلبات الفريق',{exact:true}).fill('5');
  await sheet.getByLabel('البداية بتوقيت دمشق',{exact:true}).fill('2026-12-05T09:00');
  await sheet.getByRole('button',{name:'أسبوعان',exact:true}).click();
  await next();
  await sheet.getByLabel('الحد الأدنى للطلبات الشخصية',{exact:true}).fill('2');
  await sheet.getByText(/للمشرفة تُحسب طلباتها الشخصية وحدها/).waitFor();
  assert.equal(await fitsWizard(),true,'the team metric fills a narrow screen without clipped controls');
  await shot(page,'9-mobile-audience');
  assert.deepEqual(errors,[]);
  await page.close();

  // The goals page is the entry point: create a goal or manage goals and vouchers; without the Club it says so.
  ({page,errors}=await open());
  const entry=await page.evaluate(async()=>{const {program}=await import('/console-views.js');document.querySelector('#club').remove();document.querySelector('.club-overlays')?.remove();
   const main=document.createElement('main');main.id='main';document.body.append(main);main.innerHTML=program({route:'goals',catalogue:{programme:true}});
   const off=program({route:'goals',catalogue:{programme:false}});
   return {create:main.querySelector('[data-action="goal-wizard"]')?.textContent.trim(),manage:main.querySelector('[data-action="sales-programme"]')?.textContent.trim(),steps:main.querySelectorAll('.program-steps article').length,off:off.includes('data-action="goal-wizard"'),offNote:off.includes('يتطلب تفعيل NatureCare Plus')};});
  assert.deepEqual(entry,{create:'إنشاء هدف',manage:'إدارة الأهداف والقسائم',steps:5,off:false,offNote:true});
  if(shots){await page.waitForTimeout(300);await page.locator('#main').screenshot({path:path.join(shots,'0-goals-page.png')});}
  assert.deepEqual(errors,[]);
  console.log('Goal wizard: stepper, validation, back and forth, voucher, simulation loading, error and retry, publish, edit as draft, narrow screen and reduced motion passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
