// Local-only benchmark of the admin console's catalogue interactions and Excel import (PR 10 of the performance plan).
//
//   node scripts/perf/console-harness.cjs <dist dir> <data dir> <out.json>        (env: RUNS=3, LAT=150)
//
// <dist dir> is a build of the console (node scripts/build-web.cjs). <data dir> holds one JSON file per read RPC
// (admin_catalogue.json, commerce_admin_data.json, working_orders.json, ...), exported from a local database seeded
// with synthetic data only. The page talks to a stand-in Supabase client that answers from those files after LAT ms;
// every request that is not to the local server, data: or blob: is aborted and listed in the output.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {chromium}=require('playwright');
const ExcelJS=require('exceljs');
const [DIST,DATA,OUT]=process.argv.slice(2).map(p=>p&&path.resolve(p));
if(!DIST||!DATA||!OUT){console.error('usage: console-harness.cjs <dist dir> <data dir> <out.json>');process.exit(2);}
const LAT=Number(process.env.LAT||150),RUNS=Number(process.env.RUNS||3);
const read=name=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,name+'.json'),'utf8'));}catch{return null;}};

const fixture=`
const session={user:{id:'aaaaaaaa-0000-4000-8000-000000000001',email:'admin@example.test'},access_token:'fixture'};
window.__calls=[];window.__inflight=0;
const files=new Set(${JSON.stringify(fs.readdirSync(DATA).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)))});
async function data(name){if(!files.has(name))return null;const r=await fetch('/__data/'+name+'.json');return r.json();}
function track(name,p){window.__calls.push(name);window.__inflight++;return p.finally(()=>{window.__inflight--;});}
const later=v=>new Promise(r=>setTimeout(()=>r(v),${LAT}));
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),stopAutoRefresh:()=>{},startAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>track('table:'+table,later({data:[],error:null})).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','gte','lte','neq','is','not','or','filter','match'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 functions:{invoke:async()=>({data:null,error:{message:'blocked'}})},
 rpc:(name,args={})=>{
  if(name==='my_access')return track(name,later({data:{role:'full',perms:null,is_owner:false},error:null}));
  if(name==='subscription_access')return track(name,later({data:{schema:1,allowed:true,configured:false},error:null}));
  const q=track(name,(async()=>{const d=await data(name);await later();return {data:d??[],error:null};})());q.order=()=>q;q.range=()=>q;return q;
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q,unsubscribe:()=>{}};return q;},removeChannel:async()=>{},removeAllChannels:async()=>{}
})};`;

// Observers installed before the console runs: long tasks, the frame after each input event, and every repaint of the
// page or of the catalogue results (a mutation that removes nodes from #page or from the results slot).
const probe=()=>{
 window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push({start:e.startTime,d:e.duration});}).observe({type:'longtask',buffered:true});
 window.__frames=[];for(const t of ['input','change'])document.addEventListener(t,e=>{const s=e.timeStamp;requestAnimationFrame(()=>setTimeout(()=>window.__frames.push({t,at:s,ms:performance.now()-s}),0));},true);
 window.__paints=[];
 new MutationObserver(list=>{for(const m of list)if(m.removedNodes.length&&(m.target.id==='page'||m.target.matches?.('[data-cat-results]'))){window.__paints.push(performance.now());break;}})
  .observe(document,{childList:true,subtree:true});
};

async function ordersFile(file){
 const d=read('commerce_admin_data')||{},products=read('admin_catalogue')?.products||read('admin_products')||[];
 const provinces=(d.provinces||[]).filter(p=>p.active!==false),areas=(d.areas||[]).filter(a=>a.active!==false);
 const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('استيراد الطلبات');
 sheet.addRow(['مرجع الطلب','اسم الزبون','هاتف الزبون','العنوان','المحافظة','المنطقة','المنتج','الكمية','ربح المسوّقة للقطعة','موبايل المسوّقة','ملاحظة']);
 for(let r=0;r<5000;r++){
  const area=areas[r%areas.length],province=provinces.find(p=>p.id===area?.province_id)||provinces[0];
  sheet.addRow(['R'+(r%300),'زبون تجريبي '+(r%300),'0933'+String(100000+r%300).slice(-6),'عنوان تجريبي، بناء '+r,province?.name||'',area?.name||'',products[(r*7)%products.length]?.name||'منتج',1+r%3,'','','']);
 }
 await book.xlsx.writeFile(file);
}

const med=a=>{const s=a.filter(Number.isFinite).sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:null;};
const round=v=>Math.round(v*10)/10;
(async()=>{
 const blocked=new Set();
 const server=http.createServer((req,res)=>{
  const u=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  if(u.startsWith('/__data/')){res.writeHead(200,{'content-type':'application/json'});return res.end(fs.readFileSync(path.join(DATA,path.basename(u))));}
  const file=path.join(DIST,u==='/'?'/console.html':u);
  if(!file.startsWith(DIST)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);return res.end();}
  const ext=path.extname(file),type={'.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png'}[ext]||'text/html; charset=utf-8';
  res.writeHead(200,{'content-type':type});res.end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nc-perf-')),xlsx=path.join(tmp,'orders-5000.xlsx');
 await ordersFile(xlsx);
 const browser=await chromium.launch({args:['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1','--no-proxy-server']});
 const results=[];
 try{
  for(let run=0;run<RUNS;run++){
   const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',locale:'ar'});
   await context.route('**/*',r=>{const url=r.request().url();
    if(url.endsWith('/vendor/supabase.js'))return r.fulfill({contentType:'application/javascript',body:fixture});
    if(url.startsWith(origin)||url.startsWith('data:')||url.startsWith('blob:'))return r.continue();
    blocked.add(url.slice(0,120));return r.abort();});
   const page=await context.newPage();
   await page.addInitScript(probe);
   await page.goto(origin+'/console.html#home',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>/آخر تحديث/.test(document.getElementById('sync-label')?.textContent||''),null,{timeout:180000});
   await page.evaluate(()=>{location.hash='#catalogue';});
   await page.waitForFunction(()=>document.querySelector('#page tr[data-row-product],#page .product-card'),null,{timeout:240000});
   await page.waitForTimeout(1000);
   const dom=await page.evaluate(()=>document.getElementsByTagName('*').length);

   // Typing seven characters at 60 ms a key: long tasks, the frame after each key, and the last key to the results.
   const input=page.locator('#page input[data-cat-filter="search"]').first();
   await input.click();await page.waitForTimeout(300);
   await page.evaluate(()=>{window.__long.length=0;window.__frames.length=0;window.__paints.length=0;});
   await page.keyboard.type('منتج 12',{delay:60});
   await page.waitForTimeout(800);
   const typing=await page.evaluate(()=>{const keys=window.__frames.filter(f=>f.t==='input'),last=keys.at(-1)?.at??0;
    return {keys:keys.map(k=>k.ms),paints:window.__paints.length,settle:Math.max(0,...window.__paints)-last,
     long:window.__long.length,longMax:Math.max(0,...window.__long.map(l=>l.d)),longSum:window.__long.reduce((a,l)=>a+l.d,0)};});
   await input.fill('');await page.waitForTimeout(1200);

   // Ticking one row: the change event to the next frame, and whether the page node survives.
   await page.evaluate(()=>{window.__long.length=0;window.__frames.length=0;window.__page=document.getElementById('page').firstElementChild;});
   await page.locator('#page tr[data-row-product] input[type=checkbox]').first().check();
   await page.waitForTimeout(800);
   const tick=await page.evaluate(()=>({ms:window.__frames.filter(f=>f.t==='change').map(f=>f.ms)[0],kept:window.__page.isConnected,
    longMax:Math.max(0,...window.__long.map(l=>l.d)),dom:document.getElementsByTagName('*').length}));
   // A second row: the bulk bar is already shown, so only its count and the boxes change.
   await page.evaluate(()=>{window.__frames.length=0;});
   await page.locator('#page tr[data-row-product] input[type=checkbox]').nth(1).check();
   await page.waitForTimeout(800);
   tick.second=await page.evaluate(()=>window.__frames.filter(f=>f.t==='change').map(f=>f.ms)[0]);

   // Importing 5,000 order lines: the longest main-thread task from choosing the file to the preview.
   await page.evaluate(()=>{location.hash='#orders';});
   await page.locator('[data-popover="more"] > summary').waitFor({timeout:120000});
   await page.waitForTimeout(800);
   await page.locator('[data-popover="more"] > summary').click();
   await page.getByRole('button',{name:'استيراد Excel'}).click();
   await page.locator('#orders-import-file').waitFor({state:'attached'});
   await page.evaluate(()=>{window.__long.length=0;window.__importStart=performance.now();});
   await page.locator('#orders-import-file').setInputFiles(xlsx);
   await page.locator('#sheet .import-table, #sheet .form-error').first().waitFor({timeout:180000});
   const importing=await page.evaluate(()=>({ms:performance.now()-window.__importStart,longMax:Math.max(0,...window.__long.map(l=>l.d)),
    longSum:window.__long.reduce((a,l)=>a+l.d,0),long:window.__long.length,shown:document.querySelector('#sheet .import-sheet > p:not(.form-error)')?.textContent?.trim().slice(0,80)||document.querySelector('#sheet .form-error')?.textContent}));
   const r={run,dom,typing,tick,importing};results.push(r);
   console.log(JSON.stringify({run,dom,keys:typing.keys.map(Math.round),paints:typing.paints,settle:Math.round(typing.settle),typeLong:typing.long,typeLongMax:round(typing.longMax),
    tick:Math.round(tick.ms),tick2:Math.round(tick.second),tickKept:tick.kept,tickLongMax:round(tick.longMax),domAfterTick:tick.dom,importMs:Math.round(importing.ms),importLongMax:round(importing.longMax),importLong:importing.long,importShown:importing.shown}));
   await context.close();
  }
 }finally{await browser.close();server.close();fs.rmSync(tmp,{recursive:true,force:true});}
 const summary={keyMedian:med(results.flatMap(r=>r.typing.keys)),keyMax:Math.max(...results.flatMap(r=>r.typing.keys)),settle:med(results.map(r=>r.typing.settle)),
  paints:med(results.map(r=>r.typing.paints)),typeLong:med(results.map(r=>r.typing.long)),typeLongMax:med(results.map(r=>r.typing.longMax)),
  tick:med(results.map(r=>r.tick.ms)),tick2:med(results.map(r=>r.tick.second)),tickKept:results.every(r=>r.tick.kept),dom:med(results.map(r=>r.dom)),
  importMs:med(results.map(r=>r.importing.ms)),importLongMax:med(results.map(r=>r.importing.longMax))};
 fs.writeFileSync(OUT,JSON.stringify({LAT,RUNS,summary,results,blocked:[...blocked]},null,1));
 console.log('SUMMARY',JSON.stringify(summary),'blocked',blocked.size);
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
