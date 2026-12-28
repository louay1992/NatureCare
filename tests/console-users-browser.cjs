// Drives the real console users page against a synthetic server: one list per kind of user, loaded page by page and
// searched on the server (never everyone at once), captain details with warehouse, province, areas and the amount due,
// a marketer's team, balance and orders, editing a name, a captain's new password, and access recovery.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.invokes=[];window.failMembership=false;window.membershipDelay=150;
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const marketers=Array.from({length:120},(_,i)=>({id:uuid(1000+i),user_id:uuid(5000+i),name:'مسوّقة '+String(i+1).padStart(3,'0'),phone:'0955'+String(i+1).padStart(6,'0'),
  status:i===0?'no_team':'approved',team:i===0?null:'فريق الشام',team_code:i===0?null:'SHAM2026',supervisor:i===0?null:'سلمى',province:'دمشق',balance:i===1?-3:12.5,held:i===1?0:2}));
marketers[1].name='<b>رنا</b>';
for(const m of marketers)m.decided_at='2026-12-09T10:00:00Z';
window.changeMembershipElsewhere=()=>{const m=marketers[1];m.decided_at=new Date(Date.parse(m.decided_at)+2000).toISOString();};
const captains=[{id:uuid(1),user_id:uuid(2),name:'كابتن سامي',phone:'0944000001',active:true,linked:true,warehouse:'مستودع المزة',province:'دمشق',areas:2,due:150000,delivered:12,collections:null}];
const leaders={supervisor:[{id:uuid(3),user_id:uuid(3),name:'سلمى',phone:'0911000003',province:'دمشق',teams:'فريق الشام · SHAM2026',marketers:119,balance:40,held:0,suspended:false}],manager:[],deputy:[]};
const counts={captain:1,marketer:120,supervisor:1,manager:0,deputy:0};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:table==='captains'?[{id:uuid(1),name:'كابتن سامي',active:true,warehouse_id:null}]:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 functions:{invoke:async(name,{body})=>{window.invokes.push([name,body]);
   if(name==='admin-set-password')return {data:{ok:true},error:null};
   if(name==='staff-recover-access')return {data:{password:'TEMP-1234-ABCD'},error:null};
   return {data:null,error:{message:'unexpected'}};}},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:uuid(9),name:'دمشق',active:true},{id:uuid(10),name:'حلب',active:true}],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_marketers_without_team'){
   const rows=marketers.filter(r=>r.status==='no_team');
   return answer({role:'marketer',total:rows.length,offset:0,limit:50,rows,counts});
  }
  if(name==='admin_user_directory'){
   const all=args.p_role==='captain'?captains:args.p_role==='marketer'?marketers:leaders[args.p_role];
   const q=(args.p_search||'').toLowerCase(),hits=all.filter(r=>!q||(r.name+' '+r.phone+' '+(r.team_code||'')).toLowerCase().includes(q));
   return answer({role:args.p_role,total:hits.length,offset:args.p_offset,limit:args.p_limit,rows:hits.slice(args.p_offset,args.p_offset+args.p_limit),counts});
  }
  if(name==='admin_user_details'){
   if(args.p_role==='captain')return answer({role:'captain',id:uuid(1),user_id:uuid(2),name:'كابتن سامي',phone:'0944000001',login:'0944000001@captain.local',linked:true,active:true,
     warehouse:{id:uuid(20),name:'مستودع المزة',main:false,province:'دمشق'},areas:[{id:uuid(21),name:'المزة',province:'دمشق',fee:5000,active:true},{id:uuid(22),name:'كفرسوسة',province:'دمشق',fee:6000,active:true}],
     account:{delivered_total:200000,fees_total:50000,paid_total:0,due:150000,delivered:12},collections:null,open_orders:3,payments:[]});
   const m=marketers.find(x=>x.id===args.p_id);
   return answer({role:'marketer',id:m.id,user_id:m.user_id,name:m.name,phone:m.phone,status:m.status,province_id:uuid(9),province:'دمشق',
     google_signup:true,google_linked:true,google_email:'marketer@example.test',
     team:m.team?{id:uuid(30),name:m.team,code:m.team_code,active:true,supervisor:'سلمى',supervisor_phone:'0911000003',manager:'هدى',deputy:null}:null,
     balance:m.balance,held:m.held,orders:{total:9,open:2,delivered:6,returned:1,cancelled:0},requested_at:'2026-11-20T10:00:00Z',decided_at:m.decided_at});
  }
  if(name==='admin_set_marketer_membership_active'){
   const m=marketers.find(x=>x.id===args.p_member);
   if(window.failMembership)return failure('تعذّر الاتصال بالخادم. حاول مجدداً.');
   if(args.p_expected_team!==uuid(30)||args.p_expected_decided_at!==m.decided_at)return failure('تغيّرت العضوية. حدّث التفاصيل ثم حاول مجدداً.');
   m.status=args.p_active?'approved':'suspended';m.decided_at=new Date(Date.parse(m.decided_at)+1000).toISOString();
   return new Promise(resolve=>setTimeout(()=>resolve({data:null,error:null}),window.membershipDelay));
  }
  if(name==='admin_user_update'){if(!args.p_data.name)return failure('اكتب الاسم');const m=marketers.find(x=>x.id===args.p_id);if(m)m.name=args.p_data.name;return answer(null);}
  if(name==='staff_recovery_begin')return answer({});
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  await context.route('**/api/training',r=>r.fulfill({json:{users:[]}}));
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),rows=page.locator('#page tbody tr,#page [data-user-row]');
  const dirCalls=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_user_directory').map(c=>c[1]));

  // 1) Captains first: a compact row with warehouse, province, areas, the amount due and the collections placeholder.
  await page.goto(origin+'/console#staff');
  await rows.filter({hasText:'كابتن سامي'}).waitFor();
  const captainRow=await rows.first().textContent();
  for(const text of ['مستودع المزة','دمشق','0944000001','قريبًا'])assert.ok(captainRow.includes(text),text);
  assert.match(captainRow,/150[,٬]?000/);
  assert.equal(await page.locator('#page .product-card,#page article.list-row').count(),0,'lists, not cards');
  const tabs=await page.getByRole('tab').allTextContents();
  assert.deepEqual(tabs.map(t=>t.replace(/\s+/g,' ').trim()),['كباتن التوصيل 1','المسوّقات 120','المشرفات 1','مديرات المبيعات 0','نائبات مديرة المبيعات 0','حسابات التدريب']);

  // 2) Captain details: areas, warehouse, account; then a new password through the protected function.
  await page.locator('[data-action="user-details"]').first().click();
  await sheet.getByText('كفرسوسة').waitFor();
  const details=await sheet.textContent();
  for(const text of ['المناطق المحددة (2)','مستودع المزة','طلبات مفتوحة','قريبًا'])assert.ok(details.includes(text),text);
  await sheet.getByRole('button',{name:'إعادة تعيين كلمة المرور'}).click();
  const form=sheet.locator('#editor');
  await form.locator('[name=password]').fill('Captain-2026');await form.locator('[name=confirm]').fill('Captain-2027');
  await form.locator('button[type=submit]').click();
  await form.locator('#form-error').getByText('غير متطابقتين').waitFor();
  await form.locator('[name=confirm]').fill('Captain-2026');
  await form.locator('button[type=submit]').click();await form.waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>window.invokes.at(-1)),['admin-set-password',{captain_id:'00000000-0000-4000-8000-000000000001',password:'Captain-2026'}]);

  // 3) Marketers: 50 per page from the server, then the next page; search runs on the server.
  await page.getByRole('tab',{name:/المسوّقات/}).click();
  await rows.filter({hasText:'مسوّقة 001'}).waitFor();
  await page.locator('.nc-scope-filter').click();
  await page.waitForFunction(()=>window.calls.some(([name])=>name==='admin_marketers_without_team'));
  await rows.filter({hasText:'مسوّقة 001'}).waitFor();
  assert.ok(await rows.count()<50);
  await page.locator('.nc-scope-filter').click();
  await rows.nth(49).waitFor();
  assert.equal(await rows.count(),50,'one page of 50, not 120 rows');
  assert.ok((await page.locator('.pager').textContent()).includes('من 120'));
  assert.equal(await rows.filter({hasText:'مسوّقة 001'}).getByRole('button',{name:'تحديد الفريق'}).count(),1,'a marketer without a team can be assigned');
  assert.equal(await page.locator('#page tbody b b').count(),0,'names are text, never markup');
  await page.getByRole('button',{name:'التالي'}).click();
  await rows.filter({hasText:'مسوّقة 051'}).waitFor();
  assert.deepEqual((await dirCalls()).at(-1),{p_role:'marketer',p_search:null,p_limit:50,p_offset:50});
  await page.locator('[data-users-search]').fill('0955000117');
  await rows.filter({hasText:'مسوّقة 117'}).waitFor();
  assert.equal(await rows.count(),1);
  assert.deepEqual((await dirCalls()).at(-1),{p_role:'marketer',p_search:'0955000117',p_limit:50,p_offset:0},'the search goes to the server from the first page');
  assert.equal(await page.locator('[data-users-search]').evaluate(el=>el===document.activeElement),true,'typing keeps focus');

  // 4) Marketer details: team, supervisor, balance, orders; edit the name; recover access with a reason.
  await page.locator('[data-users-search]').fill('');
  await rows.filter({hasText:'رنا'}).waitFor();
  await rows.filter({hasText:'رنا'}).locator('[data-action="user-details"]').first().click();
  await sheet.getByText('SHAM2026').waitFor();
  const m=await sheet.textContent();
  for(const text of ['فريق الشام','سلمى','هدى','مسلّمة 6','مرتجعة 1','طريقة التسجيل','بريد Google','marketer@example.test'])assert.ok(m.includes(text),text);
  assert.equal(await sheet.locator('dd b').count(),0);
  await sheet.getByRole('button',{name:'تعديل'}).click();
  const edit=sheet.locator('#editor');
  assert.equal(await edit.locator('[name=name]').inputValue(),'<b>رنا</b>');
  await edit.locator('[name=name]').fill('رنا حداد');await edit.locator('[name=province_id]').selectOption({label:'حلب'});
  await edit.locator('button[type=submit]').click();await edit.waitFor({state:'hidden'});
  const update=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_user_update').pop()[1]);
  assert.deepEqual(update,{p_role:'marketer',p_id:'00000000-0000-4000-8000-000000001001',p_data:{name:'رنا حداد',province_id:'00000000-0000-4000-8000-000000000010'}});
  await rows.filter({hasText:'رنا حداد'}).waitFor();
  await rows.filter({hasText:'رنا حداد'}).locator('[data-action="user-details"]').first().click();
  await sheet.getByRole('button',{name:'استعادة الوصول'}).waitFor();
  await sheet.getByRole('button',{name:'استعادة الوصول'}).click();
  await page.locator('#confirm #prompt-note').fill('فقدت الهاتف القديم');
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  await sheet.getByText('TEMP-1234-ABCD').waitFor();
  assert.equal((await page.evaluate(()=>window.invokes.at(-1)))[1].user_id,'00000000-0000-4000-8000-000000005001');
  await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();

  // Membership access is reversible, explicit, confirmed, and only reflected after the server accepts it.
  const memberCalls=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_set_marketer_membership_active'));
  for(const viewport of [{width:1280,height:900},{width:375,height:812},{width:812,height:375}]){
   await page.setViewportSize(viewport);
   await page.emulateMedia({reducedMotion:viewport.width===375?'reduce':'no-preference'});
   // The row and the phone card open by the person's name; the number beside it is a button of its own.
   await page.locator('#page').getByRole('button',{name:'رنا حداد',exact:true}).first().click();
   const deactivate=sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true});
   // On a phone it is behind «إجراءات أخرى» (console-record-bar.js).
   const more=sheet.getByRole('button',{name:'إجراءات أخرى',exact:true}),there=viewport.width<=760?more:deactivate;
   const stop=async()=>{if(viewport.width<=760){await more.click();await page.locator('#order-more').getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();}else await deactivate.click();};
   await there.waitFor({timeout:3000});
   const before=await memberCalls();
   await stop();
   const confirm=page.locator('#confirm');
   await confirm.getByRole('heading',{name:'إلغاء تفعيل عضوية «رنا حداد»؟'}).waitFor();
   assert.match(await confirm.textContent(),/طلبات.*أرصدتها/,'the consequence and preserved history are explained');
   await confirm.getByRole('button',{name:'رجوع',exact:true}).click();
   assert.equal((await memberCalls()).length,before.length,'cancel does not call the server');
   if(viewport.width===1280){
    await deactivate.click();await page.keyboard.press('Escape');
    assert.equal((await memberCalls()).length,before.length,'Escape does not call the server');
    await page.evaluate(()=>window.membershipDelay=800);
   }
   await stop();await confirm.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();
   if(viewport.width===1280){
    const atWork=sheet.getByRole('button',{name:'جارٍ الإلغاء…',exact:true});
    assert.equal(await atWork.isDisabled(),true,'disable the action while its request is pending');
    assert.equal(await atWork.getAttribute('aria-busy'),'true');
    assert.match(await rows.filter({hasText:'رنا حداد'}).textContent(),/عضوية فعّالة/,'keep the confirmed status until the server responds');
    await atWork.evaluate(button=>{button.dispatchEvent(new MouseEvent('click',{bubbles:true}));button.dispatchEvent(new MouseEvent('click',{bubbles:true}));});
    assert.equal((await memberCalls()).length,before.length+1,'repeated clicks cannot send a second decision');
   }
   await sheet.getByRole('button',{name:'إعادة تفعيل العضوية',exact:true}).waitFor();
   assert.equal((await memberCalls()).length,before.length+1);
   assert.equal((await memberCalls()).at(-1)[1].p_active,false);
   assert.equal((await memberCalls()).at(-1)[1].p_expected_team,'00000000-0000-4000-8000-000000000030');
   assert.ok((await memberCalls()).at(-1)[1].p_expected_decided_at);
   assert.match(await rows.filter({hasText:'رنا حداد'}).textContent(),/موقوفة/);
   assert.match(await sheet.textContent(),/9.*مفتوحة 2.*مسلّمة 6/,'the historical order counts remain visible');
   assert.equal(await sheet.getByRole('button',{name:'تفعيل العضوية',exact:true}).count(),0,'reactivation does not use first approval');
   await sheet.getByRole('button',{name:'إعادة تفعيل العضوية',exact:true}).click();
   await confirm.getByRole('button',{name:'إعادة تفعيل العضوية',exact:true}).click();
   await sheet.locator('[data-action]',{hasText:'إلغاء تفعيل العضوية'}).waitFor({state:'attached'});
   assert.equal((await memberCalls()).at(-1)[1].p_active,true);
   assert.match(await rows.filter({hasText:'رنا حداد'}).textContent(),/عضوية فعّالة/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,'no horizontal overflow');
   await sheet.locator('.sheet-head').getByRole('button',{name:'إغلاق',exact:true}).click();
   await page.evaluate(()=>window.membershipDelay=150);
  }
  await rows.filter({hasText:'رنا حداد'}).locator('[data-action="user-details"]').first().click();
  await sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).waitFor();
  await page.evaluate(()=>window.failMembership=true);
  await sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();
  await page.locator('#confirm').getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();
  await page.getByText('تعذّر الاتصال بالخادم. حاول مجدداً.',{exact:true}).waitFor();
  assert.match(await rows.filter({hasText:'رنا حداد'}).textContent(),/عضوية فعّالة/,'a rejected request never changes local status');
  await sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).waitFor();
  await sheet.locator('.sheet-head').getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.setViewportSize({width:1280,height:900});

  // Another administrator can make a newer decision while the confirmation remains open.
  await page.evaluate(()=>window.failMembership=false);
  await rows.filter({hasText:'رنا حداد'}).locator('[data-action="user-details"]').first().click();
  await sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();
  await page.evaluate(()=>window.changeMembershipElsewhere());
  await page.locator('#confirm').getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).click();
  await page.getByText('تغيّرت العضوية. حدّث التفاصيل ثم حاول مجدداً.',{exact:true}).waitFor();
  await sheet.getByRole('button',{name:'إلغاء تفعيل العضوية',exact:true}).waitFor();
  assert.match(await rows.filter({hasText:'رنا حداد'}).textContent(),/عضوية فعّالة/,'a stale confirmation does not overwrite the newer decision');
  await sheet.locator('.sheet-head').getByRole('button',{name:'إغلاق',exact:true}).click();

  // 5) Leaders: teams and marketers in their teams.
  await page.getByRole('tab',{name:/المشرفات/}).click();
  await rows.filter({hasText:'سلمى'}).waitFor();
  assert.ok((await rows.first().textContent()).includes('SHAM2026'));
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console users passed: paged lists, server search, details, recovery, confirmed membership suspension/reactivation, cancellation, duplicate clicks, stale decisions, errors and responsive layouts.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
