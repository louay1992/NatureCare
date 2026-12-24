// /api/health (netlify/health.mjs): what an uptime service and health.html read. One answer names every part of the server,
// and a part that is down never hides the others or keeps the answer waiting.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const config={supabaseUrl:'https://example.supabase.co',supabaseAnonKey:'sb_publishable_test'};
const json=(status,body)=>new Response(JSON.stringify(body),{status});
const up=url=>url.includes('/rest/')?json(200,{ok:true,maintenance:false,scheduler:'ok',connections:'ok'}):json(200,{});
const state=(answer,name)=>answer.parts.find(p=>p.name===name)?.state;

test('every part answers: ok, with each part and its time',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const answer=await checkHealth({config,fetch:async url=>up(String(url))});
 assert.equal(answer.ok,true);
 assert.deepEqual(answer.parts.map(p=>[p.name,p.state]),[['database','ok'],['accounts','ok'],['files','ok'],['functions','ok'],['jobs','ok']]);
 assert.ok(answer.parts.every(p=>Number.isFinite(p.ms)));
});

test('a part that refuses the connection is down, and the others still answer',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const answer=await checkHealth({config,fetch:async url=>{if(String(url).includes('/storage/'))throw Error('refused');return up(String(url));}}).catch(()=>null);
 assert.equal(answer&&state(answer,'files'),'down');
 assert.equal(state(answer,'database'),'ok');
});

test('only the database or the accounts take the whole service down; late jobs and missing figures are said beside it',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const without=(part,rest)=>checkHealth({config,fetch:async url=>String(url).includes(part)?json(503,{}):rest&&String(url).includes('/rest/')?json(200,rest):up(String(url))});
 assert.deepEqual([(await without('/rest/')).ok,(await without('/auth/')).ok,(await without('/storage/')).ok,(await without('/functions/')).ok],[false,false,true,true]);
 const late=await without('nothing',{ok:true,maintenance:true,scheduler:'late',connections:'high'});
 assert.deepEqual([late.ok,late.maintenance,state(late,'jobs'),state(late,'database')],[true,true,'late','high']);
 assert.equal(state(await without('/rest/'),'jobs'),'unknown');
});

test('a part that hangs is given up after the time limit',async()=>{
 const {checkHealth}=await import('../netlify/health.mjs');
 const hang=(url,init)=>new Promise((_,no)=>init?.signal?.addEventListener('abort',()=>no(init.signal.reason)));
 const answer=await Promise.race([checkHealth({config,timeout:30,fetch:(url,init)=>String(url).includes('/storage/')?hang(url,init):Promise.resolve(up(String(url)))}),
  new Promise(done=>setTimeout(done,1000,{parts:[]}))]);
 assert.equal(state(answer,'files'),'down');
});
