const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const base=(await fs.readFile('tests/console-custody-reconciliation-browser.cjs','utf8')).split('const fixture=`')[1].split('`;\n(async()=>')[0];
 const extra=`
window.write=true;window.caseRecord=null;window.caseEvents=[];window.savedRequests={};window.dropReply=false;window.externalConflict=false;window.newEvidence=false;
const oldFactory=window.supabase.createClient;
window.supabase.createClient=()=>{const client=oldFactory(),baseRpc=client.rpc;client.rpc=async(name,args={})=>{
 if(!name.startsWith('admin_custody_followup'))return baseRpc(name,args);
 window.calls.push([name,args]);const ok=data=>({data,error:null}),err=(message,code='')=>({data:null,error:{message,code}});
 const basis={reason:'amount_mismatch',expected:'139290',actual:'139190',gap:'-100',entry_count:1};
 const obs=r=>({report_id:r,report_no:r==='new-report'?33:32,captain_id:row.captain_id,currency:row.currency,name:row.name,as_of:at,issue:{...issue,key:args.p_key||issue.key,actual:r==='new-report'?'139180':'139190',gap:r==='new-report'?'-110':'-100'},basis:{...basis,actual:r==='new-report'?'139180':'139190',gap:r==='new-report'?'-110':'-100'}});
 const current=c=>c?{...c,basis_matches:JSON.stringify(c.basis)===JSON.stringify(obs(args.p_report||c.basis_report_id).basis),effective_status:c.status,evidence_changed:window.newEvidence&&c.basis_report_id!=='new-report',not_in_observation:false,assignee_available:true,issue}:null;
 if(name==='admin_custody_followup_assignees')return ok({rows:args.p_search?[{id:'worker',name:'مسؤول المتابعة'}]:[]});
 if(name==='admin_custody_followup'){const data={observation:obs(args.p_report),case:current(window.caseRecord),latest_observation:obs(window.newEvidence?'new-report':'saved'),events:window.caseEvents.slice().reverse().slice(args.p_offset,args.p_offset+20),has_more:false};if(window.holdCaseReply)return new Promise(resolve=>window.releaseCase=()=>resolve(ok(data)));return ok(data);}
 if(name==='admin_custody_followup_list')return ok({as_of:at,latest_report_id:window.newEvidence?'new-report':'saved',rows:window.caseRecord&&!args.p_mine?[current(window.caseRecord)]:[],total:window.caseRecord&&!args.p_mine?1:0,has_more:false});
 if(name==='admin_custody_followup_save'){
  if(window.savedRequests[args.p_request])return ok(window.savedRequests[args.p_request]);
  if(window.externalConflict){window.externalConflict=false;window.caseRecord.revision++;return err('تغيّرت المتابعة لدى إداري آخر','PT409');}
  if((window.caseRecord?.revision||0)!==args.p_revision)return err('تغيّرت المتابعة','PT409');
  const before=window.caseRecord?JSON.parse(JSON.stringify(window.caseRecord)):null;
  if(!window.caseRecord)window.caseRecord={id:'case-one',captain_id:row.captain_id,captain_name:row.name,currency:row.currency,issue_key:args.p_key,status:'open',revision:0,created_at:at,basis_report_id:args.p_report,basis_at:at,basis:obs(args.p_report).basis,report_no:32};
  const c=window.caseRecord;
  if(args.p_action==='save'){c.assigned_to=args.p_assignee;c.assigned_name='مسؤول المتابعة';c.due_date=args.p_due;}
  if(args.p_action==='start')c.status='in_progress';
  if(args.p_action==='review'){c.status='reviewed';c.reviewed_name='المدير';c.reviewed_by='auditor';c.reviewed_at=at;}
  if(args.p_action==='reopen'){c.status='open';c.reviewed_name=null;c.reviewed_at=null;c.reviewed_by=null;c.basis_report_id=args.p_report;c.basis=obs(args.p_report).basis;c.report_no=args.p_report==='new-report'?33:32;}
  c.updated_at=at;c.revision++;
  window.caseEvents.push({seq:String(window.caseEvents.length+1),request_id:args.p_request,action:args.p_action,actor_name:'المدير',at,note:args.p_note,before_state:before,after_state:JSON.parse(JSON.stringify(c))});
  const result={request_id:args.p_request,case:current(c),event_seq:String(window.caseEvents.length)};window.savedRequests[args.p_request]=result;
  if(window.dropReply){window.dropReply=false;return err('انقطع الاتصال بعد الحفظ');}return ok(result);
 }
 return err('Unknown fixture RPC');};return client;};`;
 const root=path.resolve('dist'),shots=path.resolve('.impeccable/review');await fs.mkdir(shots,{recursive:true});
 const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://local'),p=path.join(root,u.pathname==='/console'?'/console.html':u.pathname),b=await fs.readFile(p);res.setHeader('content-type',p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.woff2')?'font/woff2':p.endsWith('.png')?'image/png':'text/html;charset=utf-8');res.end(b);}catch{res.statusCode=404;res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true,args:['--js-flags=--max-old-space-size=384']});const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:1000},timezoneId:'America/New_York',reducedMotion:'reduce'});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:base+extra}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/console#custody-reconciliation');
  const app=page.locator('.ca-workspace'),panel=app.locator('.cf-panel');await app.locator('[data-action=ca-person]').click();await app.locator('[data-action=ca-case]').click();await panel.locator('[name=people]').waitFor();
  assert.equal(await page.evaluate(()=>window.calls.some(([n])=>n==='admin_custody_followup_assignees')),false);
  await panel.locator('[data-action=cf-save]').click();await panel.getByRole('alert').getByText(/يلزم اختيار المسؤول/).waitFor();
  await panel.locator('[name=people]').fill('مسؤول');await panel.locator('[data-action=cf-people]').click();await panel.getByRole('button',{name:'مسؤول المتابعة',exact:true}).click();await panel.locator('[name=due]').fill('2099-12-31');await panel.locator('[name=note]').fill('تكليف تجريبي');
  await page.evaluate(()=>window.dropReply=true);await panel.locator('[data-action=cf-save]').click();await panel.getByText('انقطع الاتصال بعد الحفظ',{exact:true}).waitFor();
  await panel.locator('[data-action=cf-close]').click();assert.equal(await panel.isVisible(),true,'pending acknowledgement remains reachable');
  await panel.locator('[data-action=cf-retry]').click();await panel.getByText('حُفظ الإجراء في سجل المتابعة.',{exact:true}).waitFor();
  const requests=await page.evaluate(()=>window.calls.filter(([n])=>n==='admin_custody_followup_save').map(([,a])=>a.p_request));assert.equal(requests[0],requests[1]);assert.equal(await page.evaluate(()=>window.caseEvents.length),1);
  // A note waits in the page while the console is open: only closing the page loses it, and warns.
  const warns=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.equal(await warns(),false);await panel.locator('[name=note]').fill('ملاحظة بعد تعارض');assert.equal(await warns(),true,'closing the page with an unsent note warns');await app.locator('[data-action=ca-refresh]').click();await panel.locator('[name=note]').waitFor();assert.equal(await panel.locator('[name=note]').inputValue(),'ملاحظة بعد تعارض');await page.evaluate(()=>window.externalConflict=true);await panel.locator('[data-action=cf-note]').click();await panel.getByRole('alert').getByText(/تغيّرت المتابعة/).waitFor();assert.equal(await panel.locator('[name=note]').inputValue(),'ملاحظة بعد تعارض');
  await panel.locator('[data-action=cf-refresh]').click();await panel.getByText(/النسخة 2/).waitFor();assert.equal(await panel.locator('[name=note]').inputValue(),'ملاحظة بعد تعارض');await panel.locator('[data-action=cf-note]').click();await panel.getByText('حُفظ الإجراء في سجل المتابعة.',{exact:true}).waitFor();
  await panel.locator('[name=note]').fill('<img src=x onerror=alert(1)> تم التحقق من المصدر');await panel.locator('[data-action=cf-review]').click();await panel.getByText('تمت المراجعة',{exact:true}).first().waitFor();assert.equal(await panel.locator('.cf-history img').count(),0);
  await page.evaluate(()=>window.newEvidence=true);await panel.locator('[data-action=cf-refresh]').click();await panel.getByText(/تغيّر الدليل المالي/).waitFor();assert.match(await panel.locator('.cf-state').textContent(),/دليل جديد/);
  await panel.locator('[data-action=cf-latest]').click();await panel.getByText('NC-REC-000033',{exact:true}).first().waitFor();assert.match(await panel.locator('.cf-values').textContent(),/139,180/);await panel.locator('[name=note]').fill('إعادة الفتح لدليل أحدث');await panel.locator('[data-action=cf-reopen]').click();await panel.getByText('مفتوح',{exact:true}).first().waitFor();
  await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:shots+'/followup-desktop.png',fullPage:true});
  await page.setViewportSize({width:375,height:812});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:shots+'/followup-mobile.png',fullPage:true});
  await page.setViewportSize({width:844,height:390});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:shots+'/followup-landscape.png',fullPage:true});
  await panel.locator('[data-action=cf-list]').click();await panel.getByRole('button',{name:'فتح المتابعة',exact:true}).waitFor();await panel.locator('[name=mine]').check();await panel.locator('[data-action=cf-filter]').click();await panel.getByText(/لا متابعات ضمن هذه الفلاتر/).waitFor();
  // Read-only accounts retain case history, with no mutation or assignee enumeration.
  await page.addInitScript(()=>Object.defineProperty(window,'write',{get:()=>false,set:()=>{},configurable:true}));await page.reload();await app.locator('[data-action=ca-person]').click();await app.locator('[data-action=ca-case]').click();await panel.getByText(/قراءة فقط/).waitFor();assert.equal(await panel.locator('[name=note]').count(),0);
  await page.evaluate(()=>window.holdCaseReply=true);await panel.locator('[data-action=cf-refresh]').click();await page.waitForFunction(()=>!!window.releaseCase);await page.evaluate(()=>window.authChange('SIGNED_OUT',null));await page.evaluate(()=>window.releaseCase());await page.waitForTimeout(100);assert.equal(await page.locator('.cf-panel').count(),0);
  assert.deepEqual(errors,[]);console.log('Custody followups: search-only assignment, validation, lost-reply replay, conflict draft, review, changed evidence, reopening, filters, read-only and RTL375/landscape passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
