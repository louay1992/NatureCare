// The built console in a browser with its real Supabase client: a signed-in owner, and every request answered here.
// Used by the journeys about failures and about leaving a section, where a stand-in client would hide what they look for.
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

const cors={'access-control-allow-origin':'*','access-control-expose-headers':'*'};
const json=(status,body)=>({status,contentType:'application/json',headers:cors,body:JSON.stringify(body)});
// What the account check needs to go on; it has its own handling of a lost connection.
const ACCESS={my_access:{role:'full',perms:[],is_owner:true},subscription_access:{schema:1,allowed:true,configured:false}};
const BOOT={commerce_admin_data:{categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}},
 admin_waiting_work:{items:[]},admin_notifications:{filter:'all',total:0,unread:0,action_count:0,action:[],rows:[]},
 commerce_operations_summary:{waiting:[],waiting_count:0,reservations:[]},admin_attention:{items:[],at:'2026-12-20T10:00:00Z'},
 admin_marketer_programme:{club_schema:1,claims:[],tiers:[],campaigns:[],collections:[],voucher_schema:1,voucher_metrics:{},vouchers:[]}};
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.ttf':'font/ttf'};

/**
 * run(open): open({viewport, before}) → {context, page, mode, faults, settle}. mode.fail(route) answers every request instead, except the
 * account check while mode.access is true. mode.answers[name] is another answer of one function, mode.reply(route) the usual one, and mode.sent names what left the page.
 * before(context) runs ahead of the first page. site: the built site to serve, when it is not dist/.
 */
async function withConsole(run,site='dist'){
 const root=path.resolve(site);
 const server=http.createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost'),file=path.join(root,pathname==='/console'?'/console.html':pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  await run(async({viewport={width:1440,height:900},before=null,time=null}={})=>{
   const phone=viewport.width<=760,context=await browser.newContext({serviceWorkers:'block',viewport,isMobile:phone,hasTouch:phone,reducedMotion:'reduce'});
   const reply=route=>{const name=route.request().url().split('/rpc/')[1]||'';return mode.answers[name]??ACCESS[name]??BOOT[name]??[];},mode={fail:null,access:true,answers:{},sent:[],reply};let flying=0;
   await context.addInitScript(()=>{
    // The machine that runs the test may have no network at all: the page is told it is online, so the server is what fails.
    Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>true});
    localStorage.setItem('naturecare-console-auth',JSON.stringify({access_token:'e30.eyJzdWIiOiJ1MSIsImV4cCI6NDEwMjQ0NDgwMH0.x',refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:4102444800,
     user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',email:'qa@example.test'}}));
   });
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue();
    if(url.origin!==origin&&!/\.supabase\.co$/.test(url.hostname))return route.abort();
    const name=url.pathname.split('/rpc/')[1]||'';flying++;mode.sent.push(name||url.pathname);
    try{
     if(mode.access&&ACCESS[name])return await route.fulfill(json(200,reply(route)));
     if(mode.fail)return await mode.fail(route);
     return await route.fulfill(json(200,reply(route)));
    }catch{}finally{flying--;}
   });
   await before?.(context);
   const page=await context.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));
   // Closing a form or a record steps back in the browser's history after a moment, and a reload in the middle of that step is
   // aborted or never ends: a person cannot be that quick, so the step ends first.
   const reload=page.reload.bind(page);
   page.reload=async options=>{await page.waitForTimeout(250);await page.evaluate(()=>0);return reload(options);};
   // A journey that lasts long on this clock names the moment it starts at, so that it never crosses into another day or month.
   await page.clock.install(time?{time}:{});
   // The client asks for a failed read three more times, one, two and four seconds apart: the clock is moved over them.
   const settle=async()=>{for(const ms of [0,1100,2100,4100,300]){if(ms)await page.clock.fastForward(ms);await page.waitForTimeout(60);for(let i=0;flying&&i<40;i++)await page.waitForTimeout(25);}
    // A weight of the font that only the new content uses may still be on its way, and the lines change their height with it.
    await page.evaluate(()=>document.fonts.ready.then(()=>0));};
   await page.goto(origin+'/console#home');await page.waitForSelector('#page>*');await settle();
   return {context,page,mode,faults,settle};
  });
 }finally{await browser?.close();server.close();}
}
module.exports={withConsole,json,cors};
