// «إعدادات حوافز التوصيل» and «حوافز التوصيل» in the console against local, synthetic server responses. Nothing here
// reaches a real service. It walks the owner's journey: the shared plan (each tier's ratio, amount per delivered order and
// one-time bonus; «غير مصنف» below the first) → a captain's own plan → switching incentives on for the captains who are
// ready → following the cycles: an ended cycle is prepared, approved (one accrual) and paid from custody → «مدفوع».
// Screenshots go to test-results/incentives/.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const fixture=`
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 const fail=message=>Promise.resolve({data:null,error:{message}});
 const NAMES={bronze:'البرونزية',silver:'الفضية',gold:'الذهبية',platinum:'البلاتينية'},RANK={bronze:1,silver:2,gold:3,platinum:4};
 const shape=list=>list.map(t=>({key:t.key,name:NAMES[t.key],rank:RANK[t.key],min:t.min/100,min_percent:t.min,per_order:t.per_order,bonus:t.bonus}));
 let plan=[{key:'bronze',min:80,per_order:1000,bonus:0},{key:'silver',min:85,per_order:1500,bonus:0},{key:'gold',min:90,per_order:2000,bonus:10000},{key:'platinum',min:95,per_order:2500,bonus:25000}];
 let sla=48,log=[];
 const day=864e5,now=Date.now(),iso=t=>new Date(t).toISOString();
 const cycle=(id,no,start,state,source='global')=>({id,cycle_no:no,starts_at:iso(start),ends_at:iso(start+30*day),sla_hours:48,plan_source:source,currency:'ل.س',running:state==='open',state});
 const captains={
  c1:{captain_id:'c1',name:'سامي الخطيب',phone:'0933000001',active:true,province:'دمشق',tiers:null,sla_hours:null,cycle:cycle('y1',11,now-10*day,'open')},
  c2:{captain_id:'c2',name:'نور الحلبي',phone:'0933000002',active:true,province:'حلب',tiers:null,sla_hours:null,cycle:cycle('y2',12,now-5*day,'open')},
  c3:{captain_id:'c3',name:'رامي العلي',phone:'0933000003',active:true,province:'دمشق',tiers:null,sla_hours:null,cycle:null},
  c4:{captain_id:'c4',name:'هالة الشامي',phone:'0933000004',active:true,province:'حمص',tiers:null,sla_hours:null,cycle:cycle('y4',9,now-40*day,'ready')}};
 const planJson=()=>({tiers:shape(plan),sla_hours:sla,currency:'ل.س',note:null,updated_by:'qa@example.test',updated_at:iso(now-day),pays:true,can_edit:true,
  captains:Object.values(captains).map(c=>({...c,custom:!!(c.tiers||c.sla_hours),tiers:c.tiers?shape(c.tiers):null,
   can_activate:c.active&&(!c.cycle||c.cycle.state!=='open')})),history:log});
 const sum=o=>({open:true,configured:true,enabled:true,currency:'ل.س',cancelled:4,late:8,on_time:3,excluded:1,needs_review:0,objections:0,state_reason:'qualified',next_reachable:true,bonus:0,...o});
 const tiers=shape(plan);
 const rows={
  c1:{captain_id:'c1',name:'سامي الخطيب',province:'دمشق',province_id:'p1',state:'open',...sum({delivered:88,denominator:100,ratio:0.88,ratio_display:88,tier:tiers[1],next_tier:tiers[2],per_order:1500,expected:132000,needed_next:2})},
  c2:{captain_id:'c2',name:'نور الحلبي',province:'حلب',province_id:'p2',state:'open',...sum({delivered:57,denominator:60,ratio:0.95,ratio_display:95,tier:tiers[3],next_tier:null,per_order:2500,bonus:25000,expected:167500,needed_next:null})},
  c4:{captain_id:'c4',name:'هالة الشامي',province:'حمص',province_id:'p3',state:'ready',...sum({open:false,delivered:90,denominator:100,ratio:0.9,ratio_display:90,tier:tiers[2],next_tier:tiers[3],per_order:2000,bonus:10000,expected:190000,needed_next:5,next_reachable:false})}};
 let statement=null,entries=[];
 const statementJson=()=>{if(!statement)return null;const entitled=entries.filter(e=>e.kind==='accrual').reduce((a,e)=>a+e.amount,0),paid=entries.filter(e=>e.kind==='payout').reduce((a,e)=>a+e.amount,0);
  return {...statement,status:statement.status==='approved'&&entitled>0&&paid>=entitled?'paid':statement.status,entitled,paid,remaining:Math.max(entitled-paid,0),entries,blocking:false};};
 const first={c1:captains.c1.cycle,c2:captains.c2.cycle,c4:captains.c4.cycle};
 const row=c=>{const r=rows[c],s=c==='c4'?statementJson():null;return {...r,cycle:first[c],state:s?s.status:r.state,statement_id:s?.id||null,entitled:s?.entitled||0,paid:s?.paid||0,remaining:s?.remaining||0};};
 // A captain switched on again before his payout: his new cycle and, beside it, the ended one until it is paid.
 const fresh=c=>({...rows[c],...sum({delivered:0,denominator:0,ratio:null,ratio_display:null,tier:null,next_tier:tiers[0],per_order:0,bonus:0,expected:0,needed_next:null,state_reason:'no_orders'}),state:'open',cycle:captains[c].cycle,entitled:0,paid:0,remaining:0});
 const board=()=>['c1','c2','c4'].flatMap(c=>{const r=row(c);return captains[c].cycle.id!==first[c].id?[fresh(c),...(r.state==='paid'?[]:[r])]:[r];});
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:()=>{const q={then:(ok,err)=>answer([]).then(ok,err)};for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:async(name,args={})=>{
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   window.calls.push([name,JSON.parse(JSON.stringify(args))]);
   if(name==='admin_incentive_plan')return answer(planJson());
   if(name==='admin_incentive_plan_set'){const t=args.p_tiers;for(let i=1;i<4;i++)if(t[i].min<=t[i-1].min)return fail('نسبة كل باقة أعلى من التي قبلها');
    log.unshift({id:log.length+1,captain_id:null,after:{tiers:shape(t),sla_hours:args.p_sla_hours},actor:'qa@example.test',at:iso(Date.now())});plan=t;sla=args.p_sla_hours;return answer(planJson());}
   if(name==='admin_incentive_captain_plan_set'){const c=captains[args.p_captain];c.tiers=args.p_tiers;c.sla_hours=args.p_sla_hours;
    log.unshift({id:log.length+1,captain_id:c.captain_id,captain:c.name,after:args.p_tiers||args.p_sla_hours?{tiers:args.p_tiers?shape(args.p_tiers):null,sla_hours:args.p_sla_hours}:null,actor:'qa@example.test',at:iso(Date.now())});return answer(planJson());}
   if(name==='admin_incentive_activate'){if(window.holdStart)await window.holdStart;const started=[],skipped=[];
    for(const id of args.p_captains){const c=captains[id];if(c.cycle&&c.cycle.state==='open'){skipped.push({captain_id:id,name:c.name,reason:'running',ends_at:c.cycle.ends_at});continue;}
     c.cycle=cycle('n'+id,20+started.length,Date.now(),'open',c.tiers?'captain':'global');started.push({captain_id:id,name:c.name,cycle_id:c.cycle.id,starts_at:c.cycle.starts_at,ends_at:c.cycle.ends_at});}
    return answer({started,skipped});}
   if(name==='admin_incentive_board'){const list=board().filter(r=>!args.p_query||r.name.includes(args.p_query)).filter(r=>!args.p_status||r.state===args.p_status);
    return answer({total:list.length,offset:0,limit:50,can_edit:true,can_pay:true,rows:list,
     totals:{expected:{'ل.س':list.filter(r=>['open','ready','review'].includes(r.state)).reduce((a,r)=>a+r.expected,0)},entitled:list.reduce((a,r)=>a+r.entitled,0),paid:list.reduce((a,r)=>a+r.paid,0),
      states:{open:2,ready:1,review:0,approved:0,paid:0},tiers:{none:0,bronze:0,silver:1,gold:1,platinum:1},near_threshold:1,needs_review:0,objections:0}});}
   if(name==='admin_incentive_detail'){const c=args.p_captain,y=args.p_cycle,latest=captains[c].cycle;
    const base=y===latest.id&&latest.id!==first[c].id?fresh(c):{...row(c),...(y==='old'+c?{state:'paid',cycle:cycle('old'+c,3,now-80*day,'paid')}:{})};
    return answer({...base,tiers,cycles:[...(latest.id!==first[c].id?[latest]:[]),first[c],cycle('old'+c,3,now-80*day,'paid')],statement:y===first.c4.id?statementJson():null,objections:[],reviews:[],can_edit:true,can_pay:true});}
   if(name==='admin_incentive_orders')return answer({group:args.p_group,total:2,offset:0,limit:50,cycle_id:args.p_cycle,items:[
    {order_id:'o1',order_no:501,class:'late',reason:'تجاوز مهلة 48 ساعة',section:'act',due_at:iso(now-day),area:'المزة',status:'no_answer',reviewed:false,objection:null},
    {order_id:'o2',order_no:502,class:'late',reason:'متابعة فائتة',section:'act',due_at:iso(now-36e5),area:'كفرسوسة',status:'assigned',reviewed:false,objection:null}]});
   if(name==='admin_incentive_prepare'){statement=statement||{id:'s1',statement_no:7,cycle_id:'y4',status:'review',tier:'gold',per_order:2000,bonus:10000,amount:190000,currency:'ل.س',fingerprint:'fp-1',prepared_at:iso(Date.now())};return answer(statementJson());}
   if(name==='admin_incentive_approve'){if(args.p_fingerprint!=='fp-1')return fail('تغيّرت بيانات الكشف بعد المعاينة؛ أعد المعاينة قبل الاعتماد');
    if(statement.status!=='approved'){statement.status='approved';statement.approved_at=iso(Date.now());statement.approved_by='qa@example.test';entries.push({id:'e1',entry_no:1,kind:'accrual',amount:190000,currency:'ل.س',created_at:iso(Date.now())});}
    return answer(statementJson());}
   if(name==='admin_incentive_settle'){const s=statementJson();if(entries.some(e=>e.id===args.p_id))return answer(s);if(s.remaining<=0)return fail('صُرف حافز هذا الكشف كاملاً');
    entries.push({id:args.p_id,entry_no:entries.length+1,kind:'payout',method:'custody',amount:s.remaining,currency:'ل.س',reference:'خصم من العهدة',paid_on:'2026-12-01',created_at:iso(Date.now())});return answer(statementJson());}
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

const settled=page=>page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
(async()=>{
 const root=path.resolve('dist');
 await fs.mkdir(path.resolve('test-results/incentives'),{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 const called=(page,name,test=()=>true)=>page.waitForFunction(([n,t])=>window.calls.some(([c,a])=>c===n&&new Function('a','return '+t)(a)),[name,String(test).replace(/^a=>/,'')]);
 const count=(page,name)=>page.evaluate(n=>window.calls.filter(([c])=>c===n).length,name);
 const context=async(viewport,extra={})=>{const c=await browser.newContext({serviceWorkers:'block',viewport,locale:'ar-SY',...extra});
  await c.route('**/*',r=>{const url=r.request().url();
   if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   return url.startsWith(origin)?r.continue():r.abort();});return c;};
 let origin;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  origin='http://127.0.0.1:'+server.address().port;
  const page=await (await context({width:1366,height:900})).newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));

  // The shared plan: «غير مصنف» below the first tier, then four tiers with their ratio, amount per order and bonus.
  await page.goto(origin+'/console#incentive-settings');
  await page.getByRole('heading',{level:1,name:'إعدادات حوافز التوصيل'}).waitFor({timeout:15000});
  const main=page.locator('#main'),sheet=page.locator('#sheet');
  const ladder=main.locator('.incs-plan .incs-ladder');
  await ladder.getByText('غير مصنف').waitFor();
  await ladder.getByText('أقل من 80%').waitFor();
  await ladder.getByText('الباقة البلاتينية').waitFor();
  await ladder.getByText('+ 25,000 ل.س مرة واحدة').waitFor();
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-plan.png')});

  await main.getByRole('button',{name:'تعديل الخطة'}).click();
  const form=main.locator('#incs-plan-form');
  await form.locator('[name=platinum-per_order]').fill('3000');
  await form.locator('[name=platinum-bonus]').fill('50,000');
  await form.locator('[data-incs-sample="platinum"]').getByText('350,000 ل.س').waitFor();
  await form.locator('[name=gold-min]').fill('96');
  await main.getByRole('button',{name:'حفظ الخطة العامة'}).click();
  await form.getByText('نسبة كل باقة أعلى من التي قبلها').waitFor();
  assert.equal(await count(page,'admin_incentive_plan_set'),0,'the console explains the mistake before saving');
  await form.locator('[name=gold-min]').fill('90');
  await form.locator('[name=bronze-min]').fill('75');
  await form.getByText('كل نسبة أقل من 75%: لا حافز في الدورة.').waitFor();
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-plan-edit.png')});
  await main.getByRole('button',{name:'حفظ الخطة العامة'}).click();
  await called(page,'admin_incentive_plan_set',a=>a.p_tiers[0].min===75&&a.p_tiers[3].per_order===3000&&a.p_tiers[3].bonus===50000&&a.p_sla_hours===48);
  await main.getByText('حُفظت الخطة العامة. تسري على الدورات التي تبدأ من الآن.').waitFor();
  await ladder.getByText('+ 50,000 ل.س مرة واحدة').waitFor();

  // A captain's own plan: chosen in his record, with its own tiers.
  await main.locator('tr[data-incs-captain="c3"]').click();
  await sheet.getByRole('heading',{name:'رامي العلي'}).waitFor();
  await sheet.getByText('لم تُفعَّل حوافز هذا الكابتن بعد.').waitFor();
  await sheet.getByRole('button',{name:'تعديل'}).click();
  await sheet.getByText('خطة خاصة به').click();
  const own=sheet.locator('#incs-captain-form');
  await own.locator('[name=silver-per_order]').waitFor();
  await own.locator('[name=silver-per_order]').fill('1800');
  await sheet.getByRole('button',{name:'حفظ خطة الكابتن'}).click();
  await called(page,'admin_incentive_captain_plan_set',a=>a.p_captain==='c3'&&a.p_tiers&&a.p_tiers[1].per_order===1800);
  await sheet.locator('.detail-block h3',{hasText:'خطة خاصة'}).waitFor();
  await page.locator('#sheet [data-action="close"]').first().click();
  await main.locator('tr[data-incs-captain="c3"] .badge',{hasText:'خطة خاصة'}).waitFor();

  // Switching on: only the captains whose cycle has ended or never started can be chosen; one tap asks to confirm.
  assert.equal(await main.locator('tr[data-incs-captain="c1"] [data-incs-pick]').count(),0,'a running cycle cannot be switched on again');
  await main.getByRole('button',{name:'تحديد كل الجاهزين (2)'}).click();
  await main.getByRole('button',{name:'تفعيل الحوافز (2)'}).click();
  await sheet.getByRole('heading',{name:'تفعيل 2 كباتن'}).waitFor();
  await sheet.getByText('هالة الشامي').waitFor();
  assert.equal(await count(page,'admin_incentive_activate'),0,'the first tap only asks to confirm');
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-activate.png')});
  // Pressed twice it starts one cycle, and it says what it is doing.
  await page.evaluate(()=>{window.holdStart=new Promise(r=>{window.releaseStart=r;});});
  await sheet.getByRole('button',{name:'بدء الدورة الآن'}).dblclick();
  await sheet.getByRole('button',{name:'جارٍ التفعيل…'}).waitFor();
  assert.equal(await count(page,'admin_incentive_activate'),1);
  await page.evaluate(()=>{window.holdStart=null;window.releaseStart();});
  await called(page,'admin_incentive_activate',a=>a.p_captains.length===2&&a.p_captains.includes('c3')&&a.p_captains.includes('c4'));
  await sheet.getByText('بدأت دورة كابتنين',{exact:true}).waitFor();
  await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
  await main.locator('tr[data-incs-captain="c3"] .badge',{hasText:'دورة جارية'}).waitFor();
  await main.getByText('لا كابتن جاهز للتفعيل الآن').waitFor();

  // Following the cycles: an ended cycle is prepared, approved with a second tap naming the amount, then paid from custody.
  await page.locator('#section-tabs').getByRole('link',{name:'الدورات'}).click();
  await page.getByRole('heading',{level:1,name:'حوافز التوصيل'}).waitFor();
  await main.locator('tr[data-inc-row]').first().waitFor();
  assert.deepEqual(await main.locator('tr[data-inc-row]').evaluateAll(r=>r.map(x=>x.dataset.incRow)),['y1','y2','nc4','y4'],
   'switched on again before her payout, the captain keeps her ended cycle on the board beside the new one');
  await main.getByText('88%').first().waitFor();
  await main.locator('tr[data-inc-row="y2"]').getByText('+ 25,000 ل.س').waitFor();
  await main.locator('tr[data-inc-row="y1"]').click();
  await sheet.getByRole('heading',{name:'سامي الخطيب'}).waitFor();
  await sheet.locator('.inc-plan-table tr.hit',{hasText:'الفضية'}).waitFor();
  await sheet.locator('.inc-order').first().waitFor();
  await sheet.getByText('يُعدّ الكشف بعد نهاية الدورة').waitFor();
  await called(page,'admin_incentive_orders',a=>a.p_cycle==='y1');
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-cycle.png')});
  await page.locator('#sheet [data-action="close"]').first().click();
  await main.locator('tr[data-inc-row="y4"]').click();
  await sheet.getByRole('heading',{name:'هالة الشامي'}).waitFor();
  await sheet.getByRole('button',{name:'إعداد الكشف للمراجعة'}).click();
  await called(page,'admin_incentive_prepare',a=>a.p_cycle==='y4');
  await sheet.locator('.inc-statement').getByText('10,000 ل.س').first().waitFor();
  await sheet.getByRole('button',{name:'اعتماد الكشف'}).click();
  assert.equal(await count(page,'admin_incentive_approve'),0,'the first tap only asks to confirm');
  await sheet.getByRole('button',{name:/تأكيد اعتماد 190,000/}).click();
  await called(page,'admin_incentive_approve',a=>a.p_fingerprint==='fp-1');
  await sheet.getByText('قيد استحقاق #1').waitFor();
  await sheet.getByRole('button',{name:'صرف الحافز من العهدة'}).click();
  await sheet.locator('#inc-pay-form').getByText('190,000 ل.س').first().waitFor();
  assert.equal(await count(page,'admin_incentive_settle'),0,'the first tap only asks to confirm');
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-settle.png')});
  const loaded=await count(page,'admin_incentive_orders');
  await sheet.getByRole('button',{name:'تأكيد الخصم من العهدة'}).click();
  await called(page,'admin_incentive_settle',a=>a.p_statement==='s1'&&!!a.p_id);
  await sheet.locator('.inc-statement .badge',{hasText:'مدفوع'}).waitFor();
  await sheet.getByText('خصم من العهدة #2').waitFor();
  assert.equal(await sheet.getByRole('button',{name:'صرف الحافز من العهدة'}).count(),0,'nothing is left to pay');
  await sheet.getByRole('button',{name:'إعادة التفعيل من الإعدادات'}).waitFor();
  await page.locator('#sheet [data-action="close"]').first().click();
  await main.locator('tr[data-inc-row="y4"]').waitFor({state:'detached'});
  await main.locator('tr[data-inc-row="nc4"]').click();
  await sheet.getByText('لا توجد طلبات محتسبة').first().waitFor();
  // An earlier cycle stays readable from the record, once the record has redrawn with the payout.
  await page.waitForFunction(n=>window.calls.filter(([c])=>c==='admin_incentive_orders').length>n,loaded);
  await settled(page);
  await sheet.locator('select[data-inc-cycle]').selectOption('oldc4');
  await called(page,'admin_incentive_detail',a=>a.p_captain==='c4'&&a.p_cycle==='oldc4');
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-paid.png')});

  // Phone: the plan as a ladder, captains as cards with the activation dock under the thumb, the record full screen.
  const mobile=await (await context({width:390,height:844},{deviceScaleFactor:2,isMobile:true,hasTouch:true})).newPage();
  mobile.on('pageerror',e=>errors.push(e.message));
  await mobile.goto(origin+'/console#incentive-settings');
  await mobile.locator('#main .incs-card').first().waitFor({timeout:15000});
  const pick=mobile.locator('#main .incs-card[data-incs-captain="c3"] [data-incs-pick]');
  await pick.check();
  const dock=mobile.locator('#main .incs-dock.on');
  await dock.getByRole('button',{name:'تفعيل الحوافز (1)'}).waitFor();
  await settled(mobile);
  const box=await dock.boundingBox(),tab=await mobile.locator('.tabbar').boundingBox();
  assert.ok(box&&tab&&box.y+box.height<=tab.y+1,'the activation dock stays above the bottom bar');
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-settings.png')});
  await mobile.locator('#main .incs-card[data-incs-captain="c1"]').getByRole('button',{name:'الخطة والتفعيل'}).click();
  const record=mobile.locator('#sheet');
  await record.getByText('الباقة البلاتينية').first().waitFor();
  assert.ok((await record.boundingBox()).width>=389,'a captain\'s plan fills the phone screen');
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-captain-plan.png')});

  await mobile.goto(origin+'/console#incentives');
  await mobile.locator('#main .inc-card').first().waitFor({timeout:15000});
  assert.deepEqual(await mobile.locator('#main .inc-card').evaluateAll(c=>c.map(x=>x.dataset.incRow)),['y1','y2','y4']);
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-board.png')});
  await mobile.locator('#main .inc-card[data-inc-row="y2"]').click();
  await record.getByText('الباقة البلاتينية').first().waitFor();
  assert.ok((await record.boundingBox()).width>=389,'the record fills the phone screen');
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-record.png')});
  assert.deepEqual(errors,[]);
  console.log('incentives console: passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
