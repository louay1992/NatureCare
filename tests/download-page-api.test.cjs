const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync,readdirSync}=require('node:fs');
const dashboard='https://dashboard.nature-care.net', site='https://downloads.nature-care.net', web='https://web.nature-care.net';
const url=dashboard+'/api/download-page';
function mockStorage() {
 const map=new Map();
 const set=(k,v,o)=>{if(o?.onlyIfNew&&map.has(k))return {modified:false};map.set(k,v);return {modified:true};};
 return {setJSON:set,set,get:k=>map.get(k)??null,getMetadata:k=>map.has(k)?{}:null};
}
test('download editor, private preview media, publication, stats and restore stay separated',async t=>{
 const {downloadRequest,authRpc}=await import('../netlify/downloads/service.mjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 const dir='netlify/database/migrations/';
 for(const file of readdirSync(dir).filter(f=>/^\d+_download_page.*\.sql$/.test(f)).sort())
  await db.exec(readFileSync(dir+file,'utf8'));
 const blobs=mockStorage(), user={role:'full'}, profile={role:'marketer',membership:'approved',must_change_password:false,sales_title:null};
 const answers={my_access:user,subscription_access:{schema:1,allowed:true},marketer_session_check:{otp_required:false},staff_my_profile:profile};
 const deps={production:true,db:()=>db,storage:()=>blobs,rpc:async k=>answers[k]};
 const go=(path='',origin=dashboard,init={})=>downloadRequest(new Request(url+path,{...init,headers:{origin,...init.headers}}),deps);
 const post=(msg,from)=>go('',from,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(msg)});
 const read=()=>post({p_action:'read'}).then(r=>r.json());
 const live=()=>go('?live=1',site).then(r=>r.json());
 const upload=(id,buf)=>go('?file='+id+'&at=0&size='+buf.length,dashboard,{method:'POST',headers:{'content-type':'application/octet-stream'},body:buf});
 const rpc=authRpc({},'',()=>{throw Error('unexpected auth request');});
 assert.equal(await rpc('my_access'),null);
 assert.equal((await go('?live=1','https://example.test')).status,403);
 assert.equal((await go('',web,{method:'OPTIONS'})).headers.get('access-control-allow-origin'),web);
 assert.equal((await post({p_action:'read'},site)).status,403);
 user.role='staff';assert.equal((await post({p_action:'read'})).status,403);
 user.role='full';answers.subscription_access.allowed=false;assert.equal((await post({p_action:'read'})).status,403);
 answers.subscription_access.allowed=true;
 assert.equal((await read()).revision,0);
 const id=randomUUID()+'.png';
 const content={headline:'فرصة جديدة',screens:{price:id},
   sections:['order','journeys','bloom','apps','tools','growth','voices','help'],hidden:['journeys']};
 const save=()=>post({p_action:'save',p_expected:0,p_content:content});
 assert.equal((await save()).status,404);
 assert.equal((await upload(id,Buffer.alloc(20))).status,400);
 const bytes=Buffer.from('89504e470d0a1a0a0102030405060708','hex');
 assert.equal((await upload(id,bytes)).status,200);
 assert.equal((await upload(id,bytes)).status,409);
 const ticket=(await (await post({media:id})).json()).link.substring('/api/download-page'.length);
 assert.equal((await go(ticket,site)).status,200);
 assert.equal((await go(ticket.replace('until=','until=1'),site)).status,403);
 assert.equal((await save()).status,200);
 assert.deepEqual((await read()).draft,content);
 assert.deepEqual(await live(),{});
 assert.equal((await go('?media='+id,site)).status,404);
 assert.equal((await save()).status,409);
 assert.equal((await post({p_action:'publish',p_expected:1})).status,200);
 assert.deepEqual(await live(),content);
 const partial=await go('?media='+id,site,{headers:{range:'bytes=4-7'}});
 assert.equal(partial.status,206);
 assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(4,8));
 assert.equal((await go('?media='+id,site,{headers:{range:'bytes=22-'}})).status,416);
 const event={event:'visit',device:'android',id:randomUUID()};
 assert.equal((await (await post(event,site)).json()).counted,true);
 assert.equal((await (await post(event,site)).json()).counted,false);
 const handoff={...event,event:'download',role:'marketer'};
 assert.equal((await post(handoff,site)).status,403);
 assert.equal((await post({...handoff,role:'supervisor'},web)).status,403);
 assert.equal((await (await post(handoff,web)).json()).counted,true);
 assert.equal((await read()).stats.length,2);
 const restore=await post({p_action:'restore',p_version:0,p_expected:2});
 assert.deepEqual((await restore.json()).draft,{});
 assert.deepEqual(await live(),content);
 assert.equal((await post({p_action:'publish',p_expected:3})).status,200);
 assert.deepEqual(await live(),{});
 assert.equal((await go('?media='+id,site)).status,404);
});
test('video uploads commit only after every chunk, including cross-chunk byte ranges',async()=>{
 const {upload,previewLink,serve}=await import('../netlify/downloads/media.mjs');
 const id=randomUUID()+'.mp4', store=mockStorage(), chunk=3*1024*1024;
 const first=Buffer.alloc(chunk);
 first.write('ftypisom',4);
 const part=(at,data)=>upload(store,new Request(url,{method:'POST',body:data}),new URLSearchParams({file:id,size:String(chunk+16),at:String(at)}));
 await assert.rejects(()=>part(chunk,Buffer.alloc(16)));
 assert.equal((await part(0,first)).complete,false);
 await assert.rejects(()=>previewLink(store,id));
 assert.equal((await part(chunk,Buffer.alloc(16,3))).complete,true);
 const res=await serve(store,new Request(url,{headers:{range:'bytes='+(chunk-2)+'-'+(chunk+1)}}),new URLSearchParams({media:id}),async()=>true);
 assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],[0,0,3,3]);
});

test('the public release read has one upstream, no visitor data and no draft access', async t => {
  const {downloadRequest}=await import('../netlify/downloads/service.mjs');
  const data={schema:1,apps:{marketer:{version:'1.9.4'},supervisor:{version:'1.1.3'}}};
  let reply=()=>Response.json(data);
  const calls=[];
  t.mock.method(globalThis,'fetch',async (u,opts)=>{calls.push({u,opts});return reply()});
  const read=(query='?releases=1',origin=web)=>downloadRequest(new Request(url+query,
    {headers:{origin,authorization:'Bearer test-visitor-only',cookie:'private=test'}}),{production:true});
  assert.equal((await read('?releases=1','https://invalid.example')).status,403);
  assert.equal((await read('?releases=1&media=asset')).status,400);
  assert.equal(calls.length,0);
  const r=await read();
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),data);
  assert.equal(r.headers.get('access-control-allow-origin'),web);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].u,'https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json');
  assert.equal(calls[0].opts.credentials,'omit');
  assert.equal(calls[0].opts.redirect,'error');
  assert.equal(calls[0].opts.headers,undefined);
  reply=()=>new Response('bad data');
  assert.equal(await (await read()).json(),null);
  reply=()=>new Response('x'.repeat(8193));
  assert.equal(await (await read()).json(),null);
  reply=()=>new Response(null,{status:503});
  assert.equal((await read()).status,503);
});

test('draft previews check the current session once per batch and keep each file private', async t => {
  const {downloadRequest}=await import('../netlify/downloads/service.mjs');
  const {initDownloadClient,downloadMediaURLs}=await import('../console-downloads-feed.js');
  const {startDownloadPreview}=await import('../console-downloads.js');
  const ids=Array.from({length:30},(_,i)=>randomUUID()+(i<23?'.png':'.mp4'));
  const storage=mockStorage(), requests=[], checks=[], reads=[];
  let active=0, peak=0, full=true, allowed=true;
  const store={...storage, async get(key) {
    reads.push(key);
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return storage.get(key);
  }};
  const deps={
    production:true,storage:()=>store,
    rpc:async name=>{
      checks.push(name);
      return name==='my_access'?{role:full?'full':'staff'}:{schema:1,allowed};
    },
  };
  const submit=(body,origin=dashboard)=>downloadRequest(new Request(url,{
    method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),
  }),deps);
  const batch={mediaIds:ids};
  for (const origin of [site,web,'https://unexpected.test']) assert.equal((await submit(batch,origin)).status,403);
  full=false;assert.equal((await submit(batch)).status,403);
  full=true;allowed=false;assert.equal((await submit(batch)).status,403);
  allowed=true;
  for (const mediaIds of [null,ids[0],[],[...ids,ids[0]],[ids[0],'../invalid.jpg'],[{}]]) {
    assert.equal((await submit({mediaIds})).status,400);
  }
  assert.equal((await submit({...batch,media:ids[0]})).status,400);
  assert.equal((await submit({...batch,p_action:'read'})).status,400);
  assert.equal(reads.length,0);
  for (const id of ids) storage.setJSON(id+'/ready',{size:16,key:randomUUID()});
  const missing=await submit({mediaIds:[ids[0],randomUUID()+'.png']});
  assert.equal(missing.status,404);
  assert.equal((await missing.json()).links,undefined);
  const repeated=await submit({mediaIds:[ids[0],ids[0]]});
  assert.match(repeated.headers.get('cache-control'),/no-store/);
  assert.deepEqual(Object.keys((await repeated.json()).links),[ids[0]]);
  assert.equal(reads.length,3);
  const client={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}};
  initDownloadClient(client,async (path,options)=>{
    assert.equal(path,'/api/download-page');
    assert.equal(options.headers.authorization,'Bearer fixture');
    const body=JSON.parse(options.body);requests.push(body);
    return submit(body);
  });
  const popup={postMessage:(data,target)=>sent.push({data,target})}, sent=[];
  const listener=new EventTarget();
  listener.open=()=>popup;
  global.window=listener;global.location={origin:dashboard};
  t.after(()=>{delete global.window;delete global.location;});
  const ready=(origin,source)=>listener.dispatchEvent(Object.assign(new Event('message'),{
    origin,source,data:{type:'nc-download-ready'},
  }));
  const screens=['ads','assist','basket','browse','catalog','finance','finish','gift','invite','newgoal','orders','plus',
    'price','protect','review','social','spf','switch','targets','team','test0','test1','wallet'];
  for (const n of [0,1,6,12,30]) {
    const content={
      screens:Object.fromEntries(screens.slice(0,n).map((name,i)=>[name,ids[i]])),
      founder:{id:n>23?ids[23]:''},stories:ids.slice(24,n).map(id=>({id})),
    };
    if (n===6) content.screens.orders=ids[0];
    requests.length=checks.length=reads.length=sent.length=peak=0;
    const finished=new Promise(resolve=>startDownloadPreview(content,resolve));
    ready(site,{});ready(web,popup);
    assert.equal(sent.length,0);
    ready(site,popup);
    assert.equal(await finished,'');
    assert.deepEqual(requests,n?[{mediaIds:ids.slice(0,n)}]:[]);
    assert.deepEqual(checks,n?['my_access','subscription_access']:[]);
    assert.equal(reads.length,n);
    assert.ok(peak<=4);
    assert.equal(sent.length,1);
    assert.equal(sent[0].target,site);
    const {assets}=sent[0].data;
    assert.deepEqual(Object.keys(assets),ids.slice(0,n));
    for (const id of ids.slice(0,n)) {
      const link=new URL(assets[id]);
      assert.equal(link.origin,dashboard);
      assert.equal(link.searchParams.get('media'),id);
      assert.ok(link.searchParams.get('ticket'));
    }
  }
  const link=new URL(sent[0].data.assets[ids[0]]);
  const open=()=>downloadRequest(new Request(link,{method:'HEAD',headers:{origin:site}}),deps);
  assert.equal((await open()).status,200);
  link.searchParams.set('media',ids[1]);
  assert.equal((await open()).status,403);

  // Reopening the same preview requires fresh permission and never reuses prior URLs.
  full=false;
  await assert.rejects(downloadMediaURLs([ids[0]]), {status:403});
  for (const links of [{}, {[ids[0]]:link.href}, {[ids[0]]:'https://unexpected.test'+link.pathname+link.search}]) {
    initDownloadClient(client,async()=>Response.json({links}));
    await assert.rejects(downloadMediaURLs([ids[0]]),/invalid_preview_link/);
  }
});
