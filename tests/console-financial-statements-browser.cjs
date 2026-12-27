const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {launchChromium}=require('./browser-launch.cjs');

const fixture=`
const session={user:{id:'finance-reader',email:'qa@example.test'},access_token:'fixture'};
const people=[{id:'one',person_type:'user',name:'مسوّقة دمشق',phone:'0911000012',role:'marketer',team:'الياسمين'},
 {id:'two',person_type:'user',name:'المشرفة الثانية',role:'supervisor'}];
const cursor={at:'2026-12-09T22:42:19Z',key:'l0001'};
const current={at:cursor.at,book:'wallet',entry_key:cursor.key,kind:'withdrawal',amount:-6000,before:11000,balance_after:5000,
 currency:'ل.س',actor:'موظفة الحسابات',reason:'<b>طلب قبض</b>',detail:{request_no:27,status:'pending'},ref_id:'w-one'};
const older={...current,kind:'new_financial_kind',entry_key:'l0000',amount:11000,before:0,balance_after:11000,reason:null,detail:null};
const reservation={...current,kind:'telecom',flow:'reservation',actor:null,reason:null,ref_id:'internal-uuid',
 detail:{state:'معلّقة',title:'تعبئة سيريتل كاش',face:5000,price:6000,ref:'#847',phone:'09••••1212',movement:'حجز'}};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({})},
 rpc:(name,args={})=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'staff',perms:['console:financial-statements:read']});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='console_section_data')return answer({});
  if(name==='admin_financial_people'){
   if(window.malformedPeople){
    window.malformedPeople=false;
    return answer([]);
   }
   if(window.holdPeople)return new Promise(resolve=>window.releasePeople=()=>resolve({data:{rows:people,has_more:false},error:null}));
   return answer({rows:args.p_search?people.filter(p=>[p.name,p.phone,p.team].some(value=>value?.includes(args.p_search))):people,has_more:false});
  }
  if(name==='admin_financial_statement'){
   const person=people.find(p=>p.id===args.p_id);
   const payload={person,summaries:[{book:'wallet',currency:'ل.س',opening:0,closing:5000,total_in:11000,total_out:6000}],
    kinds:['withdrawal','new_financial_kind','telecom'],next:cursor,has_more:!args.p_cursor_key&&!args.p_flow,
    rows:person.id==='two'?[]:args.p_kind==='telecom'?[reservation]:args.p_cursor_key?[older]:[current]};
   if(window.holdOne&&args.p_id==='one')return new Promise(resolve=>window.releaseOne=()=>resolve({data:payload,error:null}));
   return answer(payload);
  }
  if(name==='admin_financial_statement_export'){
   if(window.exportFailure)return Promise.resolve({data:null,error:{message:'تعذّر تجهيز الكشف. أعد المحاولة.'}});
   const payload={person:people.find(p=>p.id===args.p_id),issued_at:'2026-12-10T22:42:19Z',total:122,
    filters:{book:args.p_book,from:args.p_from,to:args.p_to,flow:args.p_flow,kind:args.p_kind},
    summaries:[{book:'wallet',currency:'ل.س',opening:0,closing:5000,total_in:11000,total_out:6000}],
    rows:Array.from({length:122},(_,i)=>({...current,entry_key:'export-'+i,reason:'حركة اختبار '+(i+1)+' · <b>نص حرفي</b>'}))};
   if(window.holdExport)return new Promise(resolve=>window.releaseExport=()=>resolve({data:payload,error:null}));
   return answer(payload);
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{
   const bytes=await fs.readFile(file);
   res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':
    file.endsWith('.ttf')?'font/ttf':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');
   res.end(bytes);
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await launchChromium();
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900},timezoneId:'America/New_York'});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?
   r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#financial-statements');
  const workspace=page.locator('main');
  const row=workspace.locator('[data-finance-row]');
  // Theme and viewport changes repaint the workspace. Observe the current attached row after that paint,
  // rather than sampling getComputedStyle on a row detached between locator resolution and evaluation.
  const waitForTableRow=()=>page.waitForFunction(()=>{
   const current=document.querySelector('main [data-finance-row]');
   return !!current && current.isConnected && getComputedStyle(current).display==='table-row';
  });
  const request=async name=>page.evaluate(n=>window.calls.filter(([rpc])=>rpc===n).at(-1)?.[1],name);

  await workspace.getByRole('heading',{name:'سجل الحركات المالية'}).waitFor();
  const search=workspace.locator('[data-finance-search]');
  assert.equal(await workspace.locator('.finance-person').count(),0);
  assert.equal(await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_financial_people').length),0);
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_financial_people').length),0);
  await search.getByRole('searchbox').fill('دمشق');
  assert.equal(await workspace.locator('.finance-person').count(),0);
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  await workspace.getByRole('button',{name:/مسوّقة دمشق/}).click();
  await row.waitFor();
  assert.match(await row.textContent(),/01:42|٠١:٤٢/);
  assert.match(await row.textContent(),/6,000.*11,000.*5,000/s);
  assert.equal(await row.locator('.finance-row-number').textContent(),'1');
  // What comes in and what goes out have the colours of the palette, not the colour of the text.
  assert.equal(new Set(await row.locator('.finance-in,.finance-out,.finance-row-number').evaluateAll(cells=>cells.map(c=>getComputedStyle(c).color))).size,3);
  assert.match(await row.locator('.finance-description').textContent(),/السبب: <b>طلب قبض<\/b>.*المنفّذ: موظفة الحسابات/s);
  assert.equal(await row.locator('.finance-description b').count(),0);
  assert.equal(await row.locator('.finance-reference').textContent(),'طلب قبض #27');
  await row.locator('summary').click();
  assert.equal(await row.locator('details dd b').count(),0);
  assert.match(await row.locator('details').textContent(),/<b>طلب قبض<\/b>/);
  // Export starts from the complete server snapshot, not the visible or next page.
  const downloadWait=page.waitForEvent('download',{timeout:10000});
  downloadWait.catch(()=>{});
  await workspace.getByRole('button',{name:'تصدير Excel',exact:true}).click();
  const download=await downloadWait.catch(async e=>{throw Error(e.message+' EXPORT: '+await workspace.locator('.finance-export').innerText()+' ERRORS: '+JSON.stringify(errors));});
  assert.match(download.suggestedFilename(),/NatureCare-كشف-.*\.xlsx/);
  const Excel=require('exceljs'),book=new Excel.Workbook();
  await book.xlsx.readFile(await download.path());
  assert.equal(book.getWorksheet('الحركات').rowCount,129);
  assert.match(book.getWorksheet('الحركات').getCell('D129').value,/حركة اختبار 122/);
  assert.equal((await request('admin_financial_statement_export')).p_id,'one');
  assert.equal((await request('admin_financial_statement_export')).p_book,null);
  const popupWait=page.waitForEvent('popup');
  await workspace.getByRole('button',{name:'تصدير PDF / طباعة',exact:true}).click();
  const popup=await popupWait;
  await popup.bringToFront();
  await popup.locator('[data-print]').waitFor();
  assert.equal(await popup.locator('table.movements tbody tr').count(),122);
  assert.equal(await popup.locator('table.movements b').count(),0);
  assert.match(await popup.locator('body').textContent(),/حركة اختبار 122/);
  assert.equal(await popup.evaluate(()=>window.opener),null);
  await workspace.locator('.finance-export [role="status"]').filter({hasText:'يلزم اختيار'}).waitFor({timeout:10000}).catch(async e=>{throw Error(e.message+' EXPORT: '+await workspace.locator('.finance-export').innerText()+' FONTS: '+JSON.stringify(await popup.evaluate(()=>({status:document.fonts.status,base:document.baseURI,fonts:[...document.fonts].map(f=>({status:f.status,family:f.family}))})))+' ERRORS: '+JSON.stringify(errors));});
  await popup.emulateMedia({media:'print'});
  assert.equal(await popup.locator('.toolbar').isVisible(),false);
  const pdf=await popup.pdf({preferCSSPageSize:true,printBackground:true});
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  await fs.mkdir('artifacts/financial-export',{recursive:true});
  await fs.writeFile('artifacts/financial-export/statement-test.pdf',pdf);
  await popup.close();
  await page.evaluate(()=>{window.exportFailure=true;});
  await workspace.getByRole('button',{name:'تصدير Excel',exact:true}).click();
  await workspace.locator('.finance-export [role="alert"]').waitFor();
  assert.equal(await workspace.getByRole('button',{name:'تصدير Excel',exact:true}).isEnabled(),true);
  await page.evaluate(()=>{window.exportFailure=false;window.holdExport=true;});
  await workspace.getByRole('button',{name:'تصدير Excel',exact:true}).click();
  await page.waitForFunction(()=>!!window.releaseExport);
  assert.equal(await workspace.getByRole('button',{name:'تصدير Excel',exact:true}).isDisabled(),true);
  let staleDownloads=0;
  const staleDownload=()=>staleDownloads++;
  page.on('download',staleDownload);
  await workspace.getByRole('button',{name:'تحديث الكشف',exact:true}).click();
  await page.evaluate(()=>{window.releaseExport();window.holdExport=false;});
  await row.waitFor();
  assert.equal(staleDownloads,0);
  page.off('download',staleDownload);
  await workspace.getByRole('navigation',{name:'صفحات الحركات'}).getByRole('button',{name:'التالية'}).click();
  await row.getByText('new_financial_kind',{exact:true}).waitFor();
  assert.equal((await request('admin_financial_statement')).p_cursor_key,'l0001');
  assert.equal(await row.locator('.finance-row-number').textContent(),'2');
  await workspace.getByRole('navigation',{name:'صفحات الحركات'}).getByRole('button',{name:'السابقة'}).click();
  await row.getByText('حجز طلب قبض',{exact:false}).waitFor();

  const filters=workspace.locator('[data-finance-filters]');
  await filters.locator('[name=kind]').selectOption({label:'خدمات الاتصالات'});
  await filters.locator('[name=flow]').selectOption('reservation');
  await filters.getByRole('button',{name:'عرض',exact:true}).click();
  await row.getByText('تعبئة سيريتل كاش',{exact:true}).waitFor();
  assert.equal((await request('admin_financial_statement')).p_kind,'telecom');
  assert.equal(await row.locator('.finance-out').textContent(),'—');
  assert.equal(await row.locator('.finance-in').textContent(),'—');
  assert.equal(await row.locator('.finance-reference').textContent(),'#847');
  await row.locator('summary').click();
  assert.match(await row.locator('details').innerText(),/09••••1212/);
  assert.ok(!(await row.innerText()).includes('internal-uuid'));
  await filters.locator('[name=kind]').selectOption('');
  await filters.locator('[name=from]').fill('2026-12-10');
  await filters.locator('[name=to]').fill('2026-12-10');
  await filters.locator('[name=flow]').selectOption('out');
  await filters.getByRole('button',{name:'عرض',exact:true}).click();
  await workspace.getByText('الرصيد في نهاية الفترة',{exact:true}).waitFor();
  const args=await request('admin_financial_statement');
  assert.equal(args.p_from,'2026-12-10');
  assert.equal(args.p_to,'2026-12-10');
  assert.equal(args.p_flow,'out');
  assert.equal(args.p_cursor_key,null);

  await page.setViewportSize({width:375,height:812});
  // On a phone a movement is a card with its balance: there is no wide table to swipe (finding 13).
  await workspace.locator('details[data-finance-row]').waitFor();
  assert.equal(await workspace.locator('.finance-movement-scroll').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  for(const viewport of [{width:375,height:812},{width:740,height:410},{width:1280,height:900}]){
   await page.setViewportSize(viewport);
   await page.emulateMedia({reducedMotion:'reduce',colorScheme:'dark'});
   await page.evaluate(()=>document.documentElement.dataset.type='large');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(viewport.width>760){await waitForTableRow();assert.equal(await row.locator('.finance-row-number').textContent(),'1');}
   else await workspace.locator('details[data-finance-row]').waitFor();
  }
  if(process.env.FINANCIAL_SCREENSHOT) await page.screenshot({path:process.env.FINANCIAL_SCREENSHOT,fullPage:true});
  await search.getByRole('searchbox').fill('ة');
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  await workspace.getByRole('button',{name:/المشرفة الثانية/}).waitFor();
  await page.evaluate(()=>{window.holdOne=true;});
  await workspace.getByRole('button',{name:/مسوّقة دمشق/}).click();
  await workspace.getByRole('button',{name:/المشرفة الثانية/}).click();
  await workspace.getByRole('heading',{name:'المشرفة الثانية'}).waitFor();
  await page.evaluate(()=>window.releaseOne());
  await workspace.getByRole('heading',{name:'لا حركات بعد'}).waitFor();
  assert.equal(await row.count(),0);

  await page.evaluate(()=>{window.malformedPeople=true;});
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  await workspace.getByRole('alert').getByText('تعذّر قراءة قائمة المستخدمين.',{exact:false}).waitFor();
  await workspace.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
  await workspace.getByRole('button',{name:/المشرفة الثانية/}).waitFor();
  await search.getByRole('searchbox').fill('٠٩١١٠٠٠٠١٢');
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  await workspace.getByRole('button',{name:/مسوّقة دمشق/}).waitFor();
  assert.equal((await request('admin_financial_people')).p_search,'0911000012');
  assert.equal(await workspace.getByRole('button',{name:/المشرفة الثانية/}).count(),0);
  // Editing or clearing a search removes results immediately and invalidates late responses.
  await page.evaluate(()=>{window.holdPeople=true;});
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  await page.waitForFunction(()=>!!window.releasePeople);
  await search.getByRole('searchbox').fill('');
  await page.evaluate(()=>window.releasePeople());
  assert.equal(await workspace.locator('.finance-person').count(),0);
  const count=await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_financial_people').length);
  await search.getByRole('button',{name:'بحث',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.calls.filter(([name])=>name==='admin_financial_people').length),count);
  assert.deepEqual(errors,[]);
  console.log('Financial statements: full XLSX/PDF export, Arabic fonts, read-only access, failure/retry, stale export cancellation, selection, numbered responsive table and filters passed.');
 }finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
