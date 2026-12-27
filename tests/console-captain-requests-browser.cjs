// «تأكيد الدفعات والمصاريف» in the console against local, synthetic server responses. Nothing here reaches a real
// service. Screenshots go to test-results/captain-requests/.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const fixture=`
 const session={user:{id:'u1',email:'qa@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 const past=h=>new Date(Date.now()-h*36e5).toISOString();
 const captains=[{id:'c1',name:'سامي الخطيب',active:true},{id:'c2',name:'نور الحلبي',active:true}];
 const requests=[
  {id:'r1',request_no:1,captain_id:'c1',captain:'سامي الخطيب',kind:'transfer',method:'shamcash',label:'تحويل شام كاش',amount:20000,scope:'delivery',note:'رقم العملية 7781',status:'pending',created_at:past(5)},
  {id:'r2',request_no:2,captain_id:'c2',captain:'نور الحلبي',kind:'transfer',method:'cash',label:'دفعة نقدية',amount:5000,scope:'delivery',note:'سلّمتها في المستودع',status:'pending',created_at:past(3)},
  {id:'r3',request_no:3,captain_id:'c1',captain:'سامي الخطيب',kind:'expense',method:null,label:'مصاريف عمل',amount:15000,scope:'delivery',note:'وقود للسيارة',status:'pending',created_at:past(1)},
  {id:'r4',request_no:4,captain_id:'c2',captain:'نور الحلبي',kind:'expense',method:null,label:'مصاريف عمل',amount:3000,scope:'delivery',note:'مياه للفريق',status:'rejected',reason:'المصروف غير معتمد',created_at:past(30),decided_at:past(20)}
 ];
 const balances=[{captain_id:'c1',name:'سامي الخطيب',balance:100000,shipping_balance:0,delivered_total:100000,paid_total:0},
  {captain_id:'c2',name:'نور الحلبي',balance:20000,shipping_balance:0,delivered_total:20000,paid_total:0}];
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
  // console-data.js reads the balances table directly (read('captain_balances')); serve the fixture's rows there.
  from:table=>{const q={then:(ok,err)=>answer(table==='captain_balances'?balances:[]).then(ok,err)};for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
  rpc:(name,args={})=>{
   if(name==='my_access')return answer({role:'full'});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[]});
   window.calls.push([name,args]);
   if(name==='admin_captain_payment_request'){const r=requests.find(x=>x.id===args.p_id);
    return answer({...r,captain_balance:r.captain_id==='c1'?100000:20000,captain_delivery:0,captain_shipping:0,can_decide:true,others:[],recent:[]});}
   if(name==='admin_decide_captain_payment_request'){const r=requests.find(x=>x.id===args.p_id);
    Object.assign(r,{status:args.p_approve?'approved':'rejected',reason:args.p_reason,decided_at:new Date().toISOString(),decided_by_name:'هدى'});return answer(r);}
   if(name==='admin_captain_payment_requests'&&window.withoutRequests)
    return Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function public.admin_captain_payment_requests in the schema cache'}});
   if(name==='admin_captain_payment_requests'){
    const f=args.p_filter||{},rows=requests.filter(r=>(!f.captain||r.captain_id===f.captain)&&(!f.kind||r.kind===f.kind)&&(f.status==='all'||r.status===(f.status||'pending')));
    const pending=requests.filter(r=>r.status==='pending'),by={};
    for(const r of pending){by[r.captain_id]=by[r.captain_id]||{count:0,total:0};by[r.captain_id].count++;by[r.captain_id].total+=r.amount;}
    return answer({rows,counts:{pending:pending.length,approved:0,rejected:0,cancelled:0,all:requests.length},
     pending_total:pending.reduce((a,r)=>a+r.amount,0),pending_by_captain:by,captains,can_decide:true});
   }
   return answer([]);
  },
  channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
 })};
`;

(async()=>{
 const root=path.resolve('dist');
 await fs.mkdir(path.resolve('test-results/captain-requests'),{recursive:true});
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
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900},locale:'ar-SY'});
  await context.route('**/*',r=>{const url=r.request().url();
   if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   return url.startsWith(origin)?r.continue():r.abort();});
  const page=await context.newPage();
  await page.goto(origin+'/console#captain-requests');
  await page.getByRole('heading',{level:1,name:'تأكيد الدفعات والمصاريف'}).waitFor({timeout:15000});
  const main=page.locator('#main');
  await main.locator('tr[data-creq-row]').first().waitFor();
  assert.deepEqual(await main.locator('tr[data-creq-row]').evaluateAll(rows=>rows.map(r=>r.dataset.creqRow)),['r1','r2','r3']);
  // The record docks beside the list; approving takes a second, explicit tap that names the amount.
  const sheet=page.locator('#sheet');
  const shown=selector=>main.locator('tr[data-creq-row="r1"] '+selector).isVisible();
  assert.deepEqual([await shown('.creq-kind-line'),await shown('.creq-type')],[false,true],'the type is said once');
  await main.locator('tr[data-creq-row="r1"]').click();
  await sheet.getByRole('heading',{name:/طلب #1/}).waitFor();
  assert.deepEqual([await shown('.creq-kind-line'),await shown('.creq-type'),await shown('strong.amount'),await shown('.badge')],[true,false,true,true],'beside a record the row keeps its amount and its state');
  await sheet.getByRole('button',{name:'اعتماد'}).click();
  assert.ok(!(await page.evaluate(()=>window.calls.some(([n])=>n==='admin_decide_captain_payment_request'))),'the first tap only asks to confirm');
  await sheet.getByRole('button',{name:'تأكيد خصم 20,000 ل.س'}).click();
  await sheet.getByText('اعتُمد الطلب وخُصم من الرصيد').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.calls.find(([n])=>n==='admin_decide_captain_payment_request')[1]),{p_id:'r1',p_approve:true,p_reason:null});
  // Characterizes the reject form already in console-captain-requests.js (creq-reject, creq-reason, the 3-character
  // check before the server call): the next pending request, an empty reason refused, a common-reason chip fills it.
  await sheet.getByRole('button',{name:'الطلب التالي'}).click();
  await sheet.getByRole('heading',{name:/طلب #2/}).waitFor();
  await sheet.getByRole('button',{name:'رفض'}).click();
  await sheet.getByRole('button',{name:'إرسال الرفض'}).click();
  await sheet.getByText('يلزم كتابة سبب الرفض ليصل للكابتن.').waitFor();
  await sheet.getByRole('button',{name:'لم يصل المبلغ'}).click();
  await sheet.getByRole('button',{name:'إرسال الرفض'}).click();
  await sheet.getByText('رُفض الطلب',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_decide_captain_payment_request').map(c=>c[1])),
   [{p_id:'r1',p_approve:true,p_reason:null},{p_id:'r2',p_approve:false,p_reason:'لم يصل المبلغ'}]);
  assert.equal(await sheet.locator('dl > div',{hasText:'هدى'}).locator('dt').textContent(),'صاحب القرار');
  const settled=p=>p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
  await settled(page);
  await page.screenshot({path:path.resolve('test-results/captain-requests/desktop-decided.png')});
  // «التحصيل»: the captain's row says what waits; «استلام دفعة» first shows his pending requests, and the receipt form
  // opens only once they are decided.
  await page.evaluate(()=>{location.hash='finance';});
  const row=main.locator('tr',{hasText:'سامي الخطيب'});
  await row.getByText('طلب واحد قيد التأكيد · 15,000 ل.س').waitFor();
  await row.getByRole('button',{name:'استلام دفعة'}).click();
  await sheet.getByRole('heading',{name:'قبل استلام دفعة من سامي الخطيب'}).waitFor();
  await sheet.getByRole('button',{name:'مراجعة الأول'}).click();
  await sheet.getByRole('heading',{name:/طلب #3/}).waitFor();
  await sheet.getByRole('button',{name:'اعتماد'}).click();
  await sheet.getByRole('button',{name:'تأكيد خصم 15,000 ل.س'}).click();
  await sheet.getByRole('button',{name:'متابعة استلام الدفعة'}).click();
  await sheet.getByRole('heading',{name:/استلام دفعة من سامي الخطيب/}).waitFor();
  // A server without the requests yet has none to decide first: the payment opens as before.
  await sheet.getByRole('button',{name:'إغلاق'}).first().click();await sheet.waitFor({state:'hidden'});
  await page.evaluate(()=>{window.withoutRequests=true;});
  await row.getByRole('button',{name:'استلام دفعة'}).click();
  await sheet.getByRole('heading',{name:/استلام دفعة من سامي الخطيب/}).waitFor({timeout:5000});
  await context.close();

  // Phone: cards, and every state under «الكل».
  const phone=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},locale:'ar-SY',hasTouch:true,isMobile:true});
  await phone.route('**/*',r=>{const url=r.request().url();
   if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   return url.startsWith(origin)?r.continue():r.abort();});
  const mobile=await phone.newPage(),errors=[];
  mobile.on('pageerror',e=>errors.push(e.message));
  await mobile.goto(origin+'/console#captain-requests');
  const cardsOf=()=>mobile.locator('#main .creq-card').evaluateAll(cards=>cards.map(c=>c.dataset.creqRow));
  await mobile.locator('#main .creq-card').first().waitFor({timeout:15000});
  assert.deepEqual(await cardsOf(),['r1','r2','r3']);
  await mobile.getByRole('tab',{name:/^الكل/}).click();
  await mobile.locator('#main [role="tab"][aria-selected="true"]',{hasText:'الكل'}).waitFor();
  await mobile.waitForFunction(()=>window.calls.some(([n,a])=>n==='admin_captain_payment_requests'&&a.p_filter?.status==='all'));
  await mobile.locator('#main .creq-card').first().waitFor();
  assert.deepEqual(await cardsOf(),['r1','r2','r3','r4']);
  // The filters open in a bottom sheet; a rejected request opens full screen with its reason.
  await mobile.locator('[data-popover="creq-filters"] summary').click();
  await mobile.locator('[data-popover="creq-filters"] select[data-creq-field="kind"]').selectOption('expense');
  await mobile.waitForFunction(()=>window.calls.some(([n,a])=>n==='admin_captain_payment_requests'&&a.p_filter?.kind==='expense'));
  await mobile.locator('#main .creq-card').first().waitFor();
  assert.deepEqual(await cardsOf(),['r3','r4']);
  await mobile.locator('[data-popover="creq-filters"]').evaluate(d=>{d.open=false;});
  await mobile.locator('#main .creq-card[data-creq-row="r4"]').click();
  const panel=mobile.locator('#sheet');
  await panel.getByRole('heading',{name:/طلب #4/}).waitFor();
  await panel.getByText('سبب الرفض:').waitFor();
  const box=await panel.boundingBox();
  assert.ok(box&&box.width>=389,'the record fills the phone screen');
  await settled(mobile);
  await mobile.screenshot({path:path.resolve('test-results/captain-requests/phone-record.png')});
  assert.deepEqual(errors,[]);
  console.log('captain requests console: passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
