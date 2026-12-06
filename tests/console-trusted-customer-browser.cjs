// «زبون دائم وموثوق» in the real console against a synthetic server (20261206110000): an order whose customer received
// two or more other orders carries the mark, with a drawn check, in the list; an order without it carries none.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901);
const base={customer_address:'المزة، شارع 1',province_id:P,province:'دمشق',area_id:A,area:'المزة',delivery_fee:5,created_at:'2026-12-06T08:00:00Z',status_at:'2026-12-06T08:00:00Z',order_source:'marketer_app',captain_id:null,captain:null,items_total:200,total:205,items_count:2,products:[{name:'ورد',qty:2}],duplicates:[]};
const orders=[
 {...base,id:'t1',order_no:301,status:'new',customer_name:'شادي',customer_phone:'0944555666',trusted_customer:true},
 {...base,id:'t2',order_no:302,status:'new',customer_name:'رامي',customer_phone:'0944000111',trusted_customer:false}
];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_order_directory')return answer({total:2,amount:410,offset:args.p_offset,limit:args.p_limit,rows:orders,facets:{all:2,waiting:0,new:2,assigned:0,in_delivery:0,followup:0,delivered:0,cancelled:0,returned:0,pricing:0,stale:0}});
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
  const row=id=>page.locator(`#page .orders-table tbody tr[data-row-order="${id}"]`);
  await row('t1').waitFor();
  const mark=row('t1').locator('.flag.trusted');
  assert.equal((await mark.locator('[aria-hidden="true"]').textContent()).trim(),'زبون دائم وموثوق');
  assert.equal(await mark.locator('svg').count(),1,'the check is drawn, not an emoji');
  assert.equal(await row('t2').locator('.flag.trusted').count(),0);
  assert.deepEqual(errors,[]);
  console.log('console trusted customer: the mark in the list — passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
