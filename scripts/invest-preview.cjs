#!/usr/bin/env node
/* Connected local preview of the investment section («استثماري»): the real administrator console, captain app and
 * marketer app (their web exports, unchanged) on the real SQL of this repository: the whole migration chain on an
 * in-process PostgreSQL (PGlite), with synthetic accounts and synthetic money.
 *
 * Loopback only. Nothing here is deployable: the sign-in is a fixture, and the three network edges the apps use
 * (Auth, PostgREST, Storage) are answered here only as far as the apps need them. No hosted service is contacted.
 *
 *   npm run build                                   # console -> dist/
 *   node scripts/invest-preview.cjs export           # web exports of both apps, pointed at this server
 *   node scripts/invest-preview.cjs                  # serve; prints the three addresses and the accounts
 */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const API_PORT=54321; // the marketer acceptance build accepts a local server on this port only (src/live/config.ts)
const KEY='sb_publishable_invest_preview_local_only';
const PASSWORD='preview-fixture';
const PORTS={marketer:8101,captain:8102,console:8103};
const DIST={marketer:path.join(root,'apps/marketer/out/invest-web'),captain:path.join(root,'apps/captain/dist/invest-web'),console:path.join(root,'dist')};
// How each synthetic person signs in: the marketer app sends <phone>@sales.naturecare.local, the captain app
// <phone>@captain.local, the console an e-mail. Roles are those of tests/invest-fixture.cjs.
const LOGINS={'0911000080':'m1','0911000081':'m2','0911000082':'m3','0911000083':'supA','0911000084':'supB','0911000085':'manager',
 '0944000001':'captain','0944000002':'captain2','admin':'admin','admin2':'admin2'};
const mime={'.js':'application/javascript','.json':'application/json','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff',
 '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.ico':'image/x-icon','.webp':'image/webp','.map':'application/json'};
const loopback=origin=>!origin||/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
// The catalogue accepts https media only, so the illustrations carry a reserved address that every answer rewrites.
const MEDIA='https://invest-media.example.test/';

function exportApps(){
 const run=(app,out,env)=>{
  const r=spawnSync(path.join(root,'apps',app,'node_modules/.bin/expo'),['export','--clear','--platform','web','--max-workers','2','--output-dir',out],
   {cwd:path.join(root,'apps',app),stdio:'inherit',env:{...process.env,EXPO_PUBLIC_ACCEPTANCE_LOCAL:'1',...env}});
  if(r.status!==0)throw Error('expo export failed for '+app);
 };
 const api='http://127.0.0.1:'+API_PORT;
 run('marketer',path.relative(path.join(root,'apps/marketer'),DIST.marketer),{EXPO_PUBLIC_SUPABASE_URL:api,EXPO_PUBLIC_SUPABASE_KEY:KEY});
 run('captain',path.relative(path.join(root,'apps/captain'),DIST.captain),{CAPTAIN_ACCEPTANCE_API_URL:api,CAPTAIN_PREVIEW:'1'});
}

const illustration=n=>{
 const tones=[['#f3eae4','#c98f86','ROSE'],['#e7ebdf','#8fa27a','JASMINE'],['#e9e6f0','#8f86b5','LAVENDER']][n%3];
 return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" rx="36" fill="${tones[0]}"/>
<ellipse cx="160" cy="262" rx="92" ry="13" fill="#16483a" opacity=".1"/><rect x="104" y="84" width="112" height="176" rx="26" fill="${tones[1]}"/>
<rect x="128" y="52" width="64" height="40" rx="10" fill="#16483a"/><rect x="118" y="138" width="84" height="70" rx="8" fill="#fbf8f1"/>
<text x="160" y="180" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#16483a">${tones[2]}</text></svg>`;
};

async function start({seed=true,log=false}={}){
 const {PGlite}=await import('@electric-sql/pglite');
 const {investWorld}=require('../tests/invest-fixture.cjs');
 const {claims}=require('../tests/database-fixture.cjs');
 const {installPeerStorageFixture}=require('../tests/captain-peer-storage-fixture.cjs');
 const real=new PGlite();
 // The proof bucket and its policies are created by the investment migration only where Storage exists, so the
 // Storage tables are installed just before that migration runs.
 let storage=false;
 const db={query:(q,a)=>real.query(q,a),transaction:f=>real.transaction(f),close:()=>real.close(),
  exec:async q=>{if(!storage&&q.includes('invest-deposit-proofs')){storage=true;await installPeerStorageFixture(real);}return real.exec(q);}};
 const world=await investWorld(db);
 let queue=Promise.resolve();
 // One connection: every request runs alone, under its own role and claims.
 const exclusive=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 const become=async role=>{
  if(!role){await db.exec("reset role;set role anon;select set_config('request.jwt.claims','',false)");return;}
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(world.emails[role])]);
 };
 const superuser=()=>db.exec("reset role;select set_config('request.jwt.claims','',false)");
 if(seed)await require('./invest-preview-seed.cjs').seed(world,{illustrations:MEDIA});
 await superuser();

 // ---- sign-in fixture
 const tokens=new Map(),refresh=new Map();
 const account=role=>({id:world.uid(role),aud:'authenticated',role:'authenticated',email:world.emails[role],email_confirmed_at:'2026-01-01T00:00:00Z',
  phone:'',app_metadata:{provider:'email',providers:['email']},user_metadata:{},identities:[],factors:[],created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'});
 const session=role=>{
  const now=Math.floor(Date.now()/1000),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),nonce=randomUUID().replaceAll('-','');
  const token=b({alg:'none',typ:'JWT'})+'.'+b({sub:world.uid(role),email:world.emails[role],role:'authenticated',aud:'authenticated',aal:'aal2',
   amr:[{method:'password',timestamp:now}],session_id:world.uid(role),iat:now,exp:now+86400})+'.'+nonce;
  tokens.set(token,role);refresh.set('preview-'+nonce,role);
  return {access_token:token,refresh_token:'preview-'+nonce,token_type:'bearer',expires_in:86400,expires_at:now+86400,user:account(role)};
 };
 const identify=email=>{const local=String(email||'').toLowerCase().split('@')[0];return LOGINS[local]||(world.emails[local]?local:null);};

 // ---- PostgREST: functions
 const functions=new Map();
 const describe=async name=>{
  if(!functions.has(name))functions.set(name,(await db.query(`select p.proretset as set,p.prorettype::regtype::text as ret,p.pronargdefaults as defaults,
    array(select n from unnest(p.proargnames,coalesce(p.proargmodes,array_fill('i'::"char",array[coalesce(array_length(p.proargnames,1),0)]))) u(n,m) where m in('i','b','v')) as names,
    array(select format_type(t,null) from unnest(p.proargtypes::oid[]) t) as types
   from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname=$1`,[name])).rows);
  return functions.get(name);
 };
 const literal=(value,type)=>{
  if(value==null)return null;
  if(/^jsonb?$/.test(type))return JSON.stringify(value);
  if(type.endsWith('[]')&&Array.isArray(value))return '{'+value.map(e=>e==null?'NULL':'"'+String(e).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"').join(',')+'}';
  return typeof value==='object'?JSON.stringify(value):String(value);
 };
 const rpc=async(name,body,role)=>{
  if(!/^[a-z_][a-z0-9_]*$/.test(name))throw Object.assign(Error('Invalid function name'),{code:'PGRST202',status:404});
  const keys=Object.keys(body||{});
  const fn=(await describe(name)).find(f=>keys.every(k=>f.names.includes(k))&&f.names.slice(0,f.names.length-f.defaults).every(n=>keys.includes(n)));
  if(!fn)throw Object.assign(Error(`Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`),{code:'PGRST202',status:404});
  const args=keys.map((k,i)=>`"${k}" => ($${i+1}::text)::${fn.types[fn.names.indexOf(k)]}`).join(', ');
  const values=keys.map(k=>literal(body[k],fn.types[fn.names.indexOf(k)]));
  await become(role);
  if(fn.ret==='void'){await db.query(`select public.${name}(${args})`,values);return null;}
  const q=fn.set?`select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) v from public.${name}(${args}) f`:`select to_jsonb(f) v from public.${name}(${args}) f`;
  return (await db.query(q,values)).rows[0]?.v??null;
 };

 // ---- PostgREST: plain table and view reads (select, filters, order, limit/offset, Range)
 const columns=new Map();
 const describeTable=async table=>{
  if(!columns.has(table))columns.set(table,new Map((await db.query(`select a.attname n,format_type(a.atttypid,a.atttypmod) t from pg_catalog.pg_attribute a
   where a.attrelid=to_regclass('public.'||quote_ident($1)) and a.attnum>0 and not a.attisdropped`,[table])).rows.map(r=>[r.n,r.t])));
  return columns.get(table);
 };
 const OPS={eq:'=',neq:'<>',gt:'>',gte:'>=',lt:'<',lte:'<=',like:'like',ilike:'ilike'};
 const read=async(table,url,headers,role)=>{
  if(!/^[a-z_][a-z0-9_]*$/.test(table))throw Object.assign(Error('Invalid relation'),{code:'PGRST205',status:404});
  const cols=await describeTable(table);
  if(!cols.size)throw Object.assign(Error(`Could not find the table public.${table} in the schema cache`),{code:'PGRST205',status:404});
  const column=c=>{if(!cols.has(c))throw Object.assign(Error(`column ${table}.${c} does not exist`),{code:'42703'});return '"'+c+'"';};
  // select=a,b,other(c,d): columns, and one level of a related table through the foreign key between the two.
  const parts=[];let depth=0,piece='';
  for(const ch of url.searchParams.get('select')||'*'){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&!depth){parts.push(piece);piece='';}else piece+=ch;}
  parts.push(piece);
  const select=(await Promise.all(parts.map(c=>c.trim()).filter(Boolean).map(async c=>{
   const embed=/^([a-z_][a-z0-9_]*)\(([a-z0-9_,*\s]+)\)$/.exec(c);
   if(!embed)return c==='*'?`"${table}".*`:`"${table}".`+column(c);
   const other=embed[1],inner=await describeTable(other),wanted=embed[2].split(',').map(x=>x.trim());
   const list=wanted.map(x=>{if(x!=='*'&&!inner.has(x))throw Object.assign(Error(`column ${other}.${x} does not exist`),{code:'42703'});return x==='*'?'r.*':'r."'+x+'"';}).join(',');
   const fk=(await db.query(`select c.conrelid::regclass::text=('public.'||quote_ident($1))::regclass::text as forward,
      (select attname from pg_catalog.pg_attribute where attrelid=c.conrelid and attnum=c.conkey[1]) as from_col,
      (select attname from pg_catalog.pg_attribute where attrelid=c.confrelid and attnum=c.confkey[1]) as to_col
     from pg_catalog.pg_constraint c where c.contype='f' and array_length(c.conkey,1)=1
      and ((c.conrelid=to_regclass('public.'||quote_ident($1)) and c.confrelid=to_regclass('public.'||quote_ident($2)))
        or (c.conrelid=to_regclass('public.'||quote_ident($2)) and c.confrelid=to_regclass('public.'||quote_ident($1)))) limit 1`,[table,other])).rows[0];
   if(!fk)throw Object.assign(Error(`Could not find a relationship between '${table}' and '${other}'`),{code:'PGRST200'});
   return fk.forward
    ?`(select to_jsonb(x) from (select ${list} from public."${other}" r where r."${fk.to_col}"="${table}"."${fk.from_col}") x) as "${other}"`
    :`(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from (select ${list} from public."${other}" r where r."${fk.from_col}"="${table}"."${fk.to_col}") x) as "${other}"`;
  }))).join(',');
  const where=[],values=[];
  for(const [key,raw] of url.searchParams){
   if(['select','order','limit','offset','columns','on_conflict'].includes(key))continue;
   let value=raw,negate=false;if(value.startsWith('not.')){negate=true;value=value.slice(4);}
   const dot=value.indexOf('.'),op=value.slice(0,dot),operand=value.slice(dot+1),col=column(key),type=cols.get(key);
   let clause;
   if(op==='is')clause=`${col} is ${/^(null|true|false)$/.test(operand)?operand:'null'}`;
   else if(op==='in'){const items=operand.replace(/^\(|\)$/g,'').split(',').map(s=>s.replace(/^"|"$/g,''));
    clause=items.length?`${col} in (${items.map(v=>{values.push(v);return `($${values.length}::text)::${type}`;}).join(',')})`:'false';}
   else if(OPS[op]){values.push(/like/.test(op)?operand.replaceAll('*','%'):operand);clause=`${col} ${OPS[op]} ($${values.length}::text)::${/like/.test(op)?'text':type}`;}
   else throw Object.assign(Error('Unsupported filter in the local preview: '+key+'='+raw),{code:'PGRST100'});
   where.push(negate?`not (${clause})`:clause);
  }
  const order=(url.searchParams.get('order')||'').split(',').filter(Boolean).map(part=>{
   const [c,...mods]=part.split('.');return column(c)+(mods.includes('desc')?' desc':'')+(mods.includes('nullsfirst')?' nulls first':mods.includes('nullslast')?' nulls last':'');});
  let limit=url.searchParams.get('limit'),offset=url.searchParams.get('offset')||'0';
  const range=/^(\d+)-(\d*)$/.exec(headers.range||'');
  if(range){offset=range[1];if(range[2])limit=String(Number(range[2])-Number(range[1])+1);}
  if(!/^\d+$/.test(offset)||(limit!=null&&!/^\d+$/.test(limit)))throw Object.assign(Error('Invalid range'),{code:'PGRST103'});
  await become(role);
  const inner=`select ${select} from public."${table}"`+(where.length?' where '+where.join(' and '):'')+(order.length?' order by '+order.join(','):'')+(limit!=null?' limit '+limit:'')+' offset '+offset;
  const rows=(await db.query(`select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) v from (${inner}) t`,values)).rows[0].v;
  return {rows,offset:Number(offset)};
 };

 // ---- Storage: private objects under the row policies of the migrations
 const blobs=new Map(),signed=new Map();
 const readBody=async(req,max)=>{const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>max)throw Object.assign(Error('Payload too large'),{status:413});chunks.push(c);}return Buffer.concat(chunks);};
 const filePart=(bytes,type)=>{
  const boundary=/boundary=(?:"([^"]+)"|([^;]+))/.exec(type);if(!boundary)return {bytes,type:type.split(';')[0].trim()};
  const mark=Buffer.from('--'+(boundary[1]||boundary[2]));let at=bytes.indexOf(mark);
  while(at>=0){
   const next=bytes.indexOf(mark,at+mark.length),head=bytes.indexOf('\r\n\r\n',at);
   if(next<0||head<0||head>next)break;
   const headers=bytes.subarray(at+mark.length,head).toString('utf8');
   if(/filename=/i.test(headers))return {bytes:bytes.subarray(head+4,next-2),type:(/content-type:\s*([^\r\n;]+)/i.exec(headers)||[])[1]||'application/octet-stream'};
   at=next;
  }
  throw Object.assign(Error('No file in the upload'),{status:400});
 };

 const api=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),origin=req.headers.origin;
  if(!loopback(origin)){res.writeHead(403);res.end();return;}
  res.setHeader('access-control-allow-origin',origin||'*');
  res.setHeader('access-control-allow-headers',req.headers['access-control-request-headers']||'authorization,apikey,content-type');
  res.setHeader('access-control-allow-methods','GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS');
  res.setHeader('access-control-expose-headers','content-range');
  res.setHeader('cache-control','no-store');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const json=(data,status=200,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});
   res.end(JSON.stringify(data).replaceAll(MEDIA,'http://127.0.0.1:'+API_PORT+'/preview-media/'));};
  const bearer=(req.headers.authorization||'').replace(/^Bearer /i,''),role=tokens.get(bearer)||null;
  try{
   if(url.pathname.startsWith('/preview-media/')){res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'max-age=3600'});res.end(illustration(Number(/\d+/.exec(url.pathname)?.[0]||0)));return;}
   if(url.pathname.startsWith('/auth/v1/')){
    const body=req.method==='POST'||req.method==='PUT'?JSON.parse((await readBody(req,200000)).toString('utf8')||'{}'):{};
    if(url.pathname==='/auth/v1/settings')return json({external:{email:true,google:false},disable_signup:true,mailer_autoconfirm:true});
    if(url.pathname==='/auth/v1/token'){
     const who=url.searchParams.get('grant_type')==='refresh_token'?refresh.get(body.refresh_token):body.password===PASSWORD?identify(body.email):null;
     if(!who)return json({code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'},400);
     return json(session(who));
    }
    if(!role)return json({code:401,error_code:'no_authorization',msg:'Preview session required'},401);
    if(url.pathname==='/auth/v1/user')return json(account(role));
    if(url.pathname==='/auth/v1/logout'){tokens.delete(bearer);res.writeHead(204);res.end();return;}
    return json({code:404,msg:'Not part of the local preview'},404);
   }
   if(url.pathname.startsWith('/rest/v1/rpc/')){
    const body=req.method==='POST'?JSON.parse((await readBody(req,2000000)).toString('utf8')||'{}'):Object.fromEntries(url.searchParams);
    const name=url.pathname.slice('/rest/v1/rpc/'.length);
    const value=await exclusive(()=>rpc(name,body,role));
    if(log)console.log('rpc',role||'anon',name);
    if(value===null&&(await describe(name)).some(f=>f.ret==='void')){res.writeHead(204);res.end();return;}
    return json(value);
   }
   if(url.pathname.startsWith('/rest/v1/')){
    if(req.method!=='GET'&&req.method!=='HEAD')return json({code:'PGRST000',message:'The local preview reads tables only; writes go through functions'},405);
    const {rows,offset}=await exclusive(()=>read(url.pathname.slice('/rest/v1/'.length),url,req.headers,role));
    const range=rows.length?`${offset}-${offset+rows.length-1}/*`:'*/*';
    if(/vnd\.pgrst\.object/.test(req.headers.accept||'')){
     if(rows.length!==1)return json({code:'PGRST116',message:'JSON object requested, multiple (or no) rows returned',details:`The result contains ${rows.length} rows`},406);
     return json(rows[0],200,{'content-range':range});
    }
    return json(rows,200,{'content-range':range});
   }
   if(url.pathname.startsWith('/storage/v1/object/')){
    const rest=decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
    if(req.method==='GET'&&rest.startsWith('sign/')){
     const grant=signed.get(url.searchParams.get('token')),object=grant&&grant.key===rest.slice(5)&&grant.until>Date.now()&&blobs.get(grant.key);
     if(!object)return json({statusCode:'400',error:'InvalidJWT',message:'Signed address expired or unknown'},400);
     res.writeHead(200,{'content-type':object.type,'content-disposition':'inline','x-content-type-options':'nosniff'});res.end(object.bytes);return;
    }
    const split=key=>{const slash=key.indexOf('/');return [key.slice(0,slash),key.slice(slash+1)];};
    const visible=key=>exclusive(async()=>{const [bucket,name]=split(key);await become(role);
     return (await db.query('select 1 from storage.objects where bucket_id=$1 and name=$2',[bucket,name])).rows.length>0;});
    if(req.method==='POST'&&rest.startsWith('sign/')){
     await readBody(req,10000);const key=rest.slice(5);
     if(!role||!blobs.has(key)||!await visible(key))return json({statusCode:'404',error:'not_found',message:'Object not found'},400);
     const token=randomUUID();signed.set(token,{key,until:Date.now()+15*60000});
     return json({signedURL:'/object/sign/'+encodeURI(key)+'?token='+token});
    }
    if(req.method==='GET'){
     const key=rest.replace(/^(public|authenticated)\//,''),object=blobs.get(key);
     if(!object||!await visible(key))return json({statusCode:'404',error:'not_found',message:'Object not found'},400);
     res.writeHead(200,{'content-type':object.type});res.end(object.bytes);return;
    }
    if(req.method!=='POST')return json({statusCode:'405',error:'Method',message:'Stored evidence is never replaced or deleted'},405);
    if(!role)return json({statusCode:'401',error:'Unauthorized',message:'Preview session required'},401);
    const [bucket,name]=split(rest),upload=filePart(await readBody(req,12*1048576),String(req.headers['content-type']||''));
    const result=await exclusive(async()=>{
     await superuser();
     const rules=(await db.query('select file_size_limit,allowed_mime_types from storage.buckets where id=$1',[bucket])).rows[0];
     if(!rules)return {status:400,body:{statusCode:'404',error:'Bucket not found',message:'Bucket not found'}};
     if(rules.file_size_limit&&upload.bytes.length>Number(rules.file_size_limit))return {status:413,body:{statusCode:'413',error:'Payload too large',message:'The object exceeded the maximum allowed size'}};
     if(rules.allowed_mime_types&&!rules.allowed_mime_types.includes(upload.type))return {status:415,body:{statusCode:'415',error:'invalid_mime_type',message:'mime type '+upload.type+' is not supported'}};
     await become(role);
     try{await db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',[bucket,name,JSON.stringify({size:upload.bytes.length,mimetype:upload.type})]);}
     catch(e){return e.code==='23505'?{status:409,body:{statusCode:'409',error:'Duplicate',message:'The resource already exists'}}
      :{status:403,body:{statusCode:'403',error:'Unauthorized',message:'new row violates row-level security policy'}};}
     return {status:200,body:{Id:randomUUID(),Key:rest}};
    });
    if(result.status===200)blobs.set(rest,upload);
    return json(result.body,result.status);
   }
   return json({code:404,message:'Not part of the local preview: '+url.pathname},404);
  }catch(e){
   if(log)console.log('error',url.pathname,e.code||'',e.message);
   json({code:e.code||'P0001',message:e.message||'Preview error',details:e.detail||null,hint:e.hint||null},e.status||400);
  }
 });

 // ---- the three clients, each on its own origin as on a phone or a desk
 const config='globalThis.DELIVERY_CONFIG = Object.freeze('+JSON.stringify({supabaseUrl:'http://127.0.0.1:'+API_PORT,supabaseAnonKey:KEY,
  appOrigin:'http://127.0.0.1:'+PORTS.console,functionsPath:'/functions/v1',sessionNamespace:'invest-preview'})+');\n';
 const site=(name)=>http.createServer((req,res)=>{
  const dist=DIST[name],url=new URL(req.url,'http://127.0.0.1');let pathname=decodeURIComponent(url.pathname);
  if(name==='console'){
   if(pathname==='/app-config.js'){res.writeHead(200,{'content-type':mime['.js'],'cache-control':'no-store'});res.end(config);return;}
   if(pathname==='/'||pathname==='/console')pathname='/console.html';
  }
  const target=path.resolve(dist,'.'+pathname);
  if(target!==dist&&!target.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
  const file=path.extname(target)&&fs.existsSync(target)?target:fs.existsSync(target+'.html')?target+'.html':path.join(dist,'index.html');
  fs.readFile(file,(error,bytes)=>{
   if(error){res.writeHead(404);res.end(name+' is not built: see the header of scripts/invest-preview.cjs');return;}
   res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(bytes);
  });
 });
 const servers=[[api,API_PORT],...Object.keys(PORTS).map(n=>[site(n),PORTS[n]])];
 for(const [server,port] of servers)await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 const address=n=>'http://127.0.0.1:'+PORTS[n]+(n==='console'?'/console':'/');
 return {world,db,exclusive,superuser,become,rpc:(name,body,role)=>exclusive(()=>rpc(name,body,role)),session,
  api:'http://127.0.0.1:'+API_PORT,addresses:{marketer:address('marketer'),captain:address('captain'),console:address('console')},logins:LOGINS,password:PASSWORD,
  close:async()=>{for(const [server] of servers){server.closeAllConnections();await new Promise(r=>server.close(r));}await queue.catch(()=>{});await db.close();}};
}
module.exports={start,exportApps,LOGINS,PASSWORD,PORTS,API_PORT,DIST};
if(require.main===module){
 if(process.argv[2]==='export')exportApps();
 else start({log:process.argv.includes('--log')}).then(s=>{
  console.log('Investment preview (synthetic accounts and money, loopback only)');
  for(const [n,a] of Object.entries(s.addresses))console.log(' '+n.padEnd(9)+a);
  console.log(' password for every account: '+PASSWORD);
  for(const [login,role] of Object.entries(LOGINS))console.log('  '+login.padEnd(12)+role);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>s.close().then(()=>process.exit(0)));
 }).catch(e=>{console.error(e);process.exitCode=1;});
}
