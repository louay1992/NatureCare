const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

const orderId=id(102), decisionId=id(103);
const mini='gpt-5.4-mini-2026-03-17', luna='gpt-6-luna';
const timestamp='2026-12-05T07:15:00Z';
const order={
 id:orderId,number:'1642',status:'assigned',status_at:timestamp,at:timestamp,assigned:true,type:'delivery',
 decision:{id:decisionId,reason:'address',at:timestamp},
 followup:{kind:'postpone',confirmed:false,deliver_from:'2026-12-05T09:00:00Z',deliver_to:'2026-12-05T10:00:00Z'},
 reserved:{units:0},payment:{method:'cash',status:'due'},
 holds:[{product_id:id(207),product:'كريم مثال',warehouse_id:id(300),warehouse:'مستودع المزة',
   short:3,source_available:2,eta:'2026-12-06T09:00:00Z',incoming:0,transferable:true}],
 source:{id:id(301),name:'المستودع الرئيسي'},
};

async function fixture({role='full',owner=false,model,consultant,selected=mini,quota=true,rpc,reportFetch}={}){
 const {createAdminAiHandler}=await import('../supabase/functions/admin-ai/handler.js');
 const calls=[],telemetry=[];
 const handler=createAdminAiHandler({origin:'https://example.test',enabled:true,now:()=>timestamp,interpret:model,consultant,reportFetch,
  modelRpc:model||consultant?async(name,args)=>{
   telemetry.push([name,args]);
   return name==='admin_ai_begin_model_call'&&quota?{id:id(701),model:selected}:name==='admin_ai_confirm_model_call';
  }:undefined,
  session:async token=>token==='valid-session'?async(name,args)=>{
   calls.push([name,args]);
   if(name==='my_access')return {role,is_owner:owner};
   if(name==='admin_ai_order_snapshot')return order;
   if(rpc)return rpc(name,args);
   return {items:[]};
  }:null,
 });
 const post=(body,{origin='https://example.test',token='valid-session'}={})=>handler(new Request('https://api.example.test/admin-ai',{
  method:'POST',headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),
 }));
 return {post,calls,telemetry};
}

test('admin agent refuses expired sessions, foreign origins, and all scoped roles before opening any records',async()=>{
 for(const role of ['staff','none']){
  const {post,calls}=await fixture({role});
  assert.equal((await post({question:'#1642'})).status,403);
  assert.deepEqual(calls.map(x=>x[0]),['my_access']);
 }
 const {post,calls}=await fixture();
 assert.equal((await post({question:'#1642'},{token:'expired'})).status,401);
 assert.equal((await post({question:'#1642'},{origin:'https://other.example.test'})).status,403);
 assert.equal((await post({action:'change_balance',reference:orderId})).status,400);
 assert.equal((await post({action:'order',reference:'name'})).status,400);
 assert.equal((await post({question:'a'.repeat(401)})).status,400);
 assert.ok(calls.every(x=>x[0]==='my_access'));
});

test('one exact order reference, context follow-up, and draft only with evidence from the source snapshot',async()=>{
 const {post,calls}=await fixture();
 const first=await (await post({question:'ليش الطلب #١٦٤٢ واقف؟'})).json();
 assert.equal(first.order.id,orderId);
 assert.match(first.lead,/الإدارة/);
 assert.ok(first.evidence.some(x=>x.title==='موعد تأجيل مقترح'));
 assert.ok(first.evidence.some(x=>x.source.kind==='open-decision'&&x.source.id===decisionId));
 assert.deepEqual(calls.at(-1),['admin_ai_order_snapshot',{p_ref:'1642',p_supply:false}]);
 const reply=await (await post({question:'جهّز مسودة رد للكابتن',context:orderId})).json();
 assert.equal(reply.draft.decision,decisionId);
 assert.match(reply.draft.text,/تأكيد العنوان/);
 assert.ok(!calls.some(([name])=>name.includes('answer')||name.includes('save')));
 const transfer=await (await post({action:'transfer',reference:orderId})).json();
 assert.deepEqual(calls.at(-1),['admin_ai_order_snapshot',{p_ref:orderId,p_supply:true}]);
 assert.equal(transfer.draft.items[0].qty,2);
 assert.equal(transfer.draft.items[0].short,3);
 const fromExplicitOrder=await (await post({action:'order',reference:'۱۶۴۲',question:'#1642'})).json();
 assert.equal(fromExplicitOrder.order.number,'1642');
 const before=calls.length;
 const multiple=await (await post({question:'قارن الطلب #1642 و1643'})).json();
 assert.match(multiple.lead,/أكتر من رقم/);
 assert.equal(calls.length,before+1);
});

test('brief shows partial data, real zero counts, and source-bound comparison and links',async()=>{
 const {post}=await fixture({rpc:async name=>{
  if(name==='admin_attention')return {items:[{id:'stale',count:3,oldest:timestamp,route:'untrusted'}]};
  if(name==='admin_stock_attention')throw Error('offline');
  if(name==='admin_home_trends')return {to:'2026-12-05',series:[{day:'2026-12-05',created:4,delivered:0,collected:0}],
   currency:'ل.س',yesterday:{created:2,delivered:2,collected:150}};
  throw Error('unexpected '+name);
 }});
 const brief=await (await post({action:'brief'})).json();
 assert.deepEqual(brief.unavailable,['المخزون والتوريد']);
 assert.equal(brief.metrics.delivered,0);
 assert.equal(brief.metrics.yesterday.collected,150);
 assert.equal(brief.evidence[0].source.kind,'orders-stale');
 assert.equal(brief.retry,true);
 assert.match(brief.evidence[0].detail,/الأقدم|أقدم/);
});

test('optional model disambiguates a question with bounded output and handles an exhausted monthly budget',async()=>{
 const {createOpenAiInterpreter}=await import('../supabase/functions/admin-ai/openai.js');
 let invocations=0;
 const model=createOpenAiInterpreter('fixture-key',async(url,request)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  const sent=JSON.parse(request.body);
  assert.equal(sent.model,luna);
  assert.equal(sent.service_tier,'default');
  assert.equal(sent.store,false);
  assert.equal(sent.text.format.strict,true);
  assert.doesNotMatch(sent.input,/test@example|0999|example\.test/);
  assert.ok(sent.max_output_tokens<=96);
  invocations++;
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"intent":"order"}'}]}],
   usage:{input_tokens:250,input_tokens_details:{cached_tokens:100},output_tokens:12,total_tokens:262}});
 });
 const question='فهمني مسار المعاملة المفتوحة يا وكيل؟ ٠٩٩٩٠٠٠١٠٠ test@example.test https://example.test';
 const withModel=await fixture({model,selected:luna});
 assert.equal((await (await withModel.post({question,context:orderId})).json()).order.id,orderId);
 assert.deepEqual(withModel.calls.map(x=>x[0]),['my_access','admin_ai_order_snapshot']);
 assert.deepEqual(withModel.telemetry,[['admin_ai_begin_model_call',undefined],
  ['admin_ai_confirm_model_call',{p_id:id(701),p_input:250,p_cached:100,p_output:12,p_classified:true}]]);
 const capped=await fixture({model,quota:false});
 assert.equal((await (await capped.post({question,context:orderId})).json()).intent,'help');
 assert.equal(invocations,1);
});

test('model failures keep the assistant usable and preserve available token counts',async()=>{
 const {createOpenAiInterpreter}=await import('../supabase/functions/admin-ai/openai.js');
 const question='فهمني مسار المعاملة المفتوحة يا وكيل؟';
 const withModel=await fixture({model:createOpenAiInterpreter('fixture-key',async()=>Response.json({
  status:'incomplete',usage:{input_tokens:250,output_tokens:0},output:[],
 }))});
 assert.equal((await (await withModel.post({question})).json()).intent,'help');
 assert.deepEqual(withModel.telemetry.at(-1),['admin_ai_confirm_model_call',{
  p_id:id(701),p_input:250,p_cached:0,p_output:0,p_classified:false,
 }]);
 const offline=await fixture({model:async()=>{throw Error('provider offline');}});
 assert.equal((await (await offline.post({question})).json()).intent,'help');
 assert.deepEqual(offline.telemetry.at(-1),['admin_ai_confirm_model_call',{
  p_id:id(701),p_input:null,p_cached:null,p_output:null,p_classified:false,
 }]);
 assert.equal((await offline.post({action:'brief'})).status,200);
 assert.equal(offline.telemetry.length,2);
});

test('the owner can view usage and choose a catalog model while the key is pending',async()=>{
 const read={operation:'settings',previous:true},write={operation:'set-model',model:luna};
 const regular=await fixture();
 for(const command of [read,write])assert.equal((await regular.post(command)).status,403);
 assert.ok(regular.calls.every(([name])=>name==='my_access'));
 const account=await fixture({owner:true,rpc:async(name,args)=>{
  if(name==='admin_ai_model_settings')return {selected:mini,previous:args.p_previous};
  if(name==='admin_ai_set_model'&&args.p_model===luna)return {selected:luna};
  throw {code:'22023'};
 }});
 assert.deepEqual(await (await account.post(read)).json(),{selected:mini,previous:true,configured:false,version:1});
 assert.equal((await (await account.post(write)).json()).selected,luna);
 assert.equal((await account.post({operation:'set-model',model:'unknown'})).status,400);
 assert.equal((await account.post({operation:'set-model',model:'https://other.example.test'})).status,400);
 assert.deepEqual(account.telemetry,[]);
});

test('owner consultation answers a general follow-up without loading business data',async()=>{
 const {createOpenAiConsultant}=await import('../supabase/functions/admin-ai/openai.js');
 const provider=createOpenAiConsultant('fixture-key',async(_url,request)=>{
  const sent=JSON.parse(request.body), input=JSON.parse(sent.input);
  assert.equal(sent.tools,undefined);
  assert.equal(sent.store,false);
  assert.equal(input.history.length,1);
  assert.doesNotMatch(JSON.stringify(input),/person@example\.test|sk-proj-ABCDEF0123456789/);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({
   kind:'general',reply:'فكرة أولى\nفكرة ثانية',action:'help',topics:[],days:7,
  })}]}],usage:{input_tokens:245,output_tokens:42}});
 });
 const {post,calls,telemetry}=await fixture({owner:true,consultant:provider});
 const answer=await (await post({question:'اكتب رد قصير فكاهي عن فكرة خارج الشركة',history:[
  {question:'بدي أفكار لمسابقة',reply:'أرسلت مسودة إلى person@example.test ويمكن حذف sk-proj-ABCDEF0123456789'},
 ]})).json();
 assert.equal(answer.intent,'general');
 assert.equal(answer.lead,'فكرة أولى\nفكرة ثانية');
 assert.deepEqual(calls.map(([name])=>name),['my_access']);
 assert.equal(telemetry.length,2);
});

test('owner analysis reads approved reports only and projects figures without customer or account data',async()=>{
 const {createOpenAiConsultant}=await import('../supabase/functions/admin-ai/openai.js');
 const bodies=[];
 const provider=createOpenAiConsultant('fixture-key',async(_url,request)=>{
  const sent=JSON.parse(request.body);
  bodies.push(sent);
  const answer=bodies.length===1 ? JSON.stringify({kind:'reports',reply:'',action:'help',
   topics:['sales','stock','teams','admin_delete_collection','sales'],days:30}) : 'الطلبات 12، ومن الأفضل مراجعة التوريد.';
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:answer}]}],
   usage:{input_tokens:250,output_tokens:40}});
 });
 const account=await fixture({owner:true,consultant:provider,rpc:async (name,args)=>{
  if(name==='admin_home_trends'){
   assert.deepEqual(args,{p_days:30});
   return {series:[{day:'2026-12-05',created:3,delivered:2,collected:140,customer:'confidential-customer'}],
    totals:{created:12,created_delivered:6,delivered:8,collected:220,rawBalance:'private-note'}};
  }
  if(name==='admin_stock_attention')return {counts:{held_orders:3,open_requests:2,urgent_requests:1},
   holds:[{customer_name:'private-customer',phone:'0999999999',note:'do not send account details'}]};
  if(name==='admin_team_directory')throw Error('offline');
  throw Error('unapproved RPC');
 }});
 const body=await (await account.post({question:'حلل الطلبات والمخزون والفرق آخر 30 يوم'})).json();
 assert.equal(body.intent,'analysis');
 assert.equal(body.evidence.length,2);
 assert.deepEqual(body.unavailable,['الفرق والمسوّقات']);
 assert.equal(body.evidence[0].source.route,'home');
 assert.equal(body.evidence[1].source.route,'stock');
 const facts=JSON.parse(bodies[1].input);
 assert.equal(facts.sources[0].metrics[0].value,12);
 assert.equal(facts.sources[1].metrics[1].value,2);
 assert.doesNotMatch(bodies[1].input,/confidential-customer|private-note|private-customer|0999999999/);
 assert.ok(bodies.every(request=>request.tools===undefined));
 assert.equal(account.telemetry.length,4);
 assert.ok(!account.calls.some(([name])=>name==='admin_delete_collection'));
});

test('the shipping report reads the shipping captains\' balances, not company dues the administration no longer settles',async()=>{
 const {readReports}=await import('../supabase/functions/admin-ai/reports.js');
 const {reports}=await readReports(async name=>{
  if(name==='admin_shipping_overview')return {companies:[{active:true,in_flight:2},{active:false,in_flight:1}],
   officers:[{captain_id:'c1',name:'private-captain',shipping_balance:300},{captain_id:'c2',name:'other-captain',shipping_balance:200}]};
  throw Error('unapproved RPC');
 },['shipping'],7,'كم أرصدة الشحن على الكباتن؟');
 assert.deepEqual(reports[0].metrics.map(m=>[m.label,m.value]),
  [['شركات شحن فعالة',1],['شحنات قيد التوصيل',3],['كباتن الشحن',2],['أرصدة الشحن المستحقة على الكباتن',500]]);
 assert.doesNotMatch(JSON.stringify(reports),/private-captain|other-captain/);
});

test('a delivered shipping order: the assistant says who owes its price from what the order carries',async()=>{
 const {explainOrder}=await import('../supabase/functions/admin-ai/logic.js');
 const at='2026-12-05T07:15:00Z';
 const said=payment=>explainOrder({id:'o1',number:'1700',status:'delivered',status_at:at,at,type:'shipping',shipping_stage:'delivered_by_carrier',
  holds:[],payment:{method:'carrier',currency:'ل.س',...payment}}).evidence.find(e=>e.title==='حالة الدفع والتحصيل')?.detail;
 assert.match(said({status:'settled',amount:140,owed:100}),/رصيد الشحن لدى الكابتن/);
 assert.match(said({status:'settled',amount:0,owed:0}),/مدفوع مسبقاً/);
 assert.match(said({status:'settled',amount:140,owed:0}),/سوّته الإدارة مع شركة الشحن سابقاً/);
});

test('a shipping order the customer sent back after delivery: the assistant says nothing is owed for it',async()=>{
 const {explainOrder}=await import('../supabase/functions/admin-ai/logic.js');
 const at='2026-12-05T07:15:00Z';
 const said=payment=>explainOrder({id:'o2',number:'1701',status:'returned',status_at:at,at,type:'shipping',shipping_stage:'return_received',
  holds:[],payment:{method:'carrier',currency:'ل.س',status:'settled',owed:0,...payment}}).evidence.find(e=>e.title==='حالة الدفع والتحصيل')?.detail;
 for(const amount of [15,0,140]){
  assert.match(said({amount}),/رجع الطلب/);
  assert.doesNotMatch(said({amount}),/سوّته الإدارة|مدفوع مسبقاً/);
 }
});

test('web research uses a capped public tool, meters search actions and shows safe citation links',async()=>{
 const {createOpenAiConsultant}=await import('../supabase/functions/admin-ai/openai.js');
 const provider=createOpenAiConsultant('fixture-key',async(_url,request)=>{
  const sent=JSON.parse(request.body);
  assert.equal(sent.model,mini);
  assert.equal(sent.tool_choice,'required');
  assert.equal(sent.max_tool_calls,3);
  assert.deepEqual(sent.tools,[{type:'web_search'}]);
  assert.doesNotMatch(sent.input,/active_order|public\.example\.test|private history|0999999999/);
  return Response.json({status:'completed',usage:{input_tokens:200,output_tokens:35},
   output:[{type:'web_search_call',action:{type:'search'}},{type:'web_search_call',action:{type:'open_page'}},
    {type:'web_search_call',action:{type:'search'}},{type:'message',content:[{type:'output_text',text:'إليك النتيجة.',annotations:[
     {type:'url_citation',url:'https://www.example.org/article',title:'مصدر',end_index:13},
     {type:'url_citation',url:'javascript:alert(1)',title:'مرفوض',end_index:13},
     {type:'url_citation',url:'https://127.0.0.1/test',title:'مرفوض',end_index:13},
    ]}]}]});
 });
 const input={question:'ابحث عن اتجاه خارجي. https://public.example.test 0999999999',mode:'research',
  history:[{question:'private history',reply:'وتفاصيل'}]};
 const denied=await fixture({consultant:provider});
 assert.equal((await denied.post(input)).status,403);
 assert.deepEqual(denied.telemetry,[]);
 const account=await fixture({owner:true,consultant:provider});
 const answer=await (await account.post(input)).json();
 assert.equal(answer.intent,'research');
 assert.deepEqual(answer.citations,[{url:'https://www.example.org/article',title:'مصدر',at:13}]);
 assert.deepEqual(account.calls.map(x=>x[0]),['my_access']);
 assert.deepEqual(account.telemetry.at(-1),['admin_ai_confirm_model_call',{
  p_id:id(701),p_input:200,p_cached:0,p_output:35,p_classified:true,p_web_searches:2,
 }]);
});

test('project questions read approved repository documentation and return source links',async()=>{
 let requested=[];
 const {post,calls}=await fixture({owner:true,consultant:{
  plan:async()=>({usage:{input:100,cached:5,output:20},plan:{kind:'reports', topics:['project'], days:7}}),
  answer:async(_model,_question,facts)=>{
   assert.equal(facts.sources[0].documents[0].title,'خريطة مشروع NatureCare');
   assert.match(facts.sources[0].documents[0].excerpts.join(' '),/تطبيق المسوّقة/);
   return {usage:{input:100,cached:5,output:20},reply:'من خريطة المشروع يمكن متابعة تطبيق المسوّقة ولوحة الإدارة.'};
  },
 },reportFetch:async(url,request)=>{
  requested.push(url);
  assert.equal(request.redirect,'error');
  return new Response('## تطبيق المسوّقة\nوصف لوحة الإدارة وفريق المسوّقات.');
 }});
 const answer=await (await post({question:'كيف تصميم تطبيق المسوّقة؟'})).json();
 assert.equal(answer.intent,'analysis');
 assert.deepEqual(calls.map(([name])=>name),['my_access']);
 assert.ok(requested.length>0&&requested.every(url=>url.startsWith('https://raw.githubusercontent.com/louay1992/NatureCare/main/docs/')));
 assert.equal(answer.evidence[0].source.url,'https://github.com/louay1992/NatureCare/blob/main/docs/project-map.ar.md');
});

test('database restricts snapshots and exact decision lookup, strips PII and caps model usage',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 await bootstrap(db);
 const admin='agent-admin@example.test', owner='agent-owner@example.test', staff='agent-ads@example.test', other='other@example.test';
 for(const actor of [admin,owner,staff,other])await seedAccount(db,actor);
 await db.query('insert into public.admins(email,auth_user_id) values($1,$2)',[admin,userId(admin)]);
 await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,array[$3])',[staff,userId(staff),'ads_finance']);
 await db.query('insert into public.subscription_owners(user_id) values($1)',[userId(owner)]);
 const captain=id(301), warehouse=id(302), product=id(303);
 await db.query("insert into warehouses(id,name,is_main) values($1,'مستودع الاختبار',false)",[warehouse]);
 await db.query("insert into captains(id,name,phone,warehouse_id) values($1,'كابتن اختبار','0944999901',$2)",[captain,warehouse]);
 await db.query("insert into orders(id,customer_name,customer_phone,captain_id,status,note) values($1,'خاص','0944999902',$2,'assigned','ملاحظة حساسة')",[orderId,captain]);
 await db.query("insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note) values($1,$2,$3,'address','نص خاص')",[decisionId,orderId,captain]);
 await db.query("insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to,confirmed,note) values($1,$2,'postpone',now(),now()+interval '1 day',now()+interval '2 days',false,'سر متابعة')",[orderId,captain]);
 await db.query("insert into products(id,name,price) values($1,'صنف اختبار',150)",[product]);
 await db.query("insert into stock(warehouse_id,product_id,qty) select id,$1,2 from warehouses where is_main",[product]);
 await db.query("insert into order_stock_holds(order_id,warehouse_id,product_id,needed,short,state,eta,eta_basis) values($1,$2,$3,3,3,'out',now(),'lead')",[orderId,warehouse,product]);

 const one=async(query,args=[])=>Object.values((await db.query(query,args)).rows[0])[0];
 const as=async actor=>{
  await db.exec('reset role; set role authenticated;');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(actor)]);
 };
 const snapshot=ref=>one('select admin_ai_order_snapshot($1,true)',[ref]);
 for(const actor of [admin,owner]){
  await as(actor);
  const x=await snapshot(orderId);
  assert.match(x.number,/^\d+$/);
  assert.equal(x.followup.confirmed,false);
  assert.equal(x.decision.id,decisionId);
  assert.equal(x.holds[0].source_available,2);
  assert.equal(x.holds[0].transferable,true);
  assert.equal((await snapshot(x.number)).id,orderId);
  assert.equal(await snapshot('9999999999999999999'),null);
  assert.equal(await snapshot(id(900)),null);
  assert.doesNotMatch(JSON.stringify(x),/خاص|سر متابعة|ملاحظة حساسة|0944999902/);
  assert.equal((await one('select admin_decision_detail($1)',[decisionId])).can_draft,true);
 }
 for(const actor of [staff,other]){
  await as(actor);
  await assert.rejects(snapshot(orderId),{code:'42501'});
  await assert.rejects(one('select admin_decision_detail($1)',[decisionId]),{code:'42501'});
  await assert.rejects(one('select admin_ai_reserve_model_call()'),{code:'42501'});
 }
 await db.exec('reset role; set role anon;');
 await assert.rejects(snapshot(orderId),{code:'42501'});
 await assert.rejects(one('select admin_ai_model_settings()'),{code:'42501'});
 await as(admin);
 await assert.rejects(one('select admin_ai_model_settings()'),{code:'42501'});
 await assert.rejects(one('select admin_ai_set_model($1)',[luna]),{code:'42501'});
 assert.equal(await one('select admin_ai_reserve_model_call()'),true);
 await as(owner);
 const overview=(previous=false)=>one('select admin_ai_model_settings($1)',[previous]);
 await assert.rejects(one('select admin_ai_begin_model_call()'),{code:'42501'});
 await assert.rejects(one('select admin_ai_complete_model_call($1,250,100,12,true)',[id(701)]),{code:'42501'});
 assert.equal((await overview()).selected,mini);
 assert.equal((await overview()).estimated_usd,null);
 await assert.rejects(one('select admin_ai_set_model($1)',['unknown']),{code:'22023'});

 const service=()=>db.exec('reset role; set role service_role;');
 const beginCall=()=>one('select admin_ai_begin_model_call()');
 const finishCall=call=>one('select admin_ai_complete_model_call($1,250,100,12,true)',[call.id]);
 await service();
 const onMini=await beginCall();
 assert.equal(onMini.model,mini);
 await as(owner);
 assert.equal((await one('select admin_ai_set_model($1)',[luna])).selected,luna);
 await service();
 await finishCall(onMini);
 // A retried completion cannot change the measured count or price.
 await one('select admin_ai_complete_model_call($1,900,0,20,false)',[onMini.id]);
 const onLuna=await beginCall();
 assert.equal(onLuna.model,luna);
 await finishCall(onLuna);
 const failed=await beginCall();
 await one('select admin_ai_complete_model_call($1,null,null,null,false)',[failed.id]);
 await as(owner);
 const month=await overview();
 assert.equal(month.attempts,4);
 assert.equal(month.measured,2);
 assert.equal(month.failed,1);
 assert.equal(month.input_tokens,500);
 assert.equal(month.cached_tokens,200);
 assert.equal(month.output_tokens,24);
 assert.equal(month.estimated_usd,0.000196);
 assert.deepEqual(month.by_model.map(row=>[row.model,row.attempts,row.estimated_usd]),[
  [luna,2,0.000022],[mini,1,0.000174],
 ]);
 assert.equal((await overview(true)).attempts,0);
 await service();
 const researched=await beginCall();
 await one('select admin_ai_complete_model_call($1,250,100,12,true,2)',[researched.id]);
 await one('select admin_ai_complete_model_call($1,900,0,50,false,3)',[researched.id]);
 await as(owner);
 const priced=await overview();
 assert.equal(priced.web_searches,2);
 assert.equal(priced.measured,3);
 assert.equal(priced.estimated_usd,0.020218);
 await assert.rejects(one('select admin_ai_complete_model_call($1,250,100,12,true,2)',[researched.id]),{code:'42501'});
 await db.exec('reset role; update naturecare_private.admin_ai_usage_monthly set calls=999');
 await as(owner);
 assert.equal(await one('select admin_ai_reserve_model_call()'),true);
 assert.equal(await one('select admin_ai_reserve_model_call()'),false);
 await service();
 assert.equal(await beginCall(),null);
 await db.exec("reset role; update naturecare_private.order_decisions set status='answered'; update order_stock_holds set incoming=1");
 await as(admin);
 assert.equal((await one('select admin_decision_detail($1)',[decisionId])).can_draft,false);
 assert.equal((await snapshot(orderId)).holds[0].transferable,false);
});
