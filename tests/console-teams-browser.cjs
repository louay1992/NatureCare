// Drives the real console teams page against a synthetic server: a list (not cards) loaded page by page, search and
// filters by supervisor, sales manager and deputy sent to the server, a team's details, editing it with the team form,
// and opening the team's marketers on the users page.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const S1=uuid(1),S2=uuid(2),M1=uuid(3),D1=uuid(4);
const names={[S1]:'سلمى',[S2]:'<i>ريم</i>',[M1]:'هدى',[D1]:'لينا'};
const teams=Array.from({length:120},(_,i)=>({id:uuid(100+i),team_no:i+1,name:'فريق '+String(i+1).padStart(3,'0'),code:'TEAM'+String(i+1).padStart(4,'0'),active:i!==4,margin:10,
  supervisor_id:i%2?S2:S1,manager_id:i%3?null:M1,deputy_id:i%5?null:D1,marketers:i*2,pending:i%7?0:1}))
  .map(t=>({...t,supervisor:names[t.supervisor_id],manager:t.manager_id&&names[t.manager_id],deputy:t.deputy_id&&names[t.deputy_id]}));
const leader=(v,f)=>!f||(f==='none'?!v:v===f);
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[{id:S1,name:'سلمى',teams:60},{id:S2,name:'<i>ريم</i>',teams:60}],managers:[{id:M1,name:'هدى',teams:40}],deputies:[{id:D1,name:'لينا',teams:24}]});
  if(name==='admin_team_directory'){
   const f=args.p_filters,q=(f.search||'').toLowerCase();
   const hits=teams.filter(t=>(!q||(t.name+' '+t.code+' '+t.team_no).toLowerCase().includes(q))&&leader(t.supervisor_id,f.supervisor)&&leader(t.manager_id,f.manager)&&leader(t.deputy_id,f.deputy)&&(f.status==='all'||t.active===(f.status==='active')));
   return answer({total:hits.length,offset:args.p_offset,limit:args.p_limit,rows:hits.slice(args.p_offset,args.p_offset+args.p_limit),summary:{teams:120,active:119,approved:900,pending:17}});
  }
  if(name==='admin_team_details'){const t=teams.find(x=>x.id===args.p_team);return answer({id:t.id,team_no:t.team_no,name:t.name,code:t.code,active:t.active,margin:10,
    supervisor:{id:t.supervisor_id,name:t.supervisor,phone:'0911000001'},manager:t.manager_id?{id:M1,name:'هدى',phone:'0911000003'}:null,deputy:t.deputy_id?{id:D1,name:'لينا',phone:'0911000004'}:null,
    members:{approved:t.marketers,pending:t.pending,suspended:0,rejected:0},product_margins:2,orders:{open:3,delivered:40,returned:1}});}
  if(name==='team_directory')return answer({accounts:[{id:S1,name:'سلمى',role:'supervisor'},{id:S2,name:'ريم',role:'supervisor'},{id:M1,name:'هدى',role:'manager'},{id:D1,name:'لينا',role:'deputy'}],
    teams:teams.map(t=>({id:t.id,name:t.name,join_code:t.code,active:t.active,default_margin:10,supervisor_id:t.supervisor_id,manager_id:t.manager_id,deputy_id:t.deputy_id}))});
  if(name==='save_sales_team'){const t=teams.find(x=>x.id===args.p_id);Object.assign(t,{name:args.p_data.name,deputy_id:args.p_data.deputy_id,deputy:names[args.p_data.deputy_id]||null});return answer(args.p_id);}
  if(name==='admin_user_directory')return answer({role:args.p_role,total:0,offset:0,limit:50,rows:[],counts:{}});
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
  await context.route('**/api/training',r=>r.fulfill({json:{accounts:[],teams:[],users:[]}}));
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),rows=page.locator('#page .teams-table tbody tr');
  const last=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_team_directory').map(c=>c[1].p_filters).pop());

  // 1) A list of 50 rows with number, name, code and the three leaders; no cards.
  await page.goto(origin+'/console#teams');
  await rows.filter({hasText:'TEAM0001'}).waitFor();
  assert.equal(await rows.count(),50);
  assert.equal(await page.locator('#page .team-card').count(),0,'lists, not cards');
  const first=await rows.first().textContent();
  for(const text of ['#1','فريق 001','TEAM0001','سلمى','هدى','لينا'])assert.ok(first.includes(text),text);
  assert.equal(await page.locator('#page tbody i').filter({hasText:'ريم'}).count(),0,'names are text, never markup');
  assert.ok((await page.locator('.pager').textContent()).includes('من 120'));
  await page.getByRole('button',{name:'التالي'}).click();
  await rows.filter({hasText:'TEAM0051'}).waitFor();
  assert.equal((await last()).search,'');assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_team_directory').pop()[1].p_offset),50);

  // Move back across a page boundary. Neither the record list nor the sheet loses its filters.
  await rows.first().locator('[data-action="team-details"]').first().click();
  await sheet.locator('.nc-sequence button').first().click();
  await sheet.getByText('TEAM0050',{exact:true}).waitFor();
  await sheet.locator('.nc-sequence button').last().click();
  await sheet.getByText('TEAM0051',{exact:true}).waitFor();
  await sheet.locator('[data-action="close"]').first().click();

  await rows.first().locator('[data-action="team-details"]').first().click();
  await sheet.getByRole('button',{name:'تعديل الفريق'}).click();
  await sheet.locator('#editor [name=name]').fill('فريق 051 معدّل');
  await sheet.locator('[data-save-next]').click();
  await sheet.getByText('TEAM0052',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='save_sales_team').length),1);
  await sheet.locator('[data-action="close"]').first().click();

  // 2) Filters go to the server and start again from the first page; they combine.
  await page.locator('[data-teams-filter="supervisor"]').selectOption({label:'<i>ريم</i> (60)'});
  await rows.filter({hasText:'TEAM0002'}).waitFor();
  let call=await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_team_directory').pop()[1]);
  assert.deepEqual([call.p_filters.supervisor,call.p_offset],['00000000-0000-4000-8000-000000000002',0]);
  await page.locator('[data-teams-filter="manager"]').selectOption({label:'هدى (40)'});
  await rows.filter({hasText:'TEAM0004'}).waitFor();
  await page.locator('[data-teams-filter="deputy"]').selectOption({label:'لينا (24)'});
  await page.waitForFunction(()=>document.querySelectorAll('#page .teams-table tbody tr').length===4);
  call=(await last());
  assert.deepEqual([call.supervisor,call.manager,call.deputy].map(v=>v.slice(-1)),['2','3','4']);
  assert.deepEqual((await rows.allTextContents()).map(t=>t.match(/TEAM\d+/)[0]),['TEAM0016','TEAM0046','TEAM0076','TEAM0106'],'supervisor ريم, manager هدى and deputy لينا together');
  // Save a named view, change the filters, then reapply the view in one click.
  await page.locator('.nc-save-view').click();
  await page.locator('.nc-view-dialog input[name=title]').fill('فرق الشام <b>');
  await page.locator('.nc-view-dialog button[type=submit]').click();
  await page.locator('[data-teams-filter="deputy"]').selectOption('none');
  await page.waitForFunction(()=>![...document.querySelectorAll('#page .teams-table tbody tr')].some(r=>r.textContent.includes('لينا')));
  assert.equal((await last()).deputy,'none','teams with no deputy');
  for(const f of ['supervisor','manager','deputy'])await page.locator(`[data-teams-filter="${f}"]`).selectOption('');
  await page.locator('[data-teams-search]').fill('TEAM0107');
  await page.waitForFunction(()=>document.querySelectorAll('#page .teams-table tbody tr').length===1);
  assert.equal((await last()).search,'TEAM0107');
  assert.equal(await page.locator('[data-teams-search]').evaluate(el=>el===document.activeElement),true,'typing keeps focus');

  await page.locator('.nc-view-open').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .teams-table tbody tr').length===4);
  assert.equal(await page.locator('.nc-view-open b').count(),0);
  await page.locator('.filter-chips').getByRole('button',{name:'مسح الفلاتر'}).click();
  await page.locator('[data-teams-search]').fill('TEAM0107');
  await page.waitForFunction(()=>document.querySelectorAll('#page .teams-table tbody tr').length===1);
  // 3) Details, then edit with the team form.
  await rows.first().locator('[data-action="team-details"]').first().click();
  await sheet.getByText('0911000001').waitFor();
  const details=await sheet.textContent();
  for(const text of ['#107','TEAM0107','مسلّمة 40','نسب منتجات خاصة'])assert.ok(details.includes(text),text);
  await sheet.getByRole('button',{name:'تعديل الفريق'}).click();
  const form=sheet.locator('#editor');
  await form.locator('[name=name]').waitFor();
  assert.equal(await form.locator('[name=join_code]').inputValue(),'TEAM0107');
  await form.locator('[name=name]').fill('فريق النجوم');
  await form.locator('[name=deputy_id]').selectOption({label:'لينا'});
  await form.locator('button[type=submit]').click();await form.waitFor({state:'hidden'});
  const saved=await page.evaluate(()=>window.calls.filter(c=>c[0]==='save_sales_team').pop()[1]);
  assert.deepEqual([saved.p_id,saved.p_data.name,saved.p_data.deputy_id],['00000000-0000-4000-8000-000000000206','فريق النجوم','00000000-0000-4000-8000-000000000004']);
  await rows.filter({hasText:'فريق النجوم'}).waitFor();

  // 4) The team's marketers open on the users page, searched by the team code.
  await rows.first().locator('[data-action="team-details"]').first().click();
  await sheet.getByRole('button',{name:'مسوّقات الفريق'}).click();
  await page.locator('.nav-item[aria-current="page"][href="/console#staff"]').waitFor();
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_user_directory'&&c[1].p_role==='marketer'&&c[1].p_search==='TEAM0107'));
  assert.equal(await page.locator('[data-users-search]').inputValue(),'TEAM0107');
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
  console.log('Console teams passed: paged list, leader filters on the server, search, details, edit and team marketers.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
