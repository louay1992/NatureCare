// «حوافز التوصيل» in the console against local, synthetic server responses. Nothing here reaches a real service.
// It walks the owner's journey: the month's board → a captain's settings with the four tiers following the amount and
// his own delivery time → a closed month: prepare, approve (one accrual), then pay it by deducting it from custody → «مدفوع».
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
 const tiers=[{key:'bronze',name:'البرونزية',rank:1,min:0.8,factor:0.4},{key:'silver',name:'الفضية',rank:2,min:0.85,factor:0.6},
  {key:'gold',name:'الذهبية',rank:3,min:0.9,factor:0.8},{key:'platinum',name:'البلاتينية',rank:4,min:0.95,factor:1}];
 const CUR='2026-12-01',PREV='2026-11-01';
 const sum=(o)=>({open:true,configured:true,enabled:true,cap:2500,currency:'ل.س',cancelled:4,late:8,on_time:3,excluded:1,needs_review:0,objections:0,
  state_reason:'qualified',next_reachable:true,...o});
 const rows={
  [CUR]:[
   {captain_id:'c1',name:'سامي الخطيب',province:'دمشق',province_id:'p1',state:'open',...sum({delivered:88,denominator:100,ratio:0.88,ratio_display:88,tier:tiers[1],next_tier:tiers[2],per_order:1500,expected:132000,needed_next:2})},
   {captain_id:'c2',name:'نور الحلبي',province:'حلب',province_id:'p2',state:'open',...sum({cap:3000,delivered:57,denominator:60,ratio:0.95,ratio_display:95,tier:tiers[3],next_tier:null,per_order:3000,expected:171000,needed_next:null})},
   {captain_id:'c3',name:'رامي العلي',province:'دمشق',province_id:'p1',state:'open',...sum({configured:false,enabled:false,cap:0,delivered:0,denominator:0,ratio:null,ratio_display:null,tier:null,next_tier:null,per_order:0,expected:0,state_reason:'not_configured'})}],
  [PREV]:[
   {captain_id:'c1',name:'سامي الخطيب',province:'دمشق',province_id:'p1',state:'ready',...sum({open:false,delivered:90,denominator:100,ratio:0.9,ratio_display:90,tier:tiers[2],next_tier:tiers[3],per_order:2000,expected:180000,needed_next:5,next_reachable:false})}]};
 let statement=null,settings={current:{effective_month:PREV,enabled:true,cap_amount:2500,currency:'ل.س'},next:null},changes=[],entries=[];
 const statementJson=()=>{if(!statement)return null;const entitled=entries.filter(e=>e.kind==='accrual').reduce((a,e)=>a+e.amount,0),paid=entries.filter(e=>e.kind==='payout').reduce((a,e)=>a+e.amount,0);
  return {...statement,status:statement.status==='approved'&&entitled>0&&paid>=entitled?'paid':statement.status,entitled,paid,remaining:Math.max(entitled-paid,0),entries,blocking:false};};
 const row=(c,m)=>{const r=rows[m].find(x=>x.captain_id===c);const s=m===PREV&&c==='c1'?statementJson():null;return {...r,state:s?s.status:r.state,statement_id:s?.id||null,entitled:s?.entitled||0,paid:s?.paid||0,remaining:s?.remaining||0};};
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  from:()=>{const q={then:(ok,err)=>answer([]).then(ok,err)};for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:(name,args={})=>{
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   window.calls.push([name,args]);
   const m=args.p_month||CUR;
   if(name==='admin_incentive_board'){const list=rows[m].map(r=>row(r.captain_id,m)).filter(r=>!args.p_query||r.name.includes(args.p_query));
    return answer({month:m,current_month:CUR,total:list.length,offset:0,limit:50,can_edit:true,can_pay:true,rows:list,
     totals:{expected:{'ل.س':list.reduce((a,r)=>a+(r.enabled?r.expected:0),0)},entitled:list.reduce((a,r)=>a+r.entitled,0),paid:list.reduce((a,r)=>a+r.paid,0),
      tiers:{none:list.filter(r=>!r.tier).length,bronze:0,silver:list.filter(r=>r.tier?.key==='silver').length,gold:list.filter(r=>r.tier?.key==='gold').length,platinum:list.filter(r=>r.tier?.key==='platinum').length},
      near_threshold:1,needs_review:0,objections:0}});}
   const settingsJson=()=>({captain_id:args.p_captain,current_month:CUR,current:settings.current,next:settings.next,can_edit:true,currency_default:'ل.س',history:changes});
   if(name==='admin_incentive_detail')return answer({...row(args.p_captain,m),month:m,statement:m===PREV?statementJson():null,settings:settingsJson(),objections:[],reviews:[],can_edit:true,can_pay:true});
   if(name==='admin_incentive_orders')return answer({group:args.p_group,total:2,offset:0,limit:50,month:m,items:[
    {order_id:'o1',order_no:501,class:'late',reason:'تجاوز مهلة 48 ساعة',section:'act',due_at:new Date(Date.now()-864e5).toISOString(),area:'المزة',status:'no_answer',reviewed:false,objection:null},
    {order_id:'o2',order_no:502,class:'late',reason:'متابعة فائتة',section:'act',due_at:new Date(Date.now()-36e5).toISOString(),area:'كفرسوسة',status:'assigned',reviewed:false,objection:null}]});
   if(name==='admin_incentive_set'){if(args.p_effective_month!=='2027-01-01')return fail('تعديل حافز الكابتن يسري من الشهر التالي');
    if(args.p_sla_hours!=null&&(args.p_sla_hours<1||args.p_sla_hours>720))return fail('مهلة التوصيل تكون بين ساعة واحدة و720 ساعة');
    changes.unshift({effective_month:args.p_effective_month,before:settings.current,after:{enabled:args.p_enabled,cap_amount:args.p_cap,currency:args.p_currency,sla_hours:args.p_sla_hours},actor:'qa@example.test',at:new Date().toISOString()});
    settings.next={effective_month:args.p_effective_month,enabled:args.p_enabled,cap_amount:args.p_cap,currency:args.p_currency,sla_hours:args.p_sla_hours??48};return answer(settingsJson());}
   if(name==='admin_incentive_prepare'){statement=statement||{id:'s1',statement_no:7,month:PREV,status:'review',tier:'gold',per_order:2000,amount:180000,currency:'ل.س',fingerprint:'fp-1',prepared_at:new Date().toISOString()};return answer(statementJson());}
   if(name==='admin_incentive_approve'){if(args.p_fingerprint!=='fp-1')return fail('تغيّرت بيانات الكشف بعد المعاينة؛ أعد المعاينة قبل الاعتماد');
    if(statement.status!=='approved'){statement.status='approved';statement.approved_at=new Date().toISOString();statement.approved_by='qa@example.test';entries.push({id:'e1',entry_no:1,kind:'accrual',amount:180000,currency:'ل.س',created_at:new Date().toISOString()});}
    return answer(statementJson());}
   if(name==='admin_incentive_settle'){const s=statementJson();if(entries.some(e=>e.id===args.p_id))return answer(s);if(s.remaining<=0)return fail('صُرف حافز هذا الكشف كاملاً');
    entries.push({id:args.p_id,entry_no:entries.length+1,kind:'payout',method:'custody',amount:s.remaining,currency:'ل.س',reference:'خصم من العهدة',paid_on:'2026-12-01',created_at:new Date().toISOString()});return answer(statementJson());}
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
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900},locale:'ar-SY'});
  await context.route('**/*',r=>{const url=r.request().url();
   if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   return url.startsWith(origin)?r.continue():r.abort();});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#incentives');
  await page.getByRole('heading',{level:1,name:'حوافز التوصيل'}).waitFor({timeout:15000});
  const main=page.locator('#main'),sheet=page.locator('#sheet');
  await main.locator('tr[data-inc-row]').first().waitFor();
  assert.deepEqual(await main.locator('tr[data-inc-row]').evaluateAll(r=>r.map(x=>x.dataset.incRow)),['c1','c2','c3']);
  await main.getByText('88%').first().waitFor();
  await main.getByText('لا توجد طلبات محتسبة').first().waitFor();

  // Settings: the four tiers follow the amount as it is typed; each captain has his own delivery time; a change starts next month.
  await main.locator('tr[data-inc-row="c1"]').click();
  await sheet.getByRole('heading',{name:'سامي الخطيب'}).waitFor();
  await sheet.getByText('الباقة الفضية').first().waitFor();
  await sheet.locator('.inc-order').first().waitFor();
  await sheet.getByRole('button',{name:'تعديل'}).click();
  await sheet.locator('#inc-settings-form [name=cap]').fill('3000');
  await sheet.locator('#inc-settings-form [name=sla]').fill('900');
  await sheet.getByRole('button',{name:'حفظ الضبط'}).click();
  await sheet.getByText('مهلة التوصيل تكون بين ساعة واحدة و720 ساعة').waitFor();
  await sheet.locator('#inc-settings-form [name=sla]').fill('36');
  await sheet.locator('[data-inc-preview]').getByText('2,400 ل.س').waitFor();
  await sheet.locator('[data-inc-preview]').getByText('3,000 ل.س').waitFor();
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-settings.png')});
  await sheet.getByRole('button',{name:'حفظ الضبط'}).click();
  await called(page,'admin_incentive_set',a=>a.p_cap===3000&&a.p_sla_hours===36&&a.p_effective_month==='2027-01-01');
  await sheet.getByText('التعديل القادم').waitFor();
  await sheet.getByText('36 ساعة').first().waitFor();

  // A closed month: prepare, approve with an explicit second tap naming the amount, then pay it by deducting it from custody.
  await page.locator('#sheet [data-action="close"]').first().click();
  await main.locator('select[data-inc-field="month"]').first().selectOption('2026-11-01');
  await called(page,'admin_incentive_board',a=>a.p_month==='2026-11-01');
  await main.locator('tr[data-inc-row="c1"]').waitFor();
  await main.locator('tr[data-inc-row="c1"]').click();
  await sheet.getByRole('button',{name:'إعداد الكشف للمراجعة'}).click();
  await sheet.getByRole('button',{name:'اعتماد الكشف'}).click();
  assert.ok(!(await page.evaluate(()=>window.calls.some(([n])=>n==='admin_incentive_approve'))),'the first tap only asks to confirm');
  await sheet.getByRole('button',{name:/تأكيد اعتماد 180,000/}).click();
  await called(page,'admin_incentive_approve',a=>a.p_fingerprint==='fp-1');
  await sheet.getByText('قيد استحقاق #1').waitFor();
  await sheet.getByText('يُصرف الحافز بخصمه من عهدة الكابتن').waitFor();
  await sheet.getByRole('button',{name:'صرف الحافز من العهدة'}).click();
  await sheet.locator('#inc-pay-form').getByText('180,000 ل.س').first().waitFor();
  assert.ok(!(await page.evaluate(()=>window.calls.some(([n])=>n==='admin_incentive_settle'))),'the first tap only asks to confirm');
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-settle.png')});
  await sheet.getByRole('button',{name:'تأكيد الخصم من العهدة'}).click();
  await called(page,'admin_incentive_settle',a=>a.p_statement==='s1'&&!!a.p_id);
  await sheet.locator('.inc-statement .badge',{hasText:'مدفوع'}).waitFor();
  await sheet.getByText('خصم من العهدة #2').waitFor();
  assert.equal(await sheet.getByRole('button',{name:'صرف الحافز من العهدة'}).count(),0,'nothing is left to pay');
  assert.equal(await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_incentive_approve').length),1);
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/incentives/desktop-paid.png')});

  // Phone: cards, the month in the filter sheet, the record full screen.
  const phone=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ar-SY'});
  await phone.route('**/*',r=>{const url=r.request().url();
   if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   return url.startsWith(origin)?r.continue():r.abort();});
  const mobile=await phone.newPage();
  mobile.on('pageerror',e=>errors.push(e.message));
  await mobile.goto(origin+'/console#incentives');
  await mobile.locator('#main .inc-card').first().waitFor({timeout:15000});
  assert.deepEqual(await mobile.locator('#main .inc-card').evaluateAll(c=>c.map(x=>x.dataset.incRow)),['c1','c2','c3']);
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-board.png')});
  await mobile.locator('#main .inc-card[data-inc-row="c2"]').click();
  const panel=mobile.locator('#sheet');
  await panel.getByText('الباقة البلاتينية').first().waitFor();
  const box=await panel.boundingBox();
  assert.ok(box&&box.width>=389,'the record fills the phone screen');
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/incentives/phone-record.png')});
  assert.deepEqual(errors,[]);
  console.log('incentives console: passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
