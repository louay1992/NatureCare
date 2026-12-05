const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

const orderId=id(102), decisionId=id(103);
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

async function fixture({role='full',model,quota=true,rpc}={}){
 const {createAdminAiHandler}=await import('../supabase/functions/admin-ai/handler.js');
 const calls=[];
 const handler=createAdminAiHandler({origin:'https://example.test',enabled:true,now:()=>timestamp,interpret:model,
  session:async token=>token==='valid-session'?async(name,args)=>{
   calls.push([name,args]);
   if(name==='my_access')return {role};
   if(name==='admin_ai_reserve_model_call')return quota;
   if(name==='admin_ai_order_snapshot')return order;
   if(rpc)return rpc(name,args);
   return {items:[]};
  }:null,
 });
 const post=(body,{origin='https://example.test',token='valid-session'}={})=>handler(new Request('https://api.example.test/admin-ai',{
  method:'POST',headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),
 }));
 return {post,calls};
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
  assert.equal(sent.store,false);
  assert.equal(sent.text.format.strict,true);
  assert.doesNotMatch(sent.input,/test@example|0999|example\.test/);
  assert.ok(sent.max_output_tokens<=96);
  invocations++;
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"intent":"order"}'}]}]});
 });
 const question='فهمني مسار المعاملة المفتوحة يا وكيل؟ ٠٩٩٩٠٠٠١٠٠ test@example.test https://example.test';
 const withModel=await fixture({model});
 assert.equal((await (await withModel.post({question,context:orderId})).json()).order.id,orderId);
 assert.deepEqual(withModel.calls.map(x=>x[0]),['my_access','admin_ai_reserve_model_call','admin_ai_order_snapshot']);
 const capped=await fixture({model,quota:false});
 assert.equal((await (await capped.post({question,context:orderId})).json()).intent,'help');
 assert.equal(invocations,1);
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
 await as(admin);
 assert.equal(await one('select admin_ai_reserve_model_call()'),true);
 await db.exec('reset role; update naturecare_private.admin_ai_usage_monthly set calls=999');
 await as(owner);
 assert.equal(await one('select admin_ai_reserve_model_call()'),true);
 assert.equal(await one('select admin_ai_reserve_model_call()'),false);
 await db.exec("reset role; update naturecare_private.order_decisions set status='answered'; update order_stock_holds set incoming=1");
 await as(admin);
 assert.equal((await one('select admin_decision_detail($1)',[decisionId])).can_draft,false);
 assert.equal((await snapshot(orderId)).holds[0].transferable,false);
});
