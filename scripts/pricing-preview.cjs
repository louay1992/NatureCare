#!/usr/bin/env node
/* The isolated preview of pricing and store management on this computer: the marketer app, the supervisor app (its
 * other variant) and the customer store, on one in-process database with synthetic people. Loopback only.
 *
 *   node scripts/pricing-preview.cjs export      # the three web exports, pointed at this server
 *   node scripts/pricing-preview.cjs             # serve; prints one JSON line with the addresses and the accounts
 *   node scripts/pricing-preview.cjs web <dir>   # the same preview as static files: the database runs in the page */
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
 const {gzipSync,gunzipSync}=require('node:zlib'),from=path.join(__dirname,'preview'),to=(...p)=>path.join(out,...p);
 fs.mkdirSync(to('app'),{recursive:true});fs.mkdirSync(to('media'),{recursive:true});fs.mkdirSync(to('fonts'),{recursive:true});fs.mkdirSync(to('pglite'),{recursive:true});
 const w=await world();
 // The written-ahead log is most of the copy, and a clean start needs its last segment only.
 await w.db.exec('checkpoint');await w.db.query('select pg_switch_wal()');await w.db.exec('checkpoint');
 const wal=(await w.db.query('select pg_walfile_name(pg_current_wal_lsn()) f')).rows[0].f,tar=gunzipSync(Buffer.from(await (await w.db.dumpDataDir('gzip')).arrayBuffer())),kept=[];
 for(let at=0;at<tar.length;){const head=tar.subarray(at,at+512),name=head.toString('latin1',0,100).replace(/\0.*$/s,'');if(!name)break;
  const size=512+Math.ceil(parseInt(head.toString('latin1',124,136),8)/512)*512,old=/pg_wal\/([0-9A-F]{24})$/.exec(name);if(!old||old[1]===wal)kept.push(tar.subarray(at,at+size));at+=size;}
 const files={'data.bin':gzipSync(Buffer.concat([...kept,Buffer.alloc(1024)]),{level:9})},engine=path.join(root,'node_modules/@electric-sql/pglite/dist');
 for(const [name,source] of [['engine.bin','pglite.wasm'],['init.bin','initdb.wasm'],['files.bin','pglite.data']])files[name]=gzipSync(fs.readFileSync(path.join(engine,source)),{level:9});
 for(const [name,data] of Object.entries(files))fs.writeFileSync(to(name),data);
 fs.writeFileSync(to('world.json'),JSON.stringify({people:w.people,password:w.password,fixture:w.fixture,bytes:Object.values(files).reduce((n,f)=>n+f.length,0)}));
 // PGlite's own modules, as they are.
 const copy=name=>{if(fs.existsSync(to('pglite',name)))return;const code=fs.readFileSync(path.join(engine,name),'utf8');fs.writeFileSync(to('pglite',name),code.replace(/\/\/# sourceMappingURL=.*$/m,''));for(const m of code.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g))copy(m[1]);};copy('index.js');
 const part=n=>`${JSON.stringify('./'+n)}:(module,exports,require)=>{${fs.readFileSync(path.join(from,n),'utf8')}\n}`;
 fs.writeFileSync(to('backend.js'),`const parts={${['art.cjs','postgrest.cjs','backend.cjs'].map(part).join(',\n')}},loaded={};\nconst require=n=>loaded[n]||(m=>(parts[n](m,m.exports,require),loaded[n]=m.exports))({exports:{}});\nexport const {createBackend}=require('./backend.cjs');\n`);
 const {picture}=require('./preview/art.cjs');for(let n=0;n<48;n++)fs.writeFileSync(to('media',n+'.svg'),picture(n+'.svg'));
 for(const name of ['index.html','hub.js','worker.js','shim.js'])fs.copyFileSync(path.join(from,'web',name),to(name));
 fs.copyFileSync(path.join(root,'apps/marketer/assets/marketer-mark.png'),to('logo.png'));
 for(const [name,weight] of [['regular',400],['bold',700]])fs.copyFileSync(path.join(root,`console-assets/plex-arabic-${weight}.woff2`),to('fonts',name+'.woff2'));
 // The three apps share one folder: scripts and fonts as files of their own, pictures and sounds in one pack.
 const index={files:{},scripts:{}},bytes=[];let size=0;
 const TYPES={'.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4'};
 for(const [app,{dist}] of Object.entries(SITES)){
  for(const top of ['_expo','assets'])for(const name of fs.existsSync(path.join(dist,top))?fs.readdirSync(path.join(dist,top),{recursive:true}):[]){
   const file=path.join(dist,top,name),key=top+'/'+name,ext=path.extname(name);if(fs.statSync(file).isDirectory()||index.files[key]||index.scripts[key])continue;
   if(TYPES[ext]){const data=fs.readFileSync(file);index.files[key]=[size,data.length,TYPES[ext]];bytes.push(data);size+=data.length;continue;}
   const short=`app/${Object.keys(index.scripts).length}${ext}`;index.scripts[key]=short;
   if(ext==='.js')fs.writeFileSync(to(short),fs.readFileSync(file,'utf8').replace(/"\/((?:_expo|assets)\/[^"]*)"/g,'self.PREVIEW_FILE("$1")'));else fs.copyFileSync(file,to(short));
  }
  const login={marketer:'0911000080',supervisor:'0911000081'}[app],start=[],html=fs.readFileSync(path.join(dist,'index.html'),'utf8').replace(/<script src="\/([^"]+)"[^>]*><\/script>/g,(_,src)=>{start.push(src);return '';});
  const own={PREVIEW_APP:app,PREVIEW_PATH:app==='customer'?'/s/'+w.store:'/',PREVIEW_START:start,...(login&&{PREVIEW_LOGIN:login,PREVIEW_PASSWORD:w.password})};
  fs.writeFileSync(to(app+'.html'),html.replace('<head>',()=>`<head><script>Object.assign(self,${JSON.stringify(own)});</script><script src="shim.js"></script>`));
 }
 const head=Buffer.from(JSON.stringify(index)),length=Buffer.alloc(4);length.writeUInt32LE(head.length);
 fs.writeFileSync(to('assets.bin'),gzipSync(Buffer.concat([length,head,...bytes]),{level:9}));
 await w.db.close();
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
