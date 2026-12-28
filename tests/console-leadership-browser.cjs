// Drives the console's «طلبات المشرفات والتعيينات» section, «فرق قيد المراجعة» and the teams' capacity against a
// synthetic server (supabase/migrations/20261214022000_console_leadership.sql):
//  - home: the supervisor app's rows in «يحتاج تدخلك» open the right list with the right filter;
//  - escalations: the supervisor's note, the reply, and nobody's decision taken over;
//  - applications: pinned against current, no silent approval when the leadership changed, explicit relink with a
//    confirmation on the replacement's parties as shown (a change since clears it, a line stopped since is no longer
//    selected, on a refresh or on the server's refusal), the dual role taken from the replacement, the team code
//    checked as typed with a free code offered, a decision sent again after a lost reply reported as the server saved
//    it, rejection with a reason;
//  - assignments: create, edit, copy, stop with a confirmation; any eligible account for either position, never the
//    same one twice, and the selection shown is the one saved;
//  - teams: active marketers against the capacity, the «مكتملة» filter, additional teams decided with a note;
//  - users: «N فرق» beside each supervisor;
//  - phone: details full screen, the system back closes them and returns to the same item; 320 px without sideways
//    scrolling; reduced motion without the slide.
// LEADERSHIP_SHOTS=<dir> saves screenshots of each screen for the review.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
// The fixture's leader accounts, as the page sends them back (the fixture below builds the same ids in the page).
const [M1,M2,D1,A4]=[1,2,3,13].map(n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'));
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const failure=message=>Promise.resolve({data:null,error:{message}});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.now(),hours=h=>new Date(now-h*36e5).toISOString();
const M1=uuid(1),M2=uuid(2),D1=uuid(3);
const party=(id,code,manager,managerName,deputy,deputyName,holder,active=true)=>({assignment_id:id,code,manager_auth_id:manager,deputy_auth_id:deputy,holder,
 holder_auth_id:holder==='manager'?manager:deputy,manager_name:managerName,deputy_name:deputyName,holder_name:holder==='manager'?managerName:deputyName,
 holder_label:holder==='manager'?'مديرة المبيعات':'نائبة مديرة المبيعات',active});
const A1=uuid(10),A2=uuid(11),A3=uuid(12),A4=uuid(13);
const assignments=[{...party(A1,'NCMGR001',M1,'هدى الشامية',null,null,'manager'),label:'خط دمشق',created_at:hours(400),stopped_at:null,teams:3,pending:1},
 {...party(A2,'NCDEP002',M2,'رنا',D1,'لينا','deputy'),label:'',created_at:hours(300),stopped_at:null,teams:1,pending:0},
 {...party(A3,'NCDEP003',M1,'هدى الشامية',uuid(41),'سارة','manager'),label:'خط سارة نائبةً',created_at:hours(200),stopped_at:null,teams:0,pending:0},
 {...party(A4,'NCMIX004',D1,'لينا',M1,'هدى الشامية','manager'),label:'أدوار معكوسة',created_at:hours(100),stopped_at:null,teams:0,pending:0}];
window.fixture={assignments};
const pinnedOld=party(A1,'NCMGR000',M2,'رنا',null,null,'manager');
const apps=[
 {id:uuid(20),user_id:uuid(40),name:'نور الهدى عبد الرحمن الخطيب من ريف دمشق الغربي',phone:'0933000001',province:'دمشق',status:'pending',reason:null,created_at:hours(5),decided_at:null,team_name:'فريق الياسمين',team_code:'246810',team_id:null,
  pinned:party(A1,'NCMGR001',M1,'هدى الشامية',null,null,'manager'),current:party(A1,'NCMGR001',M1,'هدى الشامية',null,null,'manager'),assignment_changed:false,dual_role:false,history:[{at:hours(5),event:'submitted'}]},
 {id:uuid(21),user_id:uuid(41),name:'سارة',phone:'0933000002',province:'حلب',status:'pending',reason:null,created_at:hours(30),decided_at:null,team_name:'فريق الشهباء',team_code:'12345',team_id:null,
  pinned:pinnedOld,current:party(A1,'NCMGR001',M1,'هدى الشامية',null,null,'manager'),assignment_changed:true,dual_role:false,history:[{at:hours(30),event:'submitted'}]}];
const escalations=[{id:uuid(30),kind:'late_order',ref_id:uuid(60),order_id:uuid(60),order_no:1042,order_status:'مسندة',note:'الزبونة تنتظر منذ ثلاثة أيام ولم يتصل الكابتن بعد.',
 supervisor:'هدى المشرفة',supervisor_phone:'0944000001',team:'فريق النخبة',team_code:'135790',marketer:'ريم',request_status:null,still_waiting:true,age_hours:26,created_at:hours(26),closed_at:null,close_note:null}];
const requests=[{id:uuid(50),supervisor:'هدى المشرفة',supervisor_auth_id:uuid(42),base_team:'فريق النخبة',name:'فريق النخبة ٢',join_code:'864209',margin:10,status:'pending',note:null,created_at:hours(8),decided_at:null,
 pinned:{manager_name:'هدى الشامية',swapped:false},team_id:null,teams:1}];
const summary=()=>({applications:apps.filter(a=>a.status==='pending').length,applications_changed:apps.filter(a=>a.status==='pending'&&a.assignment_changed).length,
 team_requests:requests.filter(r=>r.status==='pending').length,escalations:escalations.filter(e=>!e.closed_at).length,oldest_escalation:hours(26),
 assignments:assignments.filter(a=>a.active).length,capacity:100,warn:95,full_teams:1,near_teams:1,margin_min:5,margin_max:15});
const team=(i,marketers)=>({id:uuid(100+i),team_no:i,name:'فريق '+i,code:String(100000+i),active:true,margin:10,supervisor_id:uuid(42),manager_id:M1,deputy_id:null,
 supervisor:'هدى المشرفة',manager:'هدى الشامية',deputy:null,marketers,pending:0,capacity:100,warn:95,full:marketers>=100,near:marketers>=95&&marketers<100});
const teams=[team(1,100),team(2,96),team(3,40)];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:uuid(9),name:'دمشق',active:true}],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_leadership_summary')return answer(summary());
  if(name==='admin_supervisor_applications')return answer(structuredClone(apps.filter(a=>!args.p_status||a.status===args.p_status)));
  if(name==='admin_supervisor_application_decide'){
   const a=apps.find(x=>x.id===args.p_id);
   // The same key answers with what was saved, whatever the draft holds now (20261214022400).
   if(a.status!=='pending')return a.decision_key===args.p_key?answer(structuredClone(a.saved)):failure('سبق اتخاذ قرار في هذا الطلب');
   if(args.p_approve&&a.assignment_changed&&!args.p_data.relink_assignment_id)return failure('تغيّر التعيين منذ التسجيل؛ اربطي صراحة أو ارفضي بسبب');
   if(args.p_approve&&args.p_data.relink_assignment_id){
    const t=assignments.find(x=>x.assignment_id===args.p_data.relink_assignment_id),p=args.p_data.relink_parties||{};
    if(!t||!t.active)return failure('التعيين البديل غير فعّال');
    if(!t||['manager_auth_id','deputy_auth_id','holder'].some(k=>(p[k]||null)!==(t[k]||null)))return failure('تغيّرت أطراف التعيين البديل منذ عرضها؛ راجعيها من جديد ثم أكّدي الربط');
    if([t.manager_auth_id,t.deputy_auth_id].includes(a.user_id)&&!args.p_data.allow_dual_role)return failure('صاحبة الطلب نفسها في قيادة هذا الخط؛ يلزم تعيين إداري صريح بالحصتين');
   }
   a.status=args.p_approve?'approved':'rejected';a.reason=args.p_data.reason||null;a.decided_at=new Date().toISOString();a.decision_key=args.p_key;
   const line=args.p_data.relink_assignment_id?assignments.find(x=>x.assignment_id===args.p_data.relink_assignment_id):a.current;
   a.saved=args.p_approve?{status:'approved',team_id:uuid(99),team_name:args.p_data.team_name,team_code:args.p_data.team_code,margin:args.p_data.margin??5,
    assignment_id:line.assignment_id,line:structuredClone(line)}:{status:'rejected',reason:a.reason};
   // The decision is saved and its reply lost on the way back.
   if(window.fixture.loseNextReply){window.fixture.loseNextReply=false;return failure('Failed to fetch');}
   return answer(structuredClone(a.saved));
  }
  if(name==='admin_leadership_code_check'){
   if(args.p_kind==='team')return answer(/^\\d{6}$/.test(args.p_code)?{code:args.p_code,ok:true,problem:null,suggestion:null}:{code:args.p_code,ok:false,problem:'كود الفريق 6 أرقام بالضبط',suggestion:'654321'});
   return answer(/^[A-Z][A-Z0-9]{7}$/.test(args.p_code)&&args.p_code!=='NCMGR001'?{code:args.p_code,ok:true,problem:null,suggestion:null}:{code:args.p_code,ok:false,problem:'كود التعيين مستخدم؛ اختاري كوداً آخر',suggestion:'NCFREE07'});
  }
  if(name==='admin_supervisor_escalations')return answer(escalations.filter(e=>args.p_status==='all'||(args.p_status==='closed')===Boolean(e.closed_at)));
  if(name==='admin_supervisor_escalation_close'){const e=escalations.find(x=>x.id===args.p_id);e.closed_at=new Date().toISOString();e.close_note=args.p_note;return answer({id:e.id,closed_at:e.closed_at,close_note:e.close_note});}
  // A copy, as from a real server: a change made on the server later never reaches what the page already read.
  if(name==='admin_leader_assignments')return answer(structuredClone({assignments,leaders:[{id:M1,name:'هدى الشامية',role:'manager'},{id:M2,name:'رنا',role:'manager'},{id:D1,name:'لينا',role:'deputy'}]}));
  if(name==='admin_leader_assignment_save'){
   if(args.p_data.code&&!/^[A-Z][A-Z0-9]{7}$/.test(args.p_data.code))return failure('كود التعيين 8 خانات تبدأ بحرف لاتيني');
   const d=args.p_data,code=d.code||'NCNEW003',p=party(args.p_id,code,d.manager_auth_id,d.manager_auth_id===M1?'هدى الشامية':'رنا',d.deputy_auth_id,d.deputy_auth_id?'لينا':null,d.holder);
   const old=assignments.find(a=>a.assignment_id===args.p_id);
   if(old)Object.assign(old,p,{label:d.label});else assignments.unshift({...p,label:d.label,created_at:new Date().toISOString(),stopped_at:null,teams:0,pending:0});
   return answer(p);
  }
  if(name==='admin_leader_assignment_stop'){const a=assignments.find(x=>x.assignment_id===args.p_id);a.active=false;a.stopped_at=new Date().toISOString();return answer(a);}
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_team_directory'){const f=args.p_filters,rows=teams.filter(t=>f.status==='full'?t.full:f.status==='near'?t.near:true);
   return answer({total:rows.length,offset:0,limit:args.p_limit,rows,summary:{teams:3,active:3,approved:236,pending:0,capacity:100,warn:95,full:1,near:1,team_requests:requests.filter(r=>r.status==='pending').length}});}
  if(name==='admin_team_requests')return answer(requests.filter(r=>!args.p_status||r.status===args.p_status));
  if(name==='admin_team_request_decide'){const r=requests.find(x=>x.id===args.p_id);r.status=args.p_approve?'approved':'rejected';r.note=args.p_note;return answer({status:r.status,team_id:args.p_approve?uuid(98):null});}
  if(name==='team_directory')return answer({accounts:[],teams:[]});
  if(name==='admin_user_directory'){
   if(args.p_role==='supervisor')return answer({role:'supervisor',total:2,offset:0,limit:50,counts:{captain:0,marketer:0,supervisor:2,manager:0,deputy:0},
    rows:[{id:uuid(42),user_id:uuid(42),name:'هدى المشرفة',phone:'0944000001',province:'دمشق',teams:'فريق النخبة · 135790، فريق النخبة ٢ · 864209',marketers:140,balance:0,held:0,suspended:false,team_count:2},
     {id:uuid(43),user_id:uuid(43),name:'سلمى',phone:'0944000002',province:'حلب',teams:'فريق حلب · 112233',marketers:12,balance:0,held:0,suspended:false,team_count:1}]});
   return answer({role:args.p_role,total:0,offset:0,limit:50,rows:[],counts:{captain:0,marketer:0,supervisor:2,manager:0,deputy:0}});
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),shots=process.env.LEADERSHIP_SHOTS;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port,errors=[];
  async function open(options){
   const context=await browser.newContext({serviceWorkers:'block',...options});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   await context.route('**/api/training',r=>r.fulfill({json:{accounts:[],teams:[],users:[]}}));
   await context.grantPermissions(['clipboard-read','clipboard-write'],{origin});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   return {context,page};
  }
  const shot=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png'),fullPage:false});};
  const lastCall=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]).pop(),name);

  // ---------- Desktop ----------
  let {context,page}=await open({viewport:{width:1366,height:900}});
  // What a decision says goes to the console's one message place.
  const said=page.locator('#toast .nc-message:not([data-state=leaving])');
  const slot=page.locator('[data-leadership-slot]'),detail=slot.locator('.ld-detail'),items=slot.locator('[data-ld="open"]');

  // 1) Home: the four rows; the escalation row opens the escalations tab.
  await page.goto(origin+'/console#home');
  for(const text of ['تصعيد واحد من المشرفات بانتظار ردّك','طلبا تسجيل مشرفة بانتظار القرار','فريق إضافي واحد قيد المراجعة','فريق مكتمل'])await page.getByText(text).first().waitFor();
  await shot(page,'01-home-desktop');
  await page.locator('[data-action="attention"][data-value="supervisor-escalations"]').click();
  await page.locator('#ld-tab-escalations[aria-selected="true"]').waitFor();
  assert.match(page.url(),/#leadership$/);
  await items.first().waitFor();
  assert.equal(await items.count(),1);
  assert.match(await items.first().textContent(),/طلب متأخر.*1042/s);

  // 2) An escalation side by side with the list; the reply reaches the supervisor and closes it.
  await items.first().click();
  await detail.getByText('الزبونة تنتظر منذ ثلاثة أيام').waitFor();
  const [listBox,detailBox]=await Promise.all([slot.locator('.ld-list-pane').boundingBox(),detail.boundingBox()]);
  assert.ok(detailBox.x+detailBox.width<=listBox.x+2,'RTL: the details sit to the left of the list, side by side');
  assert.match(await detail.textContent(),/صاحبة القرار: الكابتن والإدارة/);
  assert.equal(await detail.locator('[data-action="order"]').count(),1,'the order itself opens from here');
  await shot(page,'02-escalation-desktop');
  await detail.locator('button[type=submit]').click();
  await detail.getByText('يلزم كتابة ردّ الإدارة').waitFor();
  await detail.locator('[name=note]').fill('تواصلنا مع الكابتن، والتسليم اليوم قبل السادسة.');
  assert.match(await detail.locator('[data-ld-counter="note"]').textContent(),/\d+ \/ 300/);
  await detail.locator('button[type=submit]').click();
  await said.getByText('وصل ردّك').waitFor();
  assert.equal((await lastCall(page,'admin_supervisor_escalation_close')).p_note,'تواصلنا مع الكابتن، والتسليم اليوم قبل السادسة.');
  await slot.getByText('لا تصعيدات بانتظار الرد').waitFor();
  await slot.locator('[data-ld="esc-filter"][data-id="closed"]').click();
  await items.first().click();
  await detail.locator('.ld-reply').getByText('التسليم اليوم').waitFor();

  // 3) Tabs move with the keyboard (RTL: the left arrow goes to the next tab).
  await page.locator('#ld-tab-escalations').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('#ld-tab-applications[aria-selected="true"]').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'ld-tab-applications');
  await items.nth(1).waitFor();
  assert.equal(await items.count(),2);

  // 4) A changed leadership: pinned against current, no silent approval, explicit relink with a confirmation.
  await items.filter({hasText:'سارة'}).click();
  await detail.locator('.ld-compare-table').waitFor();
  assert.deepEqual(await detail.locator('tr.is-changed th').allTextContents(),['مديرة المبيعات','صاحبة الكود'],'the manager and the code holder changed; the code alone is never a change');
  assert.match(await detail.locator('tr.is-changed').first().textContent(),/رنا.*هدى الشامية/s);
  assert.equal(await detail.locator('[name=decision][value=reject]').isChecked(),true,'a changed leadership opens on rejection');
  await shot(page,'03-application-changed-desktop');
  await detail.locator('[name=decision][value=approve]').check();
  await detail.locator('button[type=submit]').click();
  await detail.getByText('يلزم اختيار تعيين فعّال للربط الصريح').waitFor();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_supervisor_application_decide').length),0,'nothing reaches the server');
  // The replacement's parties are shown before the confirmation; she is its deputy, so the dual role is asked for.
  assert.equal(await detail.locator('[name=allow_dual_role]').count(),0,'no dual role on the line she registered with');
  await detail.locator('[name=relink]').selectOption({label:'مديرة المبيعات هدى الشامية · خط هدى الشامية · NCDEP003'});
  const replacement=detail.locator('.ld-relink-parties');
  await replacement.waitFor();
  assert.match(await replacement.textContent(),/هدى الشامية.*سارة.*NCDEP003/s);
  await detail.locator('[name=allow_dual_role]').waitFor();
  await detail.locator('[name=confirm_relink]').check();
  await detail.locator('[name=allow_dual_role]').check();
  await shot(page,'03b-relink-dual-desktop');
  // Another line: both confirmations are cleared, and the dual role goes with the line where she has no role.
  await detail.locator('[name=relink]').selectOption({label:'نائبة مديرة المبيعات لينا · خط رنا · NCDEP002'});
  assert.equal(await detail.locator('[name=confirm_relink]').isChecked(),false,'a new line needs a new confirmation');
  assert.equal(await detail.locator('[name=allow_dual_role]').count(),0,'no dual role on a line where she has no role');
  assert.match(await replacement.textContent(),/رنا.*لينا.*NCDEP002/s);
  await detail.locator('button[type=submit]').click();
  await detail.getByText('يلزم تأكيد الربط الصريح').waitFor();
  await detail.locator('[name=confirm_relink]').check();
  await detail.locator('[name=team_code]').fill('12345');
  await detail.locator('[data-ld-code-msg="team_code"].is-bad').getByText('كود الفريق 6 أرقام بالضبط').waitFor();
  await detail.getByRole('button',{name:'استخدام 654321'}).click();
  assert.equal(await detail.locator('[name=team_code]').inputValue(),'654321');
  await detail.locator('[data-ld-code-msg="team_code"].is-ok').waitFor();
  await detail.locator('[name=margin]').fill('12');
  assert.equal(await detail.locator('[name=margin]').getAttribute('min'),'5');
  // The line changes on the server after the review: the decision is refused, the line is read again and shown, and
  // the confirmation is asked for again.
  await page.evaluate(()=>{const a=window.fixture.assignments.find(x=>x.code==='NCDEP002');a.holder='manager';a.holder_auth_id=a.manager_auth_id;a.holder_name=a.manager_name;a.holder_label='مديرة المبيعات';});
  await detail.locator('button[type=submit]').click();
  await detail.getByText('تغيّرت أطراف التعيين البديل').waitFor();
  assert.equal(await detail.locator('[name=confirm_relink]').isChecked(),false,'the confirmation is cleared');
  assert.match(await detail.locator('[name=relink] option:checked').textContent(),/مديرة المبيعات رنا · خط رنا · NCDEP002/,'the line is read again');
  await detail.locator('[name=confirm_relink]').check();
  // The line is stopped on the server after the confirmation: a refresh reads the lines again, and the stopped line is
  // neither selected nor confirmed any more (review NC355-73).
  const decideCalls=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_supervisor_application_decide').map(c=>c[1]));
  const stopLine=active=>page.evaluate(a=>{window.fixture.assignments.find(x=>x.code==='NCDEP002').active=a;},active);
  // The console's refresh, waited for to the end: the lines read again and the refresh button no longer busy.
  const refresh=async()=>{
   const read=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_leader_assignments').length),n=await read();
   await page.locator('[data-action="refresh"]').first().click();
   await page.waitForFunction(k=>window.calls.filter(c=>c[0]==='admin_leader_assignments').length>k&&!document.querySelector('[data-action="refresh"][aria-busy]'),n);
  };
  await stopLine(false);
  await refresh();
  await detail.getByText('أُوقف التعيين المختار').waitFor();
  assert.equal(await detail.locator('[name=relink]').inputValue(),'','the stopped line is no longer selected');
  assert.equal(await detail.locator('[name=confirm_relink]').isChecked(),false,'nor confirmed');
  const sentBefore=(await decideCalls()).length;
  await detail.locator('button[type=submit]').click();
  await detail.getByText('يلزم اختيار تعيين فعّال للربط الصريح').waitFor();
  assert.equal((await decideCalls()).length,sentBefore,'the stopped line is never sent');
  // Stopped with no refresh: the server's refusal reads the lines again and clears the stopped choice.
  await stopLine(true);
  await refresh();
  await detail.locator('[name=relink] option',{hasText:'NCDEP002'}).waitFor({state:'attached'});
  await detail.locator('[name=relink]').selectOption({label:'مديرة المبيعات رنا · خط رنا · NCDEP002'});
  await detail.locator('[name=confirm_relink]').check();
  await stopLine(false);
  await detail.locator('button[type=submit]').click();
  await detail.getByText('التعيين البديل غير فعّال').waitFor();
  await detail.getByText('أُوقف التعيين المختار').waitFor();
  assert.equal(await detail.locator('[name=relink]').inputValue(),'','the refusal clears the stopped line');
  assert.equal(await detail.locator('[name=confirm_relink]').isChecked(),false);
  await stopLine(true);
  await refresh();
  await detail.locator('[name=relink] option',{hasText:'NCDEP002'}).waitFor({state:'attached'});
  await detail.locator('[name=relink]').selectOption({label:'مديرة المبيعات رنا · خط رنا · NCDEP002'});
  await detail.locator('[name=confirm_relink]').check();
  // The approval is saved and its reply lost; the draft is then edited (another line, another name) and sent again
  // under the same key. The console reports the decision saved, never the edit (review NC355-80).
  await page.evaluate(()=>{window.fixture.loseNextReply=true;});
  await detail.locator('button[type=submit]').click();
  await detail.getByText('لم يصل جواب الخادم').waitFor();
  await detail.locator('[name=team_name]').fill('فريق الأمل');
  await detail.locator('[name=relink]').selectOption({label:'مديرة المبيعات لينا · خط لينا · NCMIX004'});
  await detail.locator('[name=confirm_relink]').check();
  await detail.locator('button[type=submit]').click();
  const keptToast=page.locator('#toast .nc-message[data-kind=info]');
  await keptToast.getByText('سبق حفظ قرار هذا الطلب').waitFor();
  assert.match(await keptToast.textContent(),/فريق الشهباء.*654321.*رنا.*NCDEP002/s,'the name, code and line saved');
  assert.doesNotMatch(await keptToast.textContent(),/فريق الأمل|NCMIX004/,'never the edited draft');
  const [lost,again]=(await decideCalls()).slice(-2);
  assert.equal(again.p_key,lost.p_key,'the same key: the server answers with the decision it saved');
  assert.deepEqual([again.p_data.team_name,again.p_data.relink_assignment_id],['فريق الأمل',A4]);
  const decided=lost;
  assert.deepEqual([decided.p_approve,decided.p_data.relink_assignment_id,decided.p_data.confirm_relink,decided.p_data.team_code,decided.p_data.margin,decided.p_data.team_name],
   [true,'00000000-0000-4000-8000-000000000011',true,'654321',12,'فريق الشهباء']);
  assert.deepEqual(decided.p_data.relink_parties,{manager_auth_id:M2,deputy_auth_id:D1,holder:'manager'},'the parties confirmed travel with the decision');
  assert.equal(decided.p_data.allow_dual_role,undefined);

  // 5) A rejection needs its reason.
  await items.first().click();
  await detail.locator('[name=decision][value=reject]').check();
  await detail.locator('button[type=submit]').click();
  await detail.getByText('يلزم كتابة سبب الرفض').waitFor();
  await detail.locator('[name=reason]').fill('الحساب لا يطابق بيانات صاحبة الكود.');
  await detail.locator('button[type=submit]').click();
  await said.getByText('رُفض طلب').waitFor();
  const rejected=await lastCall(page,'admin_supervisor_application_decide');
  assert.deepEqual([rejected.p_approve,rejected.p_data],[false,{reason:'الحساب لا يطابق بيانات صاحبة الكود.'}]);
  await slot.getByText('لا طلبات بانتظار القرار').waitFor();

  // 6) Assignments: a new one with a code checked as typed, copied, then stopped after a confirmation.
  await page.locator('#ld-tab-assignments').click();
  await items.nth(1).waitFor();
  await slot.getByRole('button',{name:'تعيين جديد'}).click();
  const form=detail.locator('[data-ld-form="assignment"]');
  await form.locator('[name=manager_auth_id]').selectOption({label:'رنا'});
  assert.equal(await form.locator('[name=holder][value=deputy]').isDisabled(),true,'no deputy, no deputy code');
  const values=name=>form.locator(`[name=${name}] option`).evaluateAll(o=>o.map(x=>x.value).filter(Boolean));
  assert.deepEqual((await values('deputy_auth_id')).sort(),[M1,D1].sort(),'a manager account may be the deputy; never the manager again');
  await form.locator('[name=deputy_auth_id]').selectOption({label:'هدى الشامية'});
  assert.deepEqual((await values('manager_auth_id')).sort(),[M2,D1].sort(),'the deputy is not offered as the manager');
  await form.locator('[name=deputy_auth_id]').selectOption({label:'لينا'});
  await form.locator('[name=holder][value=deputy]').check();
  await form.getByText('تتبادل المديرة والنائبة حصتيهما').waitFor();
  await form.locator('[name=code]').pressSequentially('ncmgr001');
  assert.equal(await form.locator('[name=code]').inputValue(),'NCMGR001','typed in capitals');
  await form.locator('[data-ld-code-msg="code"].is-bad').getByText('كود التعيين مستخدم').waitFor();
  await form.getByRole('button',{name:'استخدام NCFREE07'}).click();
  await form.locator('[name=label]').fill('خط حلب');
  await shot(page,'04-assignment-new-desktop');
  await form.locator('button[type=submit]').click();
  await said.getByText('أُنشئ التعيين بكود NCFREE07').waitFor();
  const saved=await lastCall(page,'admin_leader_assignment_save');
  assert.deepEqual([saved.p_data.manager_auth_id,saved.p_data.deputy_auth_id,saved.p_data.holder,saved.p_data.code,saved.p_data.label],
   ['00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','deputy','NCFREE07','خط حلب']);
  await detail.locator('#ld-detail-title').getByText('NCFREE07').waitFor();
  await detail.locator('[data-ld="copy"]').click();
  await said.getByText('نُسخ الكود NCFREE07').waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'NCFREE07');
  await detail.locator('[data-ld="stop"]').click();
  await detail.locator('[data-ld="stop-yes"]').click();
  await said.getByText('أُوقف التعيين').waitFor();
  await detail.getByText('التعيين موقوف منذ').waitFor();
  assert.equal((await lastCall(page,'admin_leader_assignment_stop')).p_id,saved.p_id);
  // A line whose manager is a deputy account and whose deputy is a manager account opens with exactly those accounts.
  await items.filter({hasText:'NCMIX004'}).click();
  const mixed=detail.locator('[data-ld-form="assignment"]');
  assert.equal(await mixed.locator('[name=manager_auth_id] option:checked').textContent(),'لينا');
  assert.equal(await mixed.locator('[name=deputy_auth_id] option:checked').textContent(),'هدى الشامية');
  await mixed.locator('[name=label]').fill('أدوار معكوسة عمداً');
  await mixed.locator('button[type=submit]').click();
  await said.getByText('حُفظ التعيين').waitFor();
  const kept=await lastCall(page,'admin_leader_assignment_save');
  assert.deepEqual([kept.p_data.manager_auth_id,kept.p_data.deputy_auth_id,kept.p_data.holder],[D1,M1,'manager'],'what is shown is what is saved');

  // 7) Teams: «مكتملة» from home, the capacity column, and an additional team approved with a note.
  await page.goto(origin+'/console#home');
  await page.locator('[data-action="attention"][data-value="full-teams"]').click();
  await page.locator('#page .teams-table tbody tr').first().waitFor();
  assert.equal((await lastCall(page,'admin_team_directory')).p_filters.status,'full');
  assert.equal(await page.locator('[data-teams-filter="status"]').inputValue(),'full');
  assert.equal(await page.locator('#page .teams-table tbody tr').count(),1);
  assert.match(await page.locator('#page .teams-table thead').textContent(),/المفعّلات \/ 100/);
  const capacity=page.locator('#page .teams-table tbody tr .team-capacity');
  assert.match(await capacity.textContent(),/100 \/ 100.*مكتمل/s);
  assert.equal(await capacity.evaluate(el=>el.classList.contains('is-full')),true);
  await page.locator('[data-teams-filter="status"]').selectOption('near');
  await page.locator('#page .teams-table tbody tr .team-capacity.is-near').getByText('قارب الاكتمال').waitFor();
  await page.locator('[data-action="team-tab"][data-value="requests"]').click();
  const panel=page.locator('#team-requests');
  await panel.getByText('فريق النخبة ٢').waitFor();
  await shot(page,'05-teams-desktop');
  // Its decision opens in the queue of them (console-decisions.js): a refusal wants its note, an approval may carry one.
  await panel.locator('[data-tr="open"]').click();
  const decision=page.locator('#sheet'),press=name=>decision.locator('.sheet-footer').getByRole('button',{name,exact:true}).click();
  await press('رفض الطلب');await press('رفض الطلب');
  await decision.getByText('يلزم كتابة السبب أولًا.').waitFor();
  await press('رجوع');await press('قبول الفريق');
  await decision.locator('[name=note]').fill('بالتوفيق للفريق الجديد');
  await press('قبول وإنشاء الفريق');
  await decision.getByText('كوده 864209 يعمل الآن').waitFor();
  const team=await lastCall(page,'admin_team_request_decide');
  assert.deepEqual([team.p_id,team.p_approve,team.p_note],['00000000-0000-4000-8000-000000000050',true,'بالتوفيق للفريق الجديد']);
  await decision.locator('.sheet-footer [data-action="close"]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
  await panel.getByText('لا فرق إضافية بانتظار القرار').waitFor();

  // 8) Users: «N فرق» beside each supervisor.
  await page.goto(origin+'/console#staff');
  await page.getByRole('tab',{name:/المشرفات/}).click();
  const supervisors=page.locator('#page tbody tr');
  await supervisors.filter({hasText:'هدى المشرفة'}).waitFor();
  assert.match(await supervisors.filter({hasText:'هدى المشرفة'}).locator('.team-count').textContent(),/فريقان/);
  assert.match(await supervisors.filter({hasText:'سلمى'}).locator('.team-count').textContent(),/فريق واحد/);
  await context.close();

  // ---------- Phone ----------
  ({context,page}=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}));
  await page.goto(origin+'/console#leadership');
  const pslot=page.locator('[data-leadership-slot]'),pdetail=pslot.locator('.ld-detail'),pitems=pslot.locator('[data-ld="open"]');
  await pslot.locator('#ld-tab-assignments').click();
  await pitems.nth(1).waitFor();
  await shot(page,'06-assignments-phone');
  const before=await page.evaluate(()=>history.length);
  await pitems.nth(1).click();
  await pdetail.locator('.ld-detail-head').waitFor();
  assert.equal(await pdetail.evaluate(el=>el.getAnimations().map(a=>a.animationName).join()),'ld-push','a short slide in');
  await pdetail.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  const box=await pdetail.boundingBox();
  assert.deepEqual([Math.round(box.x),Math.round(box.y),Math.round(box.width),Math.round(box.height)],[0,0,390,844],'details full screen');
  assert.ok(await pdetail.locator('.ld-back').isVisible(),'a back button on the phone');
  const action=await pdetail.locator('.ld-actions button[type=submit]').boundingBox();
  assert.ok(action.y+action.height<=844&&action.y>844/2,'the primary action within thumb reach');
  assert.equal(await page.evaluate(()=>history.length),before+1,'one history entry for the details');
  await pdetail.locator('[name=holder][value=manager]').check();
  await pdetail.getByText('كود المديرة: حصتا المديرة والنائبة كالمعتاد').waitFor();
  assert.equal(await pdetail.evaluate(el=>el.getAnimations().length),0,'a repaint never replays the slide');
  await pdetail.locator('[name=holder][value=deputy]').check();
  await shot(page,'07-assignment-phone');
  await page.goBack();
  await pdetail.locator('.ld-detail-head').waitFor({state:'detached'});
  assert.match(page.url(),/#leadership$/,'the system back closes the details and stays in the section');
  await page.waitForFunction(()=>document.activeElement?.matches('[data-ld="open"]'));
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-ld="open"]')].indexOf(document.activeElement)),1,'focus returns to the same item');
  await pitems.nth(1).click();
  await pdetail.locator('[data-ld="close"]').click();
  await pdetail.locator('.ld-detail-head').waitFor({state:'detached'});
  await page.waitForTimeout(300);
  assert.match(page.url(),/#leadership$/,'the back button leaves no extra entry behind');
  assert.equal(await page.evaluate(()=>history.state?.ncLeadership||false),false);
  await context.close();

  // ---------- 320 px, reduced motion, long text ----------
  ({context,page}=await open({viewport:{width:320,height:640},isMobile:true,hasTouch:true,reducedMotion:'reduce'}));
  await page.goto(origin+'/console#leadership');
  const nslot=page.locator('[data-leadership-slot]');
  await nslot.locator('#ld-tab-applications').click();
  await nslot.locator('[data-ld="app-filter"][data-id="all"]').click();
  await nslot.locator('[data-ld="open"]').filter({hasText:'نور الهدى'}).waitFor();
  const wide=()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert.ok(await wide()<=0,'no sideways scrolling at 320 px');
  await shot(page,'08-applications-320');
  await nslot.locator('[data-ld="open"]').filter({hasText:'نور الهدى'}).click();
  await nslot.locator('.ld-detail.is-open').waitFor();
  assert.equal(await nslot.locator('.ld-detail').evaluate(el=>el.getAnimations().length),0,'reduced motion: no slide');
  assert.ok(await wide()<=0,'details fit at 320 px');
  await shot(page,'09-application-320');
  await context.close();

  assert.deepEqual(errors,[],'no page errors');
  console.log('Console leadership passed: home rows, escalation reply, changed leadership with explicit relink on the parties shown (cleared on another line, refused when changed since, a stopped line unselected on a refresh or a refusal, dual role from the replacement), a lost reply reported as saved, team code check, rejection reason, assignments create/edit/copy/stop with any eligible account in either position, teams capacity and full filter, additional team decision, users «N فرق», phone full-screen details with system back, 320 px and reduced motion.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
