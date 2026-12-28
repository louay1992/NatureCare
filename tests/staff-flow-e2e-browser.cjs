// End to end: the real console in a browser -> the real staff-create Edge Function code -> a real PostgreSQL
// (PGlite) carrying the real migration chain. Only the network edges are simulated: Supabase Auth (createUser)
// and PostgREST (rpc and table reads). Order: limits, sales manager, team supervisor (creates the team),
// marketer, then the supervisor approves her. No production service is contacted.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url'),{register}=require('node:module');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {bootstrap,id,claims,userId,seedAccount,seedSession}=require('./database-fixture.cjs');
const {mockEdgeDiagnostics}=require('./edge-diagnostics-fixture.cjs');
const diagnostics=mockEdgeDiagnostics();

const ADMIN='e2e-admin@test',ADMIN_UID=userId(ADMIN);
let db,queue=Promise.resolve();
// PGlite has one connection and the console reads in parallel, so every call is serialized with its own role.
const exclusive=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
const asUser=async(email,uid)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);};
const tokens=new Map([['admin-token',{email:ADMIN,uid:ADMIN_UID}]]);
const callRpc=(name,args,who)=>exclusive(async()=>{
 try{
  if(who)await asUser(who.email,who.uid);else await db.exec('reset role');
  const keys=Object.keys(args||{}),named=keys.map((k,i)=>k+' => $'+(i+1)).join(', ');
  const result=await db.query('select * from public.'+name+'('+named+')',keys.map(k=>args[k]));
  const first=result.rows[0];
  // A function returning a set is a table for the console; a scalar or jsonb function is one value.
  const data=result.fields.length===1&&!/^(warehouse_inventory|staff_directory)$/.test(name)?(first?Object.values(first)[0]:null):result.rows;
  return {data,error:null};
 }catch(e){return {data:null,error:{message:e.message}};}
});
const readTable=(table,spec,who)=>exclusive(async()=>{
 try{
  assert.match(table,/^[a-z_]+$/);
  await asUser(who.email,who.uid);
  const where=(spec.eq||[]).map(([c],i)=>c+'=$'+(i+1)).join(' and ');
  const order=(spec.order||[]).map(([c,asc])=>c+(asc===false?' desc':'')).join(',');
  const sql='select * from public.'+table+(where?' where '+where:'')+(order?' order by '+order:'')
   +(spec.range?' limit '+(spec.range[1]-spec.range[0]+1)+' offset '+spec.range[0]:spec.limit?' limit '+spec.limit:'');
  return {data:(await db.query(sql,(spec.eq||[]).map(([,v])=>v))).rows,error:null};
 }catch(e){return {data:null,error:{message:e.message}};}
});

// ---- the real Edge Function, run in Node with only its imports replaced
const bearerWho=headers=>tokens.get((headers?.Authorization||'').replace(/^Bearer /,''));
globalThis.__fakeCreateClient=(url,key,options)=>{
 const who=bearerWho(options?.global?.headers);
 const service=key==='service-role-key';
 return {
  rpc:(name,args)=>callRpc(name,args,service?null:who),
  auth:{admin:{
   // Supabase Auth inserts the user with only its own provider metadata and then writes app_metadata in a separate
   // UPDATE in the same transaction, so a trigger that only watches INSERT never sees the staff ticket.
   createUser:async user=>exclusive(async()=>{
    try{
     await db.exec('reset role');
     if((await db.query('select 1 from auth.users where email=$1',[user.email])).rows.length)return {data:null,error:{message:'User already registered'}};
     const uid=crypto.randomUUID();
     await db.transaction(async tx=>{
      await tx.query('insert into auth.users(id,email,email_confirmed_at,encrypted_password,raw_user_meta_data,raw_app_meta_data) values($1,$2,now(),$3,$4,$5)',
       [uid,user.email,'hashed',user.user_metadata||{},{provider:'email',providers:['email']}]);
      if(globalThis.__authMode!=='insert-only')await tx.query('update auth.users set raw_app_meta_data=raw_app_meta_data||$2::jsonb where id=$1',[uid,JSON.stringify(user.app_metadata||{})]);
     });
     await seedSession(db,uid);
     return {data:{user:{id:uid,email:user.email}},error:null};
    }catch(e){return {data:null,error:{message:'Database error creating new user'}};}
   }),
   deleteUser:async uid=>exclusive(async()=>{await db.exec('reset role');await db.query('delete from auth.users where id=$1',[uid]);return {data:{},error:null};}),
   getUserById:async uid=>exclusive(async()=>{await db.exec('reset role');const u=(await db.query('select id,email from auth.users where id=$1',[uid])).rows[0];return u?{data:{user:u},error:null}:{data:null,error:{message:'not found'}};}),
   updateUserById:async(uid,{password,email})=>exclusive(async()=>{
    if(email){
     await db.exec('reset role');
     const user=(await db.query('update auth.users set email=$2 where id=$1 returning id,email',[uid,email])).rows[0];
     return {data:{user},error:null};
    }
    await db.exec('reset role');await db.query('update auth.users set encrypted_password=$2 where id=$1',[uid,'bcrypt:'+require('node:crypto').createHash('sha256').update(password).digest('hex')]);return {data:{},error:null};})
  }}
 };
};
let edgeHandler,recoverHandler,phoneHandler;
async function loadEdgeFunction(){
 register('data:text/javascript,'+encodeURIComponent(`export async function resolve(s,c,n){
  if(s.startsWith('npm:@supabase/supabase-js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createClient=(...a)=>globalThis.__fakeCreateClient(...a);'),shortCircuit:true};
  return n(s,c);}`),pathToFileURL(__filename));
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon-key',SUPABASE_SERVICE_ROLE_KEY:'service-role-key',APP_ORIGIN:'http://127.0.0.1'};
 globalThis.Deno={env:{get:k=>env[k]},serve:h=>{edgeHandler=h;}};
 await import(pathToFileURL(path.resolve('supabase/functions/staff-create/index.ts')).href);
 assert.equal(typeof edgeHandler,'function','staff-create registers its handler');
 const create=edgeHandler;globalThis.Deno.serve=h=>{recoverHandler=h;};
 await import(pathToFileURL(path.resolve('supabase/functions/staff-recover-access/index.ts')).href);
 globalThis.Deno.serve=h=>{phoneHandler=h;};
 await import(pathToFileURL(path.resolve('supabase/functions/staff-change-phone/index.ts')).href);
 edgeHandler=create;
 return env;
}

const fixture=`
const session={user:{id:'${ADMIN_UID}',email:'${ADMIN}'},access_token:'admin-token'};
const done=data=>({data,error:null});
const builder=table=>{const spec={eq:[],order:[]};
 const q={select:()=>q,eq:(c,v)=>{spec.eq.push([c,v]);return q;},order:(c,o)=>{spec.order.push([c,o?.ascending]);return q;},
  limit:n=>{spec.limit=n;return q;},range:(a,b)=>{spec.range=[a,b];return q;},
  then:(ok,err)=>window.__table(table,spec).then(ok,err)};return q;};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{},signOut:async()=>({})},
 from:builder,
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{const q={then:(ok,err)=>window.__rpc(name,args||{}).then(ok,err)};q.order=()=>q;q.range=async()=>{const r=await window.__rpc(name,args||{});return {data:Array.isArray(r.data)?r.data:[],error:r.error};};return q;},
 functions:{invoke:async(name,opts)=>{const r=await window.__invoke(name,opts.body);
  if(r.status>=400)return {data:null,error:{message:'function error',context:{json:async()=>r.body}}};return {data:r.body,error:null};}},
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 db=new PGlite();await bootstrap(db);
 await seedAccount(db,ADMIN);
 await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${ADMIN_UID}');
  insert into delivery_provinces(id,name) values('${id(1)}','دمشق');`);
 const env=await loadEdgeFunction();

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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:1000}});
  const errors=[];
  await context.route('**/*',r=>{const u=r.request().url();
   if(u.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
   if(u.endsWith('/api/training')){const b=r.request().postDataJSON();return r.fulfill({json:b.action==='team-directory'?{accounts:[],teams:[]}:b.action==='users'?{users:[]}:{}});}
   return u.startsWith(origin)?r.continue():r.abort();});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const admin=tokens.get('admin-token');
  await page.exposeFunction('__rpc',(name,args)=>callRpc(name,args,admin));
  await page.exposeFunction('__table',(table,spec)=>readTable(table,spec,admin));
  const invocations=[];
  await page.exposeFunction('__invoke',async(name,body)=>{
   assert.ok(['staff-create','staff-recover-access','staff-change-phone'].includes(name));invocations.push(body);
   const response=await (name==='staff-create'?edgeHandler:name==='staff-change-phone'?phoneHandler:recoverHandler)(new Request('https://example.supabase.co/functions/v1/'+name,{method:'POST',
    headers:{origin:env.APP_ORIGIN,authorization:'Bearer admin-token','content-type':'application/json'},body:JSON.stringify(body)}));
   return {status:response.status,body:await response.json()};
  });
  const sql=async(q,a)=>exclusive(async()=>{await db.exec('reset role');return (await db.query(q,a)).rows;});
  await page.goto(origin+'/console#staff');
  const sheet=page.locator('#sheet');
  // The staff e2e failed (TimeoutError in openCreate): a new sales account now hands over with the marketer app
  // invitation (marketer-app-links.js) instead of closing the sheet, so the journey closes it before the next account.
  const openCreate=async()=>{
   if(await sheet.locator('[data-mk-invite]').count()){await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});}
   await page.locator('[data-action="edit"][data-value="staff"]').first().click();await sheet.locator('#editor').waitFor();};
  const create=async fields=>{
   await openCreate();const form=sheet.locator('#editor');
   await form.locator('[name=role]').selectOption(fields.role);
   await form.locator('[name=name]').fill(fields.name);await form.locator('[name=phone]').fill(fields.phone);await form.locator('[name=password]').fill(fields.password||'Journey#2026');
   for(const [k,v] of Object.entries(fields.rest||{})){const el=form.locator('[name='+k+']');if(await el.count())await el.first().fill?.(String(v)).catch(()=>{});}
   return form;
  };
  const submit=async()=>{await sheet.locator('#editor [type=submit]').click();};
  const pick=(form,name,value)=>form.locator('[name='+name+']').selectOption(value);

  // 1) Without limits the supervisor form says so, and the server refuses a margin.
  await openCreate();
  await sheet.locator('#editor [name=role]').selectOption('supervisor');
  assert.match(await sheet.locator('#editor').textContent(),/حدّد حدود ربح المشرفة في قواعد النظام قبل إنشاء الحساب/,'the form tells the administrator to set the limits first');
  await sheet.getByRole('button',{name:'رجوع'}).first().click();
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  await sheet.locator('#editor').waitFor({state:'hidden'});

  // 2) Set the limits (settings page).
  await page.goto(origin+'/console#settings');
  await page.locator('[data-action="edit"][data-value="limits"]').first().click();
  const limits=sheet.locator('#editor');await limits.locator('[name=min]').fill('5');await limits.locator('[name=max]').fill('15');await submit();
  await limits.waitFor({state:'hidden'});
  assert.equal((await sql('select supervisor_min::int a,supervisor_max::int b from commerce_settings'))[0].b,15);

  // 3) Sales manager.
  await page.goto(origin+'/console#staff');
  let form=await create({role:'manager',name:'مديرة مبيعات',phone:'0911000001'});await submit();await form.waitFor({state:'hidden'});
  // The new account hands over with the marketer app invitation: its sign-in number, and the password sent separately.
  const handover=sheet.locator('[data-mk-invite][data-mk-kind="account"]');await handover.waitFor();
  const handoverText=await handover.locator('[data-mk-message]').inputValue();
  assert.ok(handoverText.includes('0911000001')&&handoverText.includes('رسالة منفصلة')&&!handoverText.includes('Journey#2026'),'the handover names the number, never the password');
  let accounts=await sql("select role,name,phone from naturecare_private.staff_accounts order by phone");
  assert.deepEqual(accounts.map(a=>a.role),['manager'],'the manager account exists');
  assert.equal((await sql("select email from auth.users where raw_app_meta_data->>'sales_role'='manager'"))[0].email,'0911000001@sales.naturecare.local');

  // 4) Team supervisor: the team is created together with the supervisor account.
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('supervisor');
  await form.locator('[name=name]').fill('مشرفة الفريق');await form.locator('[name=phone]').fill('0911000002');await form.locator('[name=password]').fill('Journey#2026');
  await pick(form,'province_id',id(1));
  await form.locator('[name=team_name]').fill('فريق الاختبار');await form.locator('[name=team_code]').fill('TEAM2026');
  const managerId=(await sql("select id from auth.users where email='0911000001@sales.naturecare.local'"))[0].id;
  const line=await callRpc('admin_leader_assignment_save',{p_id:id(8181),p_data:{manager_auth_id:managerId,holder:'manager',code:'TEST1234'}},admin);
  assert.equal(line.data?.code,'TEST1234',JSON.stringify(line));
  const referral=form.locator('[name=referral_code]');
  assert.equal(await referral.evaluate(el=>el.required),true);
  await referral.fill('WRONG111');
  await form.locator('#referral-result').getByText(/غير صحيح/).waitFor();
  await referral.fill('test١٢٣٤');
  await form.locator('#referral-result').getByText(/صاحبة الرمز/).waitFor();
  await form.locator('[name=margin]').fill('10');
  await submit();await form.waitFor({state:'hidden'});
  const team=(await sql("select t.id,t.name,t.join_code,t.default_margin::numeric m,t.manager_id,t.supervisor_auth_id,t.active from sales_teams t"))[0];
  assert.deepEqual([team.name,team.join_code,Number(team.m),team.active],['فريق الاختبار','TEAM2026',10,true]);
  assert.equal(team.manager_id,(await sql("select id from auth.users where email='0911000001@sales.naturecare.local'"))[0].id,'the team belongs to the manager');
  assert.equal(team.supervisor_auth_id,(await sql("select id from auth.users where email='0911000002@sales.naturecare.local'"))[0].id,'the supervisor leads the team');

  // 5) Marketer in that team.
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('marketer');
  await form.locator('[name=name]').fill('مسوّقة الاختبار');await form.locator('[name=phone]').fill('0911000003');await form.locator('[name=password]').fill('Journey#2026');
  await pick(form,'province_id',id(1));
  const teamOptions=await form.locator('[name=team_id] option').allTextContents();
  assert.ok(teamOptions.includes('فريق الاختبار'),'the new team is offered to the marketer: '+teamOptions.join('|'));
  await form.locator('[name=team_id]').selectOption({label:'فريق الاختبار'});
  await submit();await form.waitFor({state:'hidden'});
  const member=(await sql("select m.id,m.status,m.team_id,m.name from marketer_memberships m join auth.users u on u.id=m.auth_user_id where u.email='0911000003@sales.naturecare.local'"))[0];
  assert.deepEqual([member.status,member.team_id],['pending',team.id],'she waits for her supervisor');

  // 6) The supervisor approves her; she then reads her profile and the catalogue.
  const supervisorUid=team.supervisor_auth_id,marketerUid=(await sql("select id from auth.users where email='0911000003@sales.naturecare.local'"))[0].id;
  await sql("insert into auth.sessions(id,user_id) values($1,$1) on conflict do nothing",[supervisorUid]);await sql("insert into auth.sessions(id,user_id) values($1,$1) on conflict do nothing",[marketerUid]);
  // These sessions stand for sign-ins that already passed the marketer OTP step.
  await sql("insert into naturecare_private.otp_verified_sessions(session_id,user_id) values($1,$1),($2,$2) on conflict do nothing",[supervisorUid,marketerUid]);
  const asSupervisor={email:'0911000002@sales.naturecare.local',uid:supervisorUid},asMarketer={email:'0911000003@sales.naturecare.local',uid:marketerUid};
  const before=await callRpc('staff_my_profile',{},asMarketer);assert.equal(before.data.membership,'pending');
  const approved=await callRpc('commerce_decide_member',{p_member:member.id,p_approve:true},asSupervisor);assert.equal(approved.error,null,approved.error?.message);
  const profile=await callRpc('staff_my_profile',{},asMarketer);
  assert.deepEqual([profile.data.role,profile.data.membership,profile.data.team],['marketer','approved','فريق الاختبار']);
  const catalog=await callRpc('commerce_catalog',{},asMarketer);assert.equal(catalog.error,null,catalog.error?.message);

  // 6b) Mistakes are explained, never leave a half-made account, and the same form can be corrected and sent again.
  const users=async()=>Number((await sql('select count(*)::int c from auth.users'))[0].c);
  const formError=async()=>{await page.waitForFunction(()=>document.querySelector('#form-error')?.textContent.trim());return sheet.locator('#form-error').textContent();};
  const leave=async()=>{await sheet.getByRole('button',{name:'رجوع'}).first().click();await page.locator('#confirm [data-action="confirm-yes"]').click();await sheet.locator('#editor').waitFor({state:'hidden'});};
  const baseline=await users();
  // a phone number that already belongs to an account
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('marketer');await form.locator('[name=name]').fill('رقم مكرر');
  await form.locator('[name=phone]').fill('0911000003');await form.locator('[name=password]').fill('Journey#2026');await pick(form,'province_id',id(1));
  await submit();
  assert.match(await formError(),/رقم الموبايل مستخدم في حساب آخر/);assert.equal(await users(),baseline,'a duplicate phone creates no account');
  await leave();
  // a team code that another team already uses
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('supervisor');await form.locator('[name=name]').fill('مشرفة ثانية');
  await form.locator('[name=phone]').fill('0911000004');await form.locator('[name=password]').fill('Journey#2026');await pick(form,'province_id',id(1));
  await form.locator('[name=team_name]').fill('فريق ثان');await form.locator('[name=team_code]').fill('team2026');
  await form.locator('[name=referral_code]').fill('TEST1234');
  await form.locator('#referral-result').getByText(/صاحبة الرمز/).waitFor();
  await form.locator('[name=margin]').fill('8');
  await submit();
  const duplicateCode=await formError();
  assert.match(duplicateCode,/كود الفريق|تكرار/,'the message points at the team code: '+duplicateCode);
  assert.equal(await users(),baseline,'a rejected team code leaves no orphan account');
  assert.equal(Number((await sql('select count(*)::int c from sales_teams'))[0].c),1,'and no second team');
  await form.locator('[name=team_code]').fill('SECOND2026');
  await submit();await form.waitFor({state:'hidden'});
  assert.equal(Number((await sql('select count(*)::int c from sales_teams'))[0].c),2,'the corrected form creates the second team');
  assert.equal((await sql("select join_code from sales_teams where name='فريق ثان'"))[0].join_code,'SECOND2026');

  // 6c) A marketer created without a team is placed afterwards from the staff list.
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('marketer');await form.locator('[name=name]').fill('مسوّقة بلا فريق');
  await form.locator('[name=phone]').fill('0911000005');await form.locator('[name=password]').fill('Journey#2026');await pick(form,'province_id',id(1));
  await submit();await form.waitFor({state:'hidden'});
  assert.equal(Number((await sql("select count(*)::int c from marketer_memberships m join auth.users u on u.id=m.auth_user_id where u.email='0911000005@sales.naturecare.local'"))[0].c),0,'no team, so no membership yet');
  await page.getByRole('tab',{name:/المسوّقات/}).click();
  await page.locator('#page tbody tr',{hasText:'مسوّقة بلا فريق'}).waitFor();
  const placeButton=page.locator('#page tbody tr',{hasText:'مسوّقة بلا فريق'}).locator('[data-action="edit"][data-value^="staff-team:"]');
  await placeButton.click();form=sheet.locator('#editor');
  await form.locator('[name=team_id]').selectOption({label:'فريق ثان'});
  await submit();await form.waitFor({state:'hidden'});
  assert.equal((await sql("select m.status from marketer_memberships m join auth.users u on u.id=m.auth_user_id where u.email='0911000005@sales.naturecare.local'"))[0].status,'pending');

  // 6d) The pages show what was created.
  const tabText=async(tab,name)=>{await page.getByRole('tab',{name:tab}).click();await page.locator('#page tbody tr,#page [data-user-row]',{hasText:name}).first().waitFor();return page.locator('main').innerText();};
  let staffText=await tabText(/المسوّقات/,'مسوّقة الاختبار');
  for(const name of ['مسوّقة الاختبار','مسوّقة بلا فريق','TEAM2026','SECOND2026'])assert.ok(staffText.includes(name),'the marketers list shows '+name);
  staffText=await tabText(/المشرفات/,'مشرفة الفريق');
  for(const name of ['مشرفة الفريق','مشرفة ثانية','0911000002'])assert.ok(staffText.includes(name),'the supervisors list shows '+name);
  staffText=await tabText(/مديرات المبيعات/,'مديرة مبيعات');
  assert.ok(staffText.includes('0911000001'),'the managers list shows the phone');
  await page.goto(origin+'/console#teams');
  await page.getByText('فريق الاختبار').first().waitFor();
  await page.getByText('TEAM2026').first().waitFor();
  const teamsText=await page.locator('main').innerText();
  assert.ok(teamsText.includes('TEAM2026')&&teamsText.includes('فريق ثان'),'the teams page shows both teams and their codes');
  assert.ok(teamsText.includes('مشرفة الفريق')&&teamsText.includes('مديرة مبيعات'),'each team row names its supervisor and sales manager');
  const supervisorFilter=page.locator('[data-teams-filter="supervisor"]');
  await supervisorFilter.locator('option',{hasText:'مشرفة ثانية'}).waitFor({state:'attached'});
  await supervisorFilter.selectOption({label:'مشرفة ثانية (1)'});
  await page.locator('#page .teams-table tbody tr',{hasText:'فريق ثان'}).waitFor();
  await page.locator('#page .teams-table tbody tr',{hasText:'TEAM2026'}).waitFor({state:'detached'});
  assert.equal(await page.locator('#page .teams-table tbody tr').count(),1,'the supervisor filter runs on the server');

  // 6d') Access recovery from the console: reason required, a one-time password shown once, nothing stored.
  await page.goto(origin+'/console#staff');
  await page.getByRole('tab',{name:/المسوّقات/}).click();
  const row=page.locator('#page tbody tr',{hasText:'مسوّقة الاختبار'}).first();
  await row.waitFor();await row.locator('[data-action="user-details"]').first().click();
  await sheet.locator('[data-action="staff-recover"]').click();
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  await page.locator('#prompt-error').getByText('المطلوب سبب الاستعادة').waitFor();
  await page.locator('#prompt-note').fill('فقدت الهاتف، طلب عبر المشرفة');
  await page.locator('#confirm [data-action="confirm-yes"]').click();
  const shown=(await sheet.locator('.temp-password').innerText()).trim();
  assert.match(shown,/^[a-km-zA-HJ-NP-Z2-9]{4}-[a-km-zA-HJ-NP-Z2-9]{4}-[a-km-zA-HJ-NP-Z2-9]{4}$/);
  const rec=(await sql("select r.outcome,r.reason,a.phone from naturecare_private.access_recoveries r join naturecare_private.staff_accounts a on a.user_id=r.user_id"))[0];
  assert.deepEqual(rec,{outcome:'issued',reason:'فقدت الهاتف، طلب عبر المشرفة',phone:'0911000003'});
  assert.ok(!JSON.stringify(await sql('select * from naturecare_private.access_recoveries')).includes(shown),'the temporary password is not stored');
  await sheet.locator('[data-action="close"]').last().click();

  // 6e) If Auth ever creates a user whose activation does not happen, the function removes that user instead of
  // leaving an account without a role that would block the phone number.
  globalThis.__authMode='insert-only';
  const before6e=await users();
  await page.goto(origin+'/console#staff');
  await openCreate();form=sheet.locator('#editor');
  await form.locator('[name=role]').selectOption('marketer');await form.locator('[name=name]').fill('تفعيل غائب');
  await form.locator('[name=phone]').fill('0911000009');await form.locator('[name=password]').fill('Journey#2026');await pick(form,'province_id',id(1));
  await submit();
  assert.match(await formError(),/تعذر التحقق من تفعيل الحساب/);
  assert.equal(await users(),before6e,'the user without activation was removed');
  globalThis.__authMode='';
  await submit();await form.waitFor({state:'hidden'});
  assert.equal(Number((await sql("select count(*)::int c from naturecare_private.staff_accounts where phone='0911000009'"))[0].c),1,'the same form succeeds once activation works');

  // Edit the manager from the mobile console. Only Auth and the network are simulated.
  await page.setViewportSize({width:360,height:800});
  await tabText(/مديرات المبيعات/,'مديرة مبيعات');
  await page.locator('#page [data-user-row]',{hasText:'0911000001'}).first().locator('[data-action="user-details"]').click();
  await sheet.getByText('TEST1234',{exact:true}).waitFor();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  await sheet.getByRole('button',{name:'نسخ الرمز'}).click();
  await sheet.getByText('نُسخ رمز الإحالة.').waitFor();
  assert.equal(await page.evaluate(()=>window.copied),'TEST1234');
  await sheet.getByRole('button',{name:'تعديل الرمز'}).click();
  await sheet.locator('[name=code]').fill('rose٢٣٤٥');
  await submit();
  await sheet.getByText('ROSE2345',{exact:true}).waitFor();
  await sheet.getByText('حُفظ رمز الإحالة.').waitFor();
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  // On a phone the steps of the record stand behind «إجراءات أخرى» (console-record-bar.js).
  await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();
  await page.locator('#order-more').getByRole('button',{name:'تغيير رقم الموبايل'}).click();
  await sheet.locator('[name=phone]').fill('+٩٦٣ ٩٣٣-٠٠٠١٢٣');
  await sheet.locator('[name=confirm]').fill('0933000124');
  // Said under the field that is wrong, no longer at the end of the form.
  await submit();await sheet.locator('.field:has([name=confirm]) .field-error',{hasText:'غير متطابقين'}).waitFor();
  await sheet.locator('[name=confirm]').fill('0933000123');
  await submit();await sheet.getByText('0933000123',{exact:true}).first().waitFor();
  await sheet.getByText('تغيّر رقم الدخول بنجاح.').waitFor();
  assert.equal((await sql('select email from auth.users where id=$1',[team.manager_id]))[0].email,'0933000123@sales.naturecare.local');
  assert.equal((await sql('select manager_id from sales_teams where id=$1',[team.id]))[0].manager_id,team.manager_id);

  // 7) The browser sent exactly what the function expects, and no page error was raised.
  assert.deepEqual(invocations.map(i=>i.role).slice(0,3),['manager','supervisor','marketer']);
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  assert.ok(diagnostics.events.some(e=>e.operation==='staff-create'&&e.error_code==='HTTP_503'),'failed activation is automatically reported without external traffic');
  console.log('Staff flow passed: limits, manager, supervisor with team, marketer, approval.');
 }finally{diagnostics.restore();await browser?.close();server.close();await db.close();}
})().catch(e=>{console.error(e);process.exit(1);});
