/* Disposable preview of the actual React Native screen and actual SQL RPCs. No production account or endpoint.
 * Authentication here is a loopback-only fixture, never an alternative authentication implementation to deploy. */
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {seedPeerFixture, peerFixture, peerAs, userId, claims} = require('./captain-peer-fixture.cjs');
const {bootstrap}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
const rpcNames = new Set([
 'peer_transfer_context','peer_transfer_page','peer_transfer_details','peer_transfer_action','peer_transfer_settings','peer_transfer_export',
 'captain_account_overview','captain_custody_log','captain_custody_entry','captain_round_preview','captain_close_round',
 'captain_issue_statement',
 'peer_proof_intent','peer_proof_list','peer_proof_confirm',
 'peer_stock_request_context','peer_stock_request_page','peer_stock_request_details','peer_stock_request_action',
 'peer_transfer_preferences','peer_transfer_repeat_context','peer_transfer_captain_policy','peer_transfer_analytics',
]);
const mime = {'.js':'application/javascript','.json':'application/json','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2',
 '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.html':'text/html'};
const productImage = (soap) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
 <rect width="300" height="300" rx="32" fill="${soap?'#e7ebdf':'#f3eae4'}"/><ellipse cx="150" cy="244" rx="88" ry="13" fill="#16483a" opacity=".1"/>
 ${soap?'<rect x="62" y="93" width="176" height="136" rx="32" fill="#aab78d"/><rect x="76" y="115" width="148" height="86" rx="8" fill="#f8f5e9"/><path d="M151 135c35-20 32 25 0 24-20-1-27-25 0-24zm0 24v21" fill="none" stroke="#376044" stroke-width="5"/>':'<rect x="75" y="119" width="150" height="111" rx="24" fill="#faf6ee"/><rect x="69" y="95" width="162" height="46" rx="12" fill="#345d49"/><path d="M129 171c13-24 35-15 42 0-4 22-38 26-42 0" fill="#d5a49c"/>'}
 <text x="150" y="211" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#16483a">${soap?'OLIVE SOAP':'ROSE CREAM'}</text></svg>`;

async function start({port=0, dist=path.resolve(__dirname,'../apps/captain/dist/peer-web')}={}) {
 const {PGlite} = await import('@electric-sql/pglite');
 const db = new PGlite();
 await bootstrap(db,{beforeMigration:async name=>{if(name==='20261201005200_peer_delivery_proofs.sql')await installPeerStorageFixture(db);}});
 await seedPeerFixture(db,{install:false});
 // Illustrative product fixtures; the live screen loads the business product's own media without substitution.
 await db.exec(`insert into public.product_media(product_id,kind,url,position,role) values
  ('${peerFixture.product}','image','https://peer-media.example.test/rose.svg',0,'card'),
  ('${peerFixture.secondProduct}','image','https://peer-media.example.test/soap.svg',0,'card');`);
 let queue=Promise.resolve();
 const exclusive = fn => { const result=queue.then(fn); queue=result.catch(()=>{}); return result; };
 const tokens=new Map();
 const blobs=new Map(), signed=new Map();
 const aliases={'demo-sender@example.test':'sender','demo-receiver@example.test':'receiver','demo-admin@example.test':'admin'};
 const identify = email => aliases[email] || Object.keys(peerFixture.emails).find(k=>peerFixture.emails[k]===email);
 const account = role => ({id:userId(peerFixture.emails[role]),email:peerFixture.emails[role],aud:'authenticated',role:'authenticated',
  app_metadata:{},user_metadata:{},created_at:new Date().toISOString()});
 const session = role => {
  const user=account(role), now=Math.floor(Date.now()/1000), suffix=randomUUID();
  const token=Buffer.from('{"alg":"none"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp:now+3600,iat:now})).toString('base64url')+'.'+suffix;
  tokens.set(token,role);
  return {access_token:token,refresh_token:'preview-'+suffix,token_type:'bearer',expires_in:3600,expires_at:now+3600,user};
 };
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const origin=req.headers.origin;
  if(origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)){res.writeHead(403);res.end();return;}
  res.setHeader('access-control-allow-origin',origin||'*');
  res.setHeader('access-control-allow-headers','authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,x-upsert,cache-control');
  res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');
  res.setHeader('cache-control','no-store');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const json=(data,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data).replaceAll('https://peer-media.example.test/','/peer-media/'));};
  try {
   if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
   if(url.pathname.startsWith('/peer-media/')){
    res.writeHead(200,{'content-type':'image/svg+xml'});res.end(productImage(url.pathname.endsWith('soap.svg')));return;
   }
   if(url.pathname.startsWith('/storage/v1/object/')){
    const prefix='/storage/v1/object/', rest=decodeURIComponent(url.pathname.slice(prefix.length));
    if(req.method==='GET' && rest.startsWith('sign/')){
     const grant=signed.get(url.searchParams.get('token'));
     if(!grant || grant.path!==rest.slice(5) || grant.until<Date.now())return json({message:'Expired private fixture URL'},403);
     const object=blobs.get(grant.path);if(!object)return json({message:'Not found'},404);
     res.writeHead(200,{'content-type':object.type,'content-disposition':'inline','x-content-type-options':'nosniff'});res.end(object.bytes);return;
    }
    const role=tokens.get((req.headers.authorization||'').replace(/^Bearer /i,''));
    if(!role)return json({message:'Preview session required'},401);
    if(req.method==='POST' && rest.startsWith('sign/')){
     const key=rest.slice(5), slash=key.indexOf('/'), bucket=key.slice(0,slash), name=key.slice(slash+1);
     const readable=await exclusive(async()=>{await peerAs(db,role);return(await db.query('select name from storage.objects where bucket_id=$1 and name=$2',[bucket,name])).rows.length>0;});
     if(!readable)return json({message:'Private object unavailable'},403);
     const token=randomUUID();signed.set(token,{path:key,until:Date.now()+60000});
     return json({signedURL:'/object/sign/'+key+'?token='+token});
    }
    if(req.method!=='POST')return json({message:'Immutable preview evidence'},405);
    const slash=rest.indexOf('/'),bucket=rest.slice(0,slash),name=rest.slice(slash+1),chunks=[];let length=0;
    for await(const chunk of req){length+=chunk.length;if(length>10485760)return json({message:'Maximum10MB'},413);chunks.push(chunk);}
    const bytes=Buffer.concat(chunks),type=String(req.headers['content-type']||'').split(';')[0];
    if(!['image/jpeg','image/png','application/pdf'].includes(type))return json({message:'Unsupported evidence type'},415);
    try{
     await exclusive(async()=>{await peerAs(db,role);await db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',[bucket,name,JSON.stringify({size:bytes.length,mimetype:type})]);});
    }catch(error){return json({statusCode:error.code==='23505'?'409':'403',error:error.code==='23505'?'Duplicate':'Forbidden',message:error.message},error.code==='23505'?409:403);}
    blobs.set(rest,{bytes,type});return json({Key:rest});
   }
   if(url.pathname.startsWith('/auth/v1/')||url.pathname.startsWith('/rest/v1/')){
    let body={};
    if(req.method==='POST'){
     let data='';for await(const chunk of req){data+=chunk;if(data.length>200000)throw Error('oversized fixture request');}
     body=data?JSON.parse(data):{};
    }
    if(url.pathname==='/auth/v1/token'){
     const role=identify(body.email);
     if(!role || body.password!=='preview-fixture')return json({msg:'Fixture account only',error_code:'invalid_credentials'},400);
     return json(session(role));
    }
    const token=(req.headers.authorization||'').replace(/^Bearer /i,''), role=tokens.get(token);
    if(!role)return json({code:'PGRST301',message:'Disposable preview session required'},401);
    if(url.pathname==='/auth/v1/user')return json(account(role));
    if(url.pathname==='/auth/v1/logout'){tokens.delete(token);return json({});}
    const name=url.pathname.split('/').pop();
    if(!url.pathname.startsWith('/rest/v1/rpc/') || !rpcNames.has(name))return json({code:'PGRST202',message:'Not in peer acceptance scope'},404);
    const value=await exclusive(async()=>{
     await peerAs(db,role);
     const entries=Object.entries(body);
     if(entries.some(([k])=>!/^p_[a-z_]+$/.test(k)))throw Error('Invalid parameter');
     const args=entries.map(([k],i)=>`"${k}" => $${i+1}`).join(',');
     const values=entries.map(([,v])=>v && typeof v==='object'?JSON.stringify(v):v);
     const result=await db.query(`select public.${name}(${args}) v`,values);
     return result.rows[0].v;
    });
    return json(value);
   }
   if(req.method!=='GET'){res.writeHead(405);res.end();return;}
   const pathname=decodeURIComponent(url.pathname), target=path.resolve(dist,'.'+pathname);
   if(target!==dist && !target.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
   const file=path.extname(target)?target:path.join(dist,'index.html');
   const bytes=await fs.readFile(file);
   res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});
   res.end(bytes);
  }catch(error){
   if(error.code==='ENOENT'){res.writeHead(404);res.end();return;}
   json({code:error.code||'P0001',message:error.message||'Peer acceptance error',details:error.detail||null},400);
  }
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {origin:`http://127.0.0.1:${server.address().port}`,db,accounts:peerFixture,exclusive,
  close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await queue;await db.close();}};
}
module.exports={start};
if(require.main===module)start({port:Number(process.env.PEER_REVIEW_PORT||8787)}).then(s=>{
 console.log('Disposable peer review: '+s.origin);
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>s.close().then(()=>process.exit(0)));
}).catch(e=>{console.error(e);process.exitCode=1;});
