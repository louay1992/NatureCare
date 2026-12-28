// What the console tells the person (console-feedback.js): one translator for every failure, put around the requests of the
// Supabase client, so that no section can show «TypeError: Failed to fetch», a page of HTML or a PostgreSQL sentence.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const feedback=()=>import('../console-feedback.js');
const LATIN=/[A-Za-z]{2,}/;
const reads=text=>{assert.match(text,/[\u0600-\u06FF]/);assert.doesNotMatch(text,LATIN);return text;};

// The client the console really uses, over a network this test decides.
const supabase=vm.runInThisContext('(function(){'+fs.readFileSync(path.join(root,'vendor/supabase.js'),'utf8')+';return supabase})()');
async function client(answer,options){
 const {arabicFetch}=await feedback(),sent=[];
 const send=async(url,init)=>{sent.push(String(url));const r=await answer(String(url),init,sent.length);if(r instanceof Error)throw r;return r;};
 return {sent,api:supabase.createClient('https://project.example','anon',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:arabicFetch(send,options)}})};
}
const json=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const html=status=>new Response('<html><head><title>502 Bad Gateway</title></head><body><center>nginx</center></body></html>',{status,headers:{'content-type':'text/html'}});
const limit=()=>Object.assign(new TypeError('Network request failed'),{code:'ABORT_ERR'});

test('the translator names the known failures, keeps the server’s Arabic and gives the caller’s words for the rest',async()=>{
 const {arabicError}=await feedback();
 assert.equal(arabicError({code:'P0001',message:'الكمية غير متاحة في المستودع.'},'بديل'),'الكمية غير متاحة في المستودع.');
 for(const error of [new TypeError('Failed to fetch'),new TypeError('NetworkError when attempting to fetch resource.'),new TypeError('Load failed'),{message:'TypeError: Failed to fetch'},{message:'Failed to send a request to the Edge Function'}])
  assert.match(reads(arabicError(error,'بديل')),/تعذّر الاتصال بالخادم/);
 assert.match(reads(arabicError(limit())),/تأخر جواب الخادم/);
 assert.match(reads(arabicError({code:'57014',message:'canceling statement due to statement timeout'})),/أطول من المسموح/);
 for(const error of [{message:'<html><title>504</title>'},{status:503,message:'upstream'},{status:502},{context:{status:504},message:'Edge Function returned a non-2xx status code'}])
  assert.match(reads(arabicError(error,'بديل')),/الخادم لا يستجيب/);
 for(const error of [{code:'PGRST301',message:'JWT expired'},{code:'PGRST303',message:'JWT expired'},{status:401,message:'Invalid API key'}])assert.match(reads(arabicError(error)),/انتهت جلسة الدخول/);
 for(const error of [{code:'42501',message:'permission denied for table orders'},{message:'new row violates row-level security policy'}])assert.match(reads(arabicError(error)),/صلاحية/);
 assert.match(reads(arabicError({status:429,message:'Too Many Requests'})),/يلزم انتظار دقيقة/);
 assert.match(reads(arabicError({code:'23505',message:'duplicate key value violates unique constraint'},'تعذّر حفظ العرض.')),/مسجّلة من قبل/);
 for(const error of [new TypeError("Cannot read properties of undefined (reading 'id')"),'boom',null,undefined])
  assert.equal(arabicError(error,'تعذّر حفظ العرض.'),'تعذّر حفظ العرض.');
 reads(arabicError(null));
});

test('a write that got no answer says that its result is unknown and what to check',async()=>{
 const {arabicError}=await feedback();
 for(const error of [new TypeError('Failed to fetch'),limit(),{status:504,message:'<html>'}]){
  const text=reads(arabicError(error,'بديل',{write:true}));
  assert.match(text,/لم يصل جواب الخادم/);assert.match(text,/لا يُعرف/);assert.match(text,/يلزم تحديث القسم والتحقق منه/);
 }
 // The database undid what it had begun, and these were refused before anything was written.
 assert.match(reads(arabicError({code:'57014',message:'x'},'',{write:true})),/لم يُنفَّذ/);
 assert.doesNotMatch(arabicError({code:'42501',message:'x'},'',{write:true}),/لا يُعرف/);
});

test('an Arabic error keeps the original for diagnostics and the code for the checks that read it',async()=>{
 const {arabicFailure,rawText,missingFunction}=await feedback();
 const e=arabicFailure({code:'PGRST202',message:'Could not find the function public.x in the schema cache',details:'d',status:404},'تعذّر التحميل.');
 assert.ok(e instanceof Error);assert.equal(e.message,'تعذّر التحميل.');assert.equal(e.code,'PGRST202');assert.equal(e.details,'d');
 assert.match(rawText(e),/Could not find the function/);assert.equal(missingFunction(e),true);
 assert.equal(missingFunction(arabicFailure({code:'P0001',message:'مرفوض'},'')),false);
 assert.equal(rawText(arabicFailure(new TypeError('Failed to fetch'),'')),'Failed to fetch');
 // Translated twice, it is still the first original.
 assert.match(rawText(arabicFailure(e,'آخر')),/Could not find the function/);
});

test('every request that fails on the way reaches the section in Arabic, whichever way it failed',async()=>{
 for(const [name,answer] of Object.entries({limit:()=>limit(),page:()=>html(502),gateway:()=>html(504),slow:()=>json(500,{code:'57014',message:'canceling statement due to statement timeout',details:null,hint:null}),
  expired:()=>json(401,{code:'PGRST303',message:'JWT expired',details:null,hint:null}),denied:()=>json(403,{code:'42501',message:'permission denied for function x',details:null,hint:null}),
  portal:()=>html(200),many:()=>new Response('Too many requests',{status:429})})){
  const {api}=await client(answer);
  for(const [call,run] of [['read',()=>api.rpc('admin_products')],['write',()=>api.rpc('admin_save_offer',{p:1})],['table',()=>api.from('captains').select('id')],['insert',()=>api.from('captains').insert({name:'x'})]]){
   const r=await run();assert.ok(r.error,name+' '+call);reads(r.error.message);
   if(['limit','page','gateway','portal'].includes(name))(['write','insert'].includes(call)?assert.match:assert.doesNotMatch)(r.error.message,/لا يُعرف/,name+' '+call);
   assert.equal(r.data,null);
  }
 }
});

test('what the console and the client decide on is as it was: codes, statuses, retries, aborts and the server’s own words',async()=>{
 const {rawText}=await feedback();
 const say=async(answer,run,options)=>{const c=await client(answer,options),r=await run(c.api);return {...r,sent:c.sent.length};};
 const one=api=>api.rpc('admin_save_offer',{p:1});
 let r=await say(()=>json(400,{code:'P0001',message:'السعر أقل من الكلفة',details:null,hint:null}),one);
 assert.deepEqual([r.error.code,r.error.message,r.status],['P0001','السعر أقل من الكلفة',400]);
 r=await say(()=>json(409,{code:'23505',message:'duplicate key value violates unique constraint "x"',details:'Key',hint:null}),one);
 assert.deepEqual([r.error.code,r.error.details,rawText(r.error)],['23505','Key','duplicate key value violates unique constraint "x"']);assert.match(r.error.message,/مسجّلة من قبل/);
 r=await say(()=>json(404,{code:'PGRST202',message:'Could not find the function public.x',details:null,hint:null}),one);
 assert.equal(r.error.code,'PGRST202');assert.match(r.error.message,/Could not find/);
 r=await say(()=>json(403,{code:'42501',message:'TELECOM_SCOPE'}),one);assert.equal(r.error.message,'TELECOM_SCOPE');
 r=await say(()=>json(500,{code:'57014',message:'canceling statement due to statement timeout'}),one);
 assert.deepEqual([r.error.code,r.status],['57014',500]);assert.match(rawText(r.error),/statement timeout/);
 // Without a code, a refusal is never taken for a decision of the server (console-invest.js, telecom, returns).
 for(const answer of [()=>html(502),()=>limit()]){r=await say(answer,one);assert.ok(!r.error.code);assert.equal(r.sent,1);}
 // A read answered 503 is sent again by the client itself, and then succeeds; a write never is.
 r=await say((_u,_i,n)=>n===1?new Response('<html>',{status:503,headers:{'retry-after':'0'}}):json(200,[{id:1}]),api=>api.from('captains').select('id'));
 assert.deepEqual([r.data,r.sent],[[{id:1}],2]);
 r=await say(()=>new Response('<html>',{status:503,headers:{'retry-after':'0'}}),one);assert.equal(r.sent,1);
 r=await say((_u,_i,n)=>n===1?new TypeError('Failed to fetch'):json(200,[]),api=>api.from('captains').select('id'));assert.deepEqual([r.data,r.sent],[[],2]);
 // The caller's own abort stays one.
 const stop=new AbortController();stop.abort();
 r=await say((_u,init)=>{throw new DOMException('Aborted','AbortError');},api=>api.rpc('admin_products').abortSignal(stop.signal));assert.match(r.error.message,/AbortError/);
 // A list that is empty or answered normally is not touched.
 r=await say(()=>new Response('[]',{status:200}),api=>api.from('captains').select('id'));assert.deepEqual(r.data,[]);
 r=await say(()=>new Response(null,{status:204}),one);assert.equal(r.error,null);
});

test('the sign-in and the functions of the project are left to the client, and files speak Arabic',async()=>{
 let c=await client(()=>new TypeError('Failed to fetch'));
 const {error}=await c.api.auth.signInWithPassword({email:'a@example.test',password:'x'});assert.equal(error.name,'AuthRetryableFetchError');
 const f=await c.api.functions.invoke('admin-ai',{body:{}});assert.equal(f.error.name,'FunctionsFetchError');
 const up=await c.api.storage.from('media').upload('a.png',new Blob(['x']));reads(up.error.message);assert.match(up.error.message,/لا يُعرف/);
 c=await client(()=>html(502));reads((await c.api.storage.from('media').upload('a.png',new Blob(['x']))).error.message);
 c=await client(()=>json(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'}));
 const again=await c.api.storage.from('media').upload('a.png',new Blob(['x']));assert.match(again.error.message,/already exists/);assert.equal(again.error.statusCode,'409');
});

test('a service that failed says its own Arabic, a refusal it can name, or the words of the section that called it',async()=>{
 const {serviceError}=await feedback();
 const words='تعذّر تأكيد إرسال الدعوة. حدّث القائمة قبل إعادة المحاولة.';
 const answered=(status,body)=>Object.assign(new Error('Edge Function returned a non-2xx status code'),{name:'FunctionsHttpError',context:body instanceof Response?body:json(status,body)});
 assert.equal(await serviceError(answered(400,{error:'هذا البريد مستخدم.'}),words),'هذا البريد مستخدم.');
 assert.equal(await serviceError(answered(400,{error:'ADS_META',message:'لم تكتمل صلاحيات Meta.'}),words),'لم تكتمل صلاحيات Meta.');
 assert.equal(await serviceError(answered(401,{code:401,message:'Invalid JWT'}),words),'انتهت جلسة الدخول: يلزم تحديث الصفحة وتسجيل الدخول من جديد.');
 assert.equal(await serviceError(answered(429,{message:'Too many requests'}),words),'طلبات كثيرة في وقت قصير: يلزم انتظار دقيقة ثم إعادة المحاولة.');
 // No answer, or an answer nobody can read: only the section knows what to check before a second try.
 for(const error of [answered(502,html(502)),answered(504,{code:'TIMEOUT',message:'upstream request timeout'}),answered(500,{error:'internal error'}),Object.assign(new Error('Failed to send a request to the Edge Function'),{name:'FunctionsFetchError',context:new TypeError('Failed to fetch')}),undefined])
  assert.equal(await serviceError(error,words),words);
});

test('a request that could not leave because the browser is offline says that nothing was sent',async()=>{
 const {api}=await client(()=>new TypeError('Failed to fetch'),{online:()=>false});
 const r=await api.rpc('admin_save_offer',{p:1});reads(r.error.message);assert.match(r.error.message,/لم يُرسل/);assert.doesNotMatch(r.error.message,/لا يُعرف/);
});

// The words of a lost write differ from those of a lost read, so the boundary has to know which it was. The database says
// it: a STABLE function only reads. A new function the console calls fails here until it is told apart.
test('the console tells its reads from its writes as the database does',async()=>{
 const {writes}=await feedback(),kind={};
 const dir=path.join(root,'supabase/migrations');
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
  const sql=fs.readFileSync(path.join(dir,file),'utf8');
  for(const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z_0-9]+)\s*\(([\s\S]*?)\bas\s+(\$[a-z_]*\$|')/gi))kind[m[1]]=/\b(stable|immutable)\b/i.test(m[2]);
  for(const m of sql.matchAll(/alter\s+function\s+(?:public\.)?([a-z_0-9]+)\s*\([^;]*?\)\s*(stable|volatile)/gi))kind[m[1]]=m[2].toLowerCase()==='stable';
 }
 const source=fs.readdirSync(root).filter(f=>/^console.*\.js$/.test(f)).map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
 const called=[...new Set([...source.matchAll(/['"`]([a-z]+(?:_[a-z0-9]+)+)['"`]/g)].map(m=>m[1]))].filter(name=>name in kind);
 assert.ok(called.length>200);
 // These answer with a list or a state in a function that may also write (it logs, or its action decides).
 const READS={admin_offers:null,admin_team_challenges:null,admin_leadership_code_check:{p_kind:'team'},telecom_access:null,telecom_panel:{p_tab:'numbers'},express_report:{p_action:'summary'},
  express_admin:{p_action:'read'},owner_intros:{p_action:'list'},owner_tsa:{p_action:'list',p_input:{}},exchange_api:{p_action:'context',p_data:{}},ads_partner_owner:{p_action:'list'},ads_partner_settlement:{p_action:'preview'},
  peer_transfer_settings:{p_settings:null},peer_transfer_captain_policy:{p_captain:null,p_policy:null},invest_admin_settings:{p_settings:null},admin_product_prices_save:{p_items:[],p_request:null,p_preview:true}};
 const ask=(name,body,method='POST')=>writes('https://p.example/rest/v1/rpc/'+name,{method,body:body?JSON.stringify(body):undefined});
 const wrong=[];
 for(const name of called){
  if(kind[name]&&ask(name,{p_x:1}))wrong.push('read taken for a write: '+name);
  if(!kind[name]&&!(name in READS)&&!ask(name,{p_x:1}))wrong.push('write taken for a read: '+name);
 }
 for(const [name,body] of Object.entries(READS))if(ask(name,body))wrong.push('read taken for a write: '+name);
 for(const [name,body] of [['express_admin',{p_action:'settle'}],['owner_intros',{p_action:'publish'}],['exchange_api',{p_action:'submit'}],['peer_transfer_settings',{p_settings:{a:1}}],['invest_admin_settings',{p_settings:{revision:1}}],['ads_partner_owner',{p_action:'invite'}],['admin_product_prices_save',{p_items:[],p_request:'r',p_preview:false}]])
  if(!ask(name,body))wrong.push('write taken for a read: '+name);
 assert.deepEqual(wrong,[]);
 assert.equal(ask('admin_save_offer',null,'GET'),false);
 assert.equal(writes('https://p.example/rest/v1/captains?select=id'),false);
 assert.equal(writes('https://p.example/rest/v1/captains',{method:'PATCH'}),true);
 assert.equal(writes('https://p.example/storage/v1/object/media/a.png',{method:'POST'}),true);
 assert.equal(writes('https://p.example/storage/v1/object/sign/media/a.png',{method:'POST'}),false);
});

test('leaving asks once, whoever has unsaved work, and only drops it after a yes',async()=>{
 const {createLeaveGuard}=await feedback();
 const asked=[],dropped=[];let answer=false,open=false,draft=false;
 const guard=createLeaveGuard(async(...words)=>{asked.push(words);return answer;});
 assert.equal(await guard.ask(),true);assert.deepEqual(asked,[]);
 guard.add('sheet',{dirty:()=>open,discard:()=>{dropped.push('sheet');open=false;}});
 const remove=guard.add('draft',{dirty:()=>draft,discard:()=>{dropped.push('draft');draft=false;}});
 assert.equal(guard.dirty(),false);assert.equal(await guard.ask(),true);
 open=true;assert.equal(guard.dirty(),true);
 assert.equal(await guard.ask(),false);assert.deepEqual(dropped,[]);
 assert.deepEqual(asked,[['مغادرة التعديل؟','لديك تعديلات لم تُحفظ. يمكنك إكمالها أو المغادرة دون حفظ.','مغادرة دون حفظ','danger',{back:'متابعة التعديل'}]]);
 // Two ways out at once (a link and the browser's back) ask one question.
 draft=true;answer=true;
 assert.deepEqual(await Promise.all([guard.ask(),guard.ask()]),[true,true]);assert.equal(asked.length,2);
 assert.deepEqual(dropped,['sheet','draft']);assert.equal(guard.dirty(),false);
 draft=true;remove();assert.equal(guard.dirty(),false);
 // A section drawn again replaces its own entry, and the old one's remover does not take the new one away.
 const first=guard.add('goals',{dirty:()=>false});guard.add('goals',{dirty:()=>true});first();assert.equal(guard.dirty(),true);
 // A check that fails never traps the person in the page.
 const broken=createLeaveGuard(async()=>true);broken.add('x',{dirty:()=>{throw Error('gone');}});assert.equal(broken.dirty(),false);
});
