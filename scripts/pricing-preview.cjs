#!/usr/bin/env node
/* The isolated preview of pricing and store management on this computer: the marketer app, the supervisor app (its
 * other variant) and the customer store, on one in-process database with synthetic people. Loopback only.
 *
 *   node scripts/pricing-preview.cjs export      # the three web exports, pointed at this server
 *   node scripts/pricing-preview.cjs             # serve; prints one JSON line with the addresses and the accounts
 *   node scripts/pricing-preview.cjs dump <file> # the seeded database, for the preview that runs in a browser */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {createBackend}=require('./preview/backend.cjs');
const {seedPricing}=require('./preview/pricing-seed.cjs');
const root=path.resolve(__dirname,'..'),API=54321; // the acceptance build accepts a local server on this port only
const KEY='sb_publishable_pricing_preview_local_only';
const base=process.env.PREVIEW_OUT||path.join(root,'apps/marketer/out');
const SITES={marketer:{port:8111,dist:path.join(base,'pricing-web')},supervisor:{port:8113,app:'marketer',dist:path.join(base,'pricing-supervisor')},customer:{port:8112,dist:path.join(base,'pricing-store')}};
const MIME={'.js':'application/javascript','.json':'application/json','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.ico':'image/x-icon','.webp':'image/webp','.webmanifest':'application/manifest+json'};

function exportApps(){
 const url='http://127.0.0.1:'+API,seller={EXPO_PUBLIC_ACCEPTANCE_LOCAL:'1',EXPO_PUBLIC_SUPABASE_URL:url,EXPO_PUBLIC_SUPABASE_KEY:KEY},
  env={marketer:seller,supervisor:{...seller,EXPO_PUBLIC_APP_VARIANT:'supervisor'},
  customer:{EXPO_PUBLIC_SUPABASE_URL:url,EXPO_PUBLIC_SUPABASE_ANON_KEY:KEY,EXPO_PUBLIC_STORE_ENV:'local'}};
 for(const name of (process.argv[3]?[process.argv[3]]:Object.keys(SITES))){
  const app=SITES[name].app||name,r=spawnSync(path.join(root,'apps',app,'node_modules/.bin/expo'),['export','--clear','--platform','web','--max-workers','3','--output-dir',SITES[name].dist],{cwd:path.join(root,'apps',app),stdio:'inherit',env:{...process.env,...env[name]}});
  if(r.status!==0)throw Error('expo export failed for '+name);
 }
}
async function world(){const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();return {db,...await seedPricing(db)};}
async function start(){
 const w=await world(),backend=createBackend(w);
 const loopback=o=>!o||/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o);
 const delay=()=>new Promise(r=>setTimeout(r,Number(process.env.PREVIEW_DELAY_MS||0)));
 const api=http.createServer(async(req,res)=>{
  if(!loopback(req.headers.origin)){res.writeHead(403);res.end();return;}
  const cors={'access-control-allow-origin':req.headers.origin||'*','access-control-allow-headers':req.headers['access-control-request-headers']||'*','access-control-allow-methods':'GET,POST,HEAD,OPTIONS','access-control-expose-headers':'content-range'};
  if(req.method==='OPTIONS'){res.writeHead(204,cors);res.end();return;}
  let body='';for await(const chunk of req)body+=chunk;
  await delay();
  const r=await backend.handle({method:req.method,url:'http://127.0.0.1:'+API+req.url,headers:req.headers,body});
  if(process.env.PREVIEW_LOG&&r.status>=400)console.error(r.status,req.url,String(r.body).slice(0,200));
  res.writeHead(r.status,{...r.headers,...cors});res.end(r.body);
 });
 const site=({dist})=>http.createServer((req,res)=>{
  const target=path.resolve(dist,'.'+decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(target!==dist&&!target.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
  const file=path.extname(target)&&fs.existsSync(target)?target:path.join(dist,'index.html');
  fs.readFile(file,(error,bytes)=>{if(error){res.writeHead(404);res.end('not exported yet');return;}
   res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(bytes);});
 });
 const servers=[[api,API],...Object.values(SITES).map(s=>[site(s),s.port])];
 for(const [server,port] of servers)await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {...w,backend,urls:{api:'http://127.0.0.1:'+API,marketer:'http://127.0.0.1:'+SITES.marketer.port,supervisor:'http://127.0.0.1:'+SITES.supervisor.port,customer:'http://127.0.0.1:'+SITES.customer.port+'/s/'+w.store},
  close:async()=>{for(const [s] of servers){s.closeAllConnections();await new Promise(r=>s.close(r));}await w.db.close();}};
}
module.exports={start,world,SITES,API,KEY};
if(require.main===module){
 const command=process.argv[2];
 (async()=>{
  if(command==='export')return exportApps();
  if(command==='dump'){const w=await world();fs.writeFileSync(process.argv[3],Buffer.from(await (await w.db.dumpDataDir('gzip')).arrayBuffer()));fs.writeFileSync(process.argv[3]+'.json',JSON.stringify({people:w.people,password:w.password,store:w.store,fixture:w.fixture}));await w.db.close();return;}
  const s=await start();console.log(JSON.stringify({ready:true,...s.urls,store:s.store,password:s.password,accounts:{marketer:'0911000080',supervisor:'0911000081',second:'0911000085'}}));
 })().catch(e=>{console.error(e);process.exitCode=1;});
}
