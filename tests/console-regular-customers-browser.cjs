// «زبائن دائمون» in the real console against a synthetic server (20261206120000): the quick view asks the server for
// the orders of regular, trusted customers only, with a chip that removes it.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901);
const base={customer_address:'المزة، شارع 1',province_id:P,province:'دمشق',area_id:A,area:'المزة',delivery_fee:5,created_at:'2026-12-06T08:00:00Z',status_at:'2026-12-06T08:00:00Z',order_source:'marketer_app',captain_id:null,captain:null,items_total:200,total:205,items_count:2,products:[{name:'ورد',qty:2}],duplicates:[]};
const orders=[
 {...base,id:'t1',order_no:301,status:'new',customer_name:'شادي',customer_phone:'0944555666',trusted_customer:true,delivered_count:5},
 {...base,id:'t2',order_no:302,status:'new',customer_name:'رامي',customer_phone:'0944000111',trusted_customer:false,delivered_count:1}
];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_order_directory'){
   const rows=orders.filter(o=>!args.p_filters.trusted||o.trusted_customer);
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows,facets:{all:2,waiting:0,new:2,assigned:0,in_delivery:0,followup:0,delivered:0,cancelled:0,returned:0,pricing:0,stale:0}});
  }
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
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/console#orders');
  const lastFilters=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters);
  await page.locator('#page .orders-table tbody tr[data-row-order="t2"]').waitFor();
  await page.locator('[data-popover="views"] > summary').click();
  await page.locator('[data-action="order-view"][data-value="trusted"]').click({timeout:5000});
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===1);
  assert.equal((await lastFilters()).trusted,true);
  const chip=page.locator('.filter-chip',{hasText:'زبائن دائمون'});
  assert.ok((await chip.textContent()).includes('استلموا طلبين أو أكثر'));
  await chip.locator('button').click();
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===2);
  assert.equal((await lastFilters()).trusted,undefined);
  assert.deepEqual(errors,[]);
  console.log('console regular customers: the quick view and its chip — passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
