#!/usr/bin/env node
/* The isolated preview of pricing and store management on this computer: the marketer app, the supervisor app (its
 * other variant) and the customer store, on one in-process database with synthetic people. Loopback only.
 *
 *   node scripts/pricing-preview.cjs export      # the three web exports, pointed at this server
 *   node scripts/pricing-preview.cjs             # serve; prints one JSON line with the addresses and the accounts
 *   node scripts/pricing-preview.cjs web <dir>   # the same preview as static files, the database in the page; needs PG_TEST_URL and pg_dump */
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
// The preview as static files. The apps are the exports above, their absolute addresses made relative to the page; the
// server is this folder's backend in a worker, on a copy of the seeded database.
async function web(out){
 const from=path.join(__dirname,'preview'),to=(...p)=>path.join(out,...p),url=process.env.PG_TEST_URL;
 if(!url)throw Error('PG_TEST_URL must identify an empty disposable database: the page builds its own from the SQL dump of it');
 for(const dir of ['app','media','fonts','pglite','files'])fs.mkdirSync(to(dir),{recursive:true});
 const {Client}=require('pg'),client=new Client({connectionString:url});await client.connect();
 if((await client.query("select count(*)::integer n from pg_tables where schemaname='public'")).rows[0].n)throw Error('Refuse a nonempty database');
 const w=await seedPricing({exec:sql=>client.query(sql),query:(sql,args)=>client.query(sql,args)});
 const roles=(await client.query("select rolname,rolbypassrls from pg_roles where rolname!~'^pg_' and not rolsuper order by 1")).rows;await client.end();
 const dump=spawnSync('pg_dump',['--no-owner','--inserts','--rows-per-insert=500',url],{encoding:'utf8',maxBuffer:1<<28});if(dump.status!==0)throw Error('pg_dump: '+(dump.error||dump.stderr));
 const engine=path.join(root,'node_modules/@electric-sql/pglite/dist'),files={
  'engine.wasm':fs.readFileSync(path.join(engine,'pglite.wasm')),'init.wasm':fs.readFileSync(path.join(engine,'initdb.wasm')),
  'support.json':JSON.stringify([fs.readFileSync(path.join(engine,'pglite.data')).toString('base64')]),
  'database.txt':roles.map(r=>`create role ${r.rolname}${r.rolbypassrls?' bypassrls':''};\n`).join('')+dump.stdout.replace(/^(\\.*|SET transaction_timeout.*)$/gm,'')+'\nreset all;\n'};
 for(const [name,data] of Object.entries(files))fs.writeFileSync(to(name),data);
 fs.writeFileSync(to('world.json'),JSON.stringify({people:w.people,password:w.password,fixture:w.fixture,bytes:Object.values(files).reduce((n,f)=>n+Buffer.byteLength(f),0)}));
 // PGlite's own modules, as they are.
 const copy=name=>{if(fs.existsSync(to('pglite',name)))return;const code=fs.readFileSync(path.join(engine,name),'utf8');fs.writeFileSync(to('pglite',name),code.replace(/\/\/# sourceMappingURL=.*$/m,''));for(const m of code.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g))copy(m[1]);};copy('index.js');
 const part=n=>`${JSON.stringify('./'+n)}:(module,exports,require)=>{${fs.readFileSync(path.join(from,n),'utf8')}\n}`;
 fs.writeFileSync(to('backend.js'),`const parts={${['art.cjs','postgrest.cjs','backend.cjs'].map(part).join(',\n')}},loaded={};\nconst require=n=>loaded[n]||(m=>(parts[n](m,m.exports,require),loaded[n]=m.exports))({exports:{}});\nexport const {createBackend}=require('./backend.cjs');\n`);
 const {picture}=require('./preview/art.cjs');for(let n=0;n<48;n++)fs.writeFileSync(to('media',n+'.svg'),picture(n+'.svg'));
 for(const name of ['index.html','hub.js','worker.js','shim.js'])fs.copyFileSync(path.join(from,'web',name),to(name));
 fs.copyFileSync(path.join(root,'apps/marketer/assets/marketer-mark.png'),to('logo.png'));
 for(const [name,weight] of [['regular',400],['bold',700]])fs.copyFileSync(path.join(root,`console-assets/plex-arabic-${weight}.woff2`),to('fonts',name+'.woff2'));
 // No address or key of a hosted server stays in them, not even the one the apps would fall back to.
 // The three apps share one folder. Their sounds stay out: the page is about what is seen.
 const index={};let n=0;
 for(const [app,{dist}] of Object.entries(SITES)){
  for(const top of ['_expo','assets'])for(const name of fs.existsSync(path.join(dist,top))?fs.readdirSync(path.join(dist,top),{recursive:true}):[]){
   const file=path.join(dist,top,name),key=top+'/'+name,ext=path.extname(name);if(fs.statSync(file).isDirectory()||index[key]||/^\.(wav|mp3|m4a|map)$/.test(ext))continue;
   const short=index[key]=(ext==='.js'?'app/':'files/')+n+++ext;
   if(ext==='.js')fs.writeFileSync(to(short),fs.readFileSync(file,'utf8').replace(/https:\/\/[a-z0-9]+\.supabase\.co(?![\w.])/g,`http://127.0.0.1:${API}`).replace(/sb_publishable_[\w-]+/g,KEY).replace(/"\/((?:_expo|assets)\/[^"]*)"/g,'self.PREVIEW_FILE("$1")'));else fs.copyFileSync(file,to(short));
  }
  const login={marketer:'0911000080',supervisor:'0911000081'}[app],start=[],html=fs.readFileSync(path.join(dist,'index.html'),'utf8').replace(/<script src="\/([^"]+)"[^>]*><\/script>/g,(_,src)=>{start.push(src);return '';});
  const own={PREVIEW_APP:app,PREVIEW_PATH:app==='customer'?'/s/'+w.store:'/',PREVIEW_START:start,...(login&&{PREVIEW_LOGIN:login,PREVIEW_PASSWORD:w.password})};
  fs.writeFileSync(to(app+'.html'),html.replace('<head>',()=>`<head><script>Object.assign(self,${JSON.stringify(own)});</script><script src="files.js"></script><script src="shim.js"></script>`));
 }
 fs.writeFileSync(to('files.js'),'self.PREVIEW_FILES='+JSON.stringify(index)+';');
}
module.exports={start,world,web,SITES,API,KEY};
if(require.main===module){
 const command=process.argv[2];
 (async()=>{
  if(command==='export')return exportApps();
  if(command==='web')return web(path.resolve(process.argv[3]));
  const s=await start();console.log(JSON.stringify({ready:true,...s.urls,store:s.store,password:s.password,accounts:{marketer:'0911000080',supervisor:'0911000081',second:'0911000085'}}));
 })().catch(e=>{console.error(e);process.exitCode=1;});
}
