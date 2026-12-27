// Exercise real views and actions against a synthetic RPC implementation on loopback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const fixture=`<!doctype html><html lang="ar" dir="rtl"><head><link rel="stylesheet" href="console.css"><link rel="stylesheet" href="console-telecom.css"></head><body><script type="module">
   import {createTelecom} from './console-telecom.js';
   window.log=[];window.ok=true;
   window.start=async (broker=false,pay=false,phone=false)=>{
    window.ctrl?.destroy();
    const data={owner:!broker,allow_payments:pay,allow_phone:phone,provider_id:'pid',providers:[{id:'pid',mode:'credit',name:'شركة الوسيط التجريبية',opening:0,enabled:true}],summary:{charges:105000,credits:0,due:55000,payments:50000,pending_credit:0},orders:[{key:'test-ui',phone:'••••••1234',service:'syriatel_cash',amount:100000,cost:105000,transfer_ref:'001201',full_name:'مريم أحمد العلي',balance_before:120000,balance_after:10000,status:'accept',transfer_no:123,price:110000,profit:5000,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}],orders_total:4,entries:[{id:'abc',kind:'payment',amount:50000,balance_before:105000,balance_after:55000,created_at:new Date().toISOString(),note:'دفعة اختبار'}],entries_total:1,members:[{id:'m1',name:'المراقب الأول',email:'example@example.test',revision:1,status:'active'}],tariffs:[{service:'mtn',amount:100000,provider_id:'pid',ready:false,enabled:true,step:1000,bps:500,cost:105000,price:110000,version:'v',expires_at:'2029-01-01T12:00:00Z'}],audit:[],audit_total:0};
    for(const [i,status] of ['wait','reject','refunded'].entries()){
     data.orders.push({...data.orders[0],key:'row-'+i,status,service:['mtn','mtn_cash','syriatel'][i],
       transfer_ref:status==='wait'?null:'00120'+(2+i),transfer_no:122-i,full_name:['عبير وليد محمود','ريم أحمد صالح','هدى خالد أحمد'][i],
       phone:'••••••45'+(21+i),profit:0,vendor_refunded:true});
    }
    if(!broker)Object.assign(data.orders[0],{cost_changed:true,vendor_quote:'105000',vendor_total:'107100.14',vendor_currency:'SYP',cost:107100.14,quoted_cost:105000,profit:2899.86});
    if(!broker)data.pricing={alias:'PRIMARY',funds:{warn:1000,reserve:100,balance:505.13,valid:true,low:true,devices:0,checked_at:new Date().toISOString(),revision:'limits1'},checked_at:new Date().toISOString(),live:false,
     catalog:{syriatel:{price:'0.007',min:10,max:5000},mtn:{price:'105',min:10,max:5000,currency:'SYP',face_per_unit:100}},
     rules:[{service:'mtn',fx:'1',bps:500,step:1000,enabled:true,quantities:[1000],version:'v1'}]};
    window.fixture=data;
    const backend={rpc:async(n,q)=>{window.log.push(q); if(!window.ok)throw Error('TELECOM_SCOPE');return n==='telecom_panel'?data:q.p_action==='reveal'?{phone:'0900001234'}:{ok:true,live:q.p_data?.live}},client:{functions:{invoke:async(n,q)=>{window.log.push(q);return {data:{ok:true}}}}}};
    window.ctrl=createTelecom({broker,backend,verifyOwner:async()=>true,onLogout:()=>{}});document.body.replaceChildren(ctrl.root);await ctrl.reload()
   }; await start();
   </script></body></html>`;
const sdk=`
 const session={user:{id:'user',email:'owner@example.test'},access_token:'fixture'};
 const answer=data=>Promise.resolve({data,error:null});
 window.supabase={createClient:()=>({
  auth:{getSession:()=>answer({session}),onAuthStateChange(){},stopAutoRefresh(){}},
  from:()=>{const q={then:(ok,err)=>answer([]).then(ok,err)};for(const k of ['select','order','limit','range','eq','in'])q[k]=()=>q;return q;},
  rpc:(name)=>{
   if(name==='my_access')return answer({role:'full',is_owner:!location.search,perms:[]});
   if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
   if(name==='owner_has_strong_session')return answer(true);
   if(name==='telecom_panel')return answer(window.ownerData);
   if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
   return answer([]);
  }
 })};
`;
const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.ttf':'font/ttf','.png':'image/png','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1').pathname;
 if(url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fixture);}
 if(url==='/vendor/supabase.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(sdk);}
 const file=url==='/vendor/exceljs.min.js'?require.resolve('exceljs/dist/exceljs.min.js'):path.join(__dirname,'..',url);
 const type=url.endsWith('.html')?'text/html; charset=utf-8':types[path.extname(file)];
 if(!type||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':type});res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const errors=[];
 for(const width of [1400,375,320]){
  const browser=await chromium.launch({headless:true,executablePath:process.env.NC_CHROMIUM||undefined});
  try{
   const p=await browser.newPage({viewport:{width,height:860},reducedMotion:width===320?'reduce':'no-preference',serviceWorkers:'block'});
   p.setDefaultTimeout(5000);
   p.on('pageerror',e=>errors.push(e.message));
   const shot=async name=>{if(process.env.NC_TC_SHOTS){await p.waitForTimeout(400);await p.screenshot({path:path.join(process.env.NC_TC_SHOTS,'tc-'+name+'-'+width+'.png'),fullPage:true});}};
   const act=k=>p.click('[data-tc="'+k+'"]'),tab=k=>p.click('[data-i="'+k+'"]'),submit=()=>p.click('[type=submit]');
   const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.goto('http://127.0.0.1:'+server.address().port);
   await p.waitForSelector('.tc-head');await fit();await shot('owner');
   assert.match(await p.innerText('.tc-funds'),/الرصيد منخفض/);
   if(width<760)await p.click('.tc-funds>summary');
   await act('limits');await p.fill('[name=warn]','١٠٠');await submit();
   assert.match(await p.innerText('dialog [role=alert]'),/أعلى من الاحتياطي/);
   await p.fill('[name=warn]','١٢٠٠٫٥');await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_data?.warn==='1200.5'&&x.p_data.reserve==='100'&&x.p_data.revision==='limits1')));
   if(width===1400){
    const [download]=await Promise.all([p.waitForEvent('download'),act('export')]);
    const Excel=require('exceljs'),book=new Excel.Workbook();
    await book.xlsx.readFile(await download.path());
    const values=book.worksheets[0].getSheetValues();
    assert.equal(values.length,6);assert.match(JSON.stringify(values),/••••••1234/);
    assert.doesNotMatch(JSON.stringify(values),/0900001234/);
   }
   if(width<850)await act('filters');
   await p.fill('[name=q]','1234');await p.click('.tc-filters .tc-primary');
   assert(await p.evaluate(()=>log.some(x=>x.p_filters?.q==='1234')));
   if(width<850)await act('filters');
   await act('clear');await act('view');
   assert.match(await p.innerText('dialog'),/اختلاف الكلفة/);
   assert.match(await p.innerText('dialog'),/107100.14 SYP/);
   await fit();await shot('cost');await act('reveal');
   assert.match(await p.innerText('dialog'),/0900001234/);
   await act('refund');await p.fill('[name=note]','اختبار');await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_action==='refund')));
   await tab('members');await act('invite');await p.fill('[name=email]','partner@example.test');await p.fill('[name=name]','مستخدم اختبار');
   await shot('invite');await submit();assert(await p.evaluate(()=>log.some(x=>x.body?.can_pay===false)));
   await act('permissions');await p.click('[name=allow_phone]');await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_data?.allow_phone===true)));
   await tab('tariffs');await p.click('[data-tc=tariff][data-i="0"]');assert.match(await p.innerText('output'),/110,000/);
   await shot('tariff');await submit();assert(await p.evaluate(()=>log.some(x=>x.p_action==='tariff')));
   await act('catalog');
   await p.waitForSelector('[data-tc=pricing]');
   assert(await p.evaluate(()=>log.some(x=>x.body?.action==='catalog'&&x.body.provider_id==='pid')));
   await fit();await shot('catalog');
   await p.click('[data-tc=pricing][data-i=syriatel]');
   assert.match(await p.innerText('dialog'),/تفترض الدولار/);
   await p.fill('[name=fx]','١٥٠٠٠');await p.fill('[name=rate]','٥');await p.fill('[name=step]','١٠٠٠');
   await p.fill('[name=quantities]','1000,1000');await submit();
   assert.match(await p.innerText('dialog [role=alert]'),/المكررة/);
   await p.fill('[name=quantities]','1000');assert.match(await p.innerText('output'),/110,000/);
   assert(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth));
   await shot('fx');await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_data?.service==='syriatel'&&x.p_data.fx==='15000'&&x.p_data.expected_price==='0.007'&&x.p_data.enabled)));
   assert.match(await p.innerText('.tc-pricing'),/بانتظار اعتمادك/);
   await p.click('[data-tc=pricing][data-i=mtn]');
   assert.equal(await p.locator('[name=fx]').count(),0);assert.match(await p.innerText('output'),/110,000/);
   await submit();assert(await p.evaluate(()=>log.some(x=>x.p_data?.fx==='1'&&x.p_data.version==='v1'&&x.p_data.currency==='SYP'&&x.p_data.face_per_unit===100)));
   await act('pausePricing');await submit();assert(await p.evaluate(()=>log.some(x=>x.p_data?.enabled===false&&x.p_data.version==='v1')));
   assert.match(await p.innerText('.tc-switch'),/متوقف/);
   await p.click('[data-tc=units][data-i=syriatel]');
   await p.fill('[name=face]','١٠٠');await p.fill('[name=evidence]','كشف محطة بلس 15/12');
   assert.match(await p.innerText('output'),/100,000/);
   assert(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth));
   await shot('units');await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_data?.service==='syriatel'&&x.p_data.face_per_unit===100&&x.p_data.currency==='USD'&&x.p_data.enabled===true)));
   await act('live');
   assert.match(await p.innerText('dialog'),/غير مجدول/);
   assert(await p.isDisabled('dialog [type=submit]'));
   await shot('live');await act('close');
   await p.evaluate(()=>{fixture.pricing.dispatch=true;fixture.pricing.rules[0].approved=true;return ctrl.reload();});
   await act('live');assert(!await p.isDisabled('dialog [type=submit]'));await submit();
   assert(await p.evaluate(()=>log.some(x=>x.p_data?.live===true)));
   assert.match(await p.innerText('.tc-message'),/بدأ الشحن/);
   await fit();await shot('charging');
   await tab('entries');await act('payment');await p.fill('[name=amount]','60000');await submit();
   assert.match(await p.innerText('dialog [role=alert]'),/ضمن المستحق/);
   await p.fill('[name=amount]','25000');await shot('payment');await submit();assert(await p.evaluate(()=>log.some(x=>x.p_action==='payment')));
   await p.evaluate(()=>start(true));await fit();await shot('broker');assert.equal(await p.locator('.tc-funds').count(),0);
   assert.doesNotMatch(await p.innerText('body'),/مريم|الفرق/);assert.match(await p.innerText('body'),/001201/);
   assert(!await p.isVisible('[data-tc=catalog]'));assert(!await p.isVisible('[data-tc=payment]'));await act('view');assert(!await p.isVisible('[data-tc=reveal]'));await act('close');
   await p.evaluate(()=>start(true,true,true));await act('view');await act('reveal');
   assert.match(await p.innerText('dialog'),/0900001234/);await act('close');
   await act('payment');await p.fill('[name=amount]','100');await submit();
   await p.evaluate(()=>{window.ok=false;return ctrl.reload()});
   assert.equal(await p.locator('table').count(),0);
   if(width===1400){
    const ownerData=await p.evaluate(()=>({...fixture,owner:true}));
    await p.addInitScript(data=>{window.ownerData=data;},ownerData);
    await p.goto('http://127.0.0.1:'+server.address().port+'/console.html#telecom');
    await p.waitForSelector('.tc-portal .tc-head');
    await p.waitForSelector('a.nav-item[href$="#telecom"]');
    await fit();await shot('workspace');
    await p.goto('http://127.0.0.1:'+server.address().port+'/console.html?staff#telecom');
    await p.waitForSelector('.workspace');
    assert.equal(await p.locator('a.nav-item[href$="#telecom"]').count(),0);
    assert.equal(await p.locator('.tc-portal').count(),0);
   }
   assert.deepEqual(errors,[]);console.log('Telecom console actions and privacy passed at '+width+'px.');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
