// A save the server refuses, or one that gets no answer, leaves the form as it was typed, with the reason inside it: the
// backup schedule, an expense and its reversal, the state of an error report, the test code and the Bloom settings.
// The same press then sends it again.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const at='2026-12-20T10:00:00Z',id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const dashboard=revision=>({summary:{verified:0,bytes:0,latest:at,missing:0},plan:{every_hours:24,at_minute:300,next_due:at,revision},worker:{last_seen_at:at,last_success_at:at},transport_key:null,checked_at:at,pending:0,page_size:20,total:0,rows:[]});
const totals={products:0,qty:0,free_qty:0,returned_qty:0,orders:0,revenue:0,cost:0,unrecovered_cost:0,leadership:0,delivery_support:0,investment:0,investment_paid:0,line_discount:0,order_discount:0,missing:0,disputes:0,expenses:0,profit:0,margin:0};
const expense=n=>({key:'m'+n,manual_id:id(n),at,kind:'packaging',amount:n,currency:'ل.س',reference:'DOC-'+n,reason:'تغليف '+n});
const report={schema:1,as_of:at,currency:'ل.س',offset:0,limit:30,total:0,has_more:false,rows:[],totals,unallocated:0,costs:[expense(11),expense(12)],costs_total:2,orders:[],offers:[],investments:[],
 coverage:{unrecovered_units:0,missing_dates:0,unknown_reward_cost:0,policy:'p',status:'provisional',warnings:[]}};
const issue={id:id(21),app:'captain',error_type:'TypeError',error_code:'E1',operation:'save',severity:'error',latest_version:'1.0',state:'new',occurrences:1,first_at:at,last_at:at};
const otp={provider:'whatsapp',delivery:'whatsapp_first',delivery_revision:2,revision:4,ends_at:null,checked_at:at};
const bloom={ok:true,webRelease:true,config:{revision:3,enabled:true,roles:['marketer','supervisor']},units:{marketer:10,supervisor:50},paused:[],facts:[],metrics:[]};
const answers={
 my_access:{role:'full',perms:[],is_owner:true},owner_has_strong_session:true,owner_backup_dashboard:dashboard(0),owner_backup_control:{id:id(1)},
 admin_profitability_options:{products:[],categories:[],provinces:[],areas:[],captains:[],warehouses:[],teams:[],currency:'ل.س',can_write:true},admin_profitability_report:report,
 diagnostics_permission:true,diagnostics_directory:{total:1,rows:[issue],summary:{new:1,critical:0,issues:1,events:1},can_write:true},diagnostics_details:{issue,events:[],history:[],devices:1,accounts:0},diagnostics_update:null,
 owner_otp_window:otp,
};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  // refuse[name] is what the server says to that call: a sentence of its own, or no answer at all.
  Object.assign(mode.answers,answers);const usual=mode.reply,refuse={},bodies={};
  mode.fail=async route=>{
   const url=route.request().url(),body=route.request().postDataJSON()||{},fn=url.split('/rpc/')[1]||'';(bodies[fn]??=[]).push(body);
   if(refuse[fn]==='lost')return route.abort();
   if(refuse[fn])return route.fulfill(json(400,{code:'P0001',message:refuse[fn]}));
   if(fn==='admin_profitability_expense')return route.fulfill(json(200,{id:body.p_id,reversed:body.p?.action==='reverse'}));
   if(fn==='owner_set_otp_window')return route.fulfill(json(200,{...otp,revision:5,ends_at:'2099-01-01T00:00:00Z'}));
   return route.fulfill(json(200,usual(route)));
  };
  // On the phone a finger, once the page has brought the field that was typed in into view (console-shell.js reveal).
  const hit=async l=>{if(viewport.width>760)return l.click();await page.waitForTimeout(400);await l.tap();};
  const seen=s=>page.locator(s).locator('visible=true').first(),confirm=page.locator('#confirm'),go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await page.waitForTimeout(150);await settle();};
  const says=async(where,text,why)=>{await page.locator(where).getByRole('alert').filter({hasText:text}).first().waitFor({timeout:5000}).catch(()=>assert.fail(name+why+': the reason stands in the form'));
   const box=await page.locator(where).getByRole('alert').filter({hasText:text}).first().boundingBox();assert.ok(box.y>=0&&box.y+box.height<=viewport.height,name+why+': the reason is in view');};
  const refusal='انتظر دقيقة قبل إرسال طلب جديد';

  // ---- The backup schedule: refused, then unanswered, then saved with the revision the server has by then.
  await go('backups');await seen('[data-bc=plan]').click();
  const plan=page.locator('.bc dialog form'),kept=async why=>{assert.equal(await page.locator('.bc dialog').evaluate(d=>d.open),true,name+why+': the schedule stays open');
   assert.equal(await plan.locator('[name=at]').inputValue(),'04:35',name+why);assert.equal(await plan.locator('[name=hours]').inputValue(),'12',name+why);};
  await plan.locator('[name=hours]').selectOption('12');await plan.locator('[name=at]').fill('04:35');
  refuse.owner_backup_control=refusal;await hit(plan.getByRole('button',{name:'حفظ الجدول'}));await settle();await kept('refused');await says('.bc dialog','انتظر دقيقة','the backup schedule');
  refuse.owner_backup_control='lost';mode.answers.owner_backup_dashboard=dashboard(3);
  await hit(plan.getByRole('button',{name:'حفظ الجدول'}));await settle();await kept('no answer');await says('.bc dialog','لم يصل جواب الخادم','no answer');
  refuse.owner_backup_control='';await hit(plan.getByRole('button',{name:'حفظ الجدول'}));await settle();
  assert.equal(await page.locator('.bc dialog').evaluate(d=>d.open),false,name+'the schedule closes when it is saved');
  const sent=bodies.owner_backup_control.at(-1);assert.deepEqual([sent.p_hours,sent.p_minute,sent.p_revision],[12,275,3],name+'it is sent as typed, over the schedule the server has now');

  // ---- The reversal of an expense, and an expense.
  await go('profitability');await seen('[data-action=pf-tab][data-value=expenses]').click();
  const reverse=page.locator('[data-profit-reverse]').nth(1);await page.getByText('عكس التوثيق').nth(1).click();
  await reverse.locator('[name=reason]').fill('أُدخل المستند مرتين');refuse.admin_profitability_expense='هذا المصروف مقفل محاسبيًا';
  await hit(reverse.locator('button'));await settle();
  assert.equal(await reverse.locator('[name=reason]').inputValue(),'أُدخل المستند مرتين',name+'the reason of the reversal stays');assert.equal(await reverse.isVisible(),true,name+'the reversal stays open');
  assert.equal(await page.locator('[data-profit-reverse]').nth(0).locator('[role=alert]').textContent(),'',name+'the other row says nothing');
  await says('[data-profit-reverse] >> nth=1','مقفل محاسبيًا','the reversal');
  // Drawn again by a refresh of another part, it is still there.
  await reverse.locator('[name=reason]').fill('أُدخل المستند مرتين في الشهر نفسه');await seen('[data-action=pf-columns],[data-action=pf-tab][data-value=expenses]').click();
  assert.equal(await page.locator('[data-profit-reverse]').nth(1).locator('[name=reason]').inputValue(),'أُدخل المستند مرتين في الشهر نفسه',name+'the tab drawn again keeps the reason');
  await seen('.profit-expense-form summary').click();const add=page.locator('[data-profit-expense]');
  await add.locator('[name=amount]').fill('75');await add.locator('[name=reference]').fill('DOC-75');await add.locator('[name=reason]').fill('أكياس');await hit(add.locator('button[type=submit]'));await settle();
  assert.equal(await add.locator('[name=reference]').inputValue(),'DOC-75',name+'the expense stays');await says('[data-profit-expense]','مقفل محاسبيًا','the expense');
  refuse.admin_profitability_expense='';await hit(page.locator('[data-profit-reverse]').nth(1).locator('button'));await settle();
  assert.equal(bodies.admin_profitability_expense.at(-1).p.reason,'أُدخل المستند مرتين في الشهر نفسه');assert.equal(await page.locator('[data-profit-reverse]').nth(1).locator('[name=reason]').inputValue(),'',name+'a reversal that is done leaves nothing behind');
  // The expense is still being written: the way out asks, and its own press sends it.
  await page.evaluate(()=>{location.hash='diagnostics';});await confirm.getByText('مغادرة التعديل؟').waitFor();await confirm.locator('[data-action=confirm-no]').click();
  assert.equal(await add.locator('[name=reference]').inputValue(),'DOC-75');await hit(add.locator('button[type=submit]'));await settle();assert.equal(bodies.admin_profitability_expense.at(-1).p.reference,'DOC-75');

  // ---- The state of an error report.
  await go('diagnostics');await seen('[data-diagnostic-action=open]').click();await settle();
  const state=page.locator('[data-diagnostic-status]');await state.locator('[name=state]').selectOption('resolved');await state.locator('[name=fixed_build]').fill('120');
  refuse.diagnostics_update='رقم البناء أقدم من آخر ظهور للمشكلة';await hit(state.locator('button'));await settle();
  assert.deepEqual([await state.locator('[name=state]').inputValue(),await state.locator('[name=fixed_build]').inputValue()],['resolved','120'],name+'the state of the report stays');
  await says('[data-diagnostic-status]','رقم البناء أقدم','the report');assert.equal(await state.locator('button').isEnabled(),true);
  refuse.diagnostics_update='';await hit(state.locator('button'));await settle();assert.deepEqual([bodies.diagnostics_update.at(-1).p_state,bodies.diagnostics_update.at(-1).p_fixed_build],['resolved',120]);

  // ---- The test code: the form stays, and its press goes on with the revision the server has now.
  await go('settings');const code=page.locator('#owner-otp-window');await code.waitFor();
  await code.locator('[name=device]').fill('abcd1234ef0000005555');await code.locator('[name=code]').fill('246810');await code.locator('[name=minutes]').selectOption('30');
  const send=async()=>{await hit(code.locator('button[type=submit]'));await confirm.locator('[data-action=confirm-yes]').click();await page.waitForTimeout(80);await settle();};
  refuse.owner_set_otp_window='معرّف الجهاز غير معروف';mode.answers.owner_otp_window={...otp,revision:9};await send();
  assert.deepEqual([await code.locator('[name=device]').inputValue(),await code.locator('[name=code]').inputValue(),await code.locator('[name=minutes]').inputValue()],['abcd1234ef0000005555','246810','30'],name+'the test code form stays');
  await says('[data-otp-mode]','معرّف الجهاز غير معروف','the test code');
  refuse.owner_set_otp_window='';await send();assert.equal(bodies.owner_set_otp_window.at(-1).p_revision,9);await page.locator('[data-action=otp-window-stop]').waitFor();

  // ---- Bloom for the web (its section exists on the live address only, so it is mounted here): the choice stays, and
  // only another version on the server draws it again.
  await go('home');
  await page.evaluate(async overview=>{
   const {createNatureLab}=await import('/console-nature-ai.js');const lab=window.lab={says:'provider_denied',now:overview,sent:[]};
   const invoke=async(_,{body})=>{lab.sent.push(body);return body.action==='overview'?{data:lab.now}:lab.says?{error:{context:{json:async()=>({code:lab.says})}}}:{data:{ok:true}};},yes=async()=>true;
   const made=createNatureLab({client:{functions:{invoke}},bloom:()=>'',verifyAccess:yes,verifyOwner:yes,confirm:yes,canRead:yes,openSource(){},revisionsBlock:()=>''});
   document.getElementById('page').replaceChildren(made.root);await made.reload();
  },bloom);
  const web=page.locator('[data-web-settings]'),press=async()=>{await hit(web.locator('button[type=submit]'));await page.waitForTimeout(150);};
  await web.locator('[name=supervisor]').uncheck();await press();
  assert.equal(await web.locator('[name=supervisor]').isChecked(),false,name+'the choice stays');assert.match(await page.locator('.nal-note').textContent(),/رفض المزوّد.*بقيت اختياراتك/);
  await page.evaluate(()=>{lab.says='conflict';lab.now={...lab.now,config:{...lab.now.config,revision:4}};});await press();
  assert.equal(await web.locator('[name=supervisor]').isChecked(),true,name+'another version is shown as it is');assert.match(await page.locator('.nal-note').textContent(),/تغيّرت النسخة/);
  await page.evaluate(()=>{lab.says='';});await web.locator('[name=supervisor]').uncheck();await press();
  assert.deepEqual(await page.evaluate(()=>lab.sent.filter(x=>x.action==='configure').at(-1)),{action:'configure',revision:4,patch:{roles:['marketer']}});

  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console refused browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
