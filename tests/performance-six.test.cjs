const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const {id,bootstrap}=require('./database-fixture.cjs');

test('one read budget spans home, badges, pages and account revalidation, without delaying writes',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const columns=new Map(),seen=[];
 let active=0,peak=0;
 const read=async(name,data=[])=>{
  seen.push(name);peak=Math.max(peak,++active);
  await pause(3);--active;
  return {data,error:null};
 };
 const api=new ConsoleBackend({
  rpc:(name)=>name==='assign_order'?{data:true}:read(name,name==='admin_open_inquiry_count'?3:[]),
  from:table=>{
   const q={select(fields){columns.set(table,fields);return q;},eq(){return q;},order(){return q;},
    range:start=>read(table,table==='captains'&&!start?Array.from({length:1000},(_,id)=>({id})):[]),
    limit:()=>read(table)};
   return q;
  }
 });
 const work=Promise.all([api.load(),api.captainAccounts(),api.openInquiryCount(),api.stockAttention(),
  api.attention(),api.homeTrends(),api.pendingCaptainInvoices(0),api.decisions('pending',0)]);
 assert.equal(await api.rpc('assign_order'),true);
 assert.equal(peak,6);
 const [data]=await work;
 assert.equal(peak,6);assert.equal(active,0);
 assert.equal(data.captains.length,1000);assert.equal(seen.filter(x=>x==='captains').length,2);
 assert.equal(columns.size,6);
 for(const fields of columns.values())assert.ok(fields&&!fields.includes('*'));
 assert.equal(columns.get('notifications'),'title,body,created_at,kind,peer_transfer_id');
 assert.doesNotMatch(columns.get('captains'),/auth_user_id|email/);
 assert.match(columns.get('captain_balances'),/\bbalance\b/);
 assert.match(columns.get('price_requests'),/old_total,new_total/);
});
test('failed reads free their slots and switching sessions drops queued work',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 let calls=0;
 const api=new ConsoleBackend({rpc:async()=>{++calls;await pause(5);throw Error('offline');}});
 const pending=Promise.allSettled(Array.from({length:18},()=>api.rpc('admin_products')));
 await Promise.resolve();
 api.cancelReads();
 const results=await pending;
 assert.equal(calls,6);assert.ok(results.every(x=>x.status==='rejected'));
 await assert.rejects(api.rpc('admin_products'),/offline/);assert.equal(calls,7);
});
test('only an exact usage receipt releases a model answer, retrying a lost receipt never repeats generation',async()=>{
 const {callWithUsage}=await import('../supabase/functions/admin-ai/consultation.js');
 const usage={input:100,cached:20,output:12};
 for(const scenario of ['retry','down','missing','conflict','unmeasured','malformed']){
  const reports=[];let generated=0,started=0;
  const rpc=async(name,args)=>{
   if(name==='admin_ai_begin_model_call'){started++;return {id:id(701),model:'fixture'};}
   assert.equal(name,'admin_ai_confirm_model_call');reports.push({...args});
   if(scenario==='down'||scenario==='retry'&&reports.length===1)throw Error('lost');
   if(scenario==='missing')return null;
   return scenario!=='conflict';
  };
  const task=callWithUsage(rpc,async()=>{
   generated++;
   return {reply:'fixture',usage:scenario==='unmeasured'?null:scenario==='malformed'?{...usage,cached:999}:usage,searches:2};
  },item=>!!item.reply);
  if(['missing','down','conflict'].includes(scenario))await assert.rejects(task,/usage_unconfirmed/);
  else if(scenario==='retry')assert.equal((await task).result.reply,'fixture');
  else {assert.equal((await task).result,null);assert.equal(reports[0].p_classified,false);}
  assert.equal(generated,1);assert.equal(started,1);
  assert.equal(reports.length,['retry','down'].includes(scenario)?2:1);
  assert.deepEqual(reports[0],reports.at(-1));assert.equal(reports[0].p_web_searches,2);
 }
});
test('full schema: usage receipts are exact and service-only, preview transform stays on the public image origin',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());await bootstrap(db);
 const first=async(q,args=[])=>Object.values((await db.query(q,args)).rows[0])[0];
 const url='https://kppfaheorfkpifihjcpw.supabase.co/storage/v1/object/public/catalogue-media/'+id(9)+'.png';
 const pid=await first("insert into products(name,price) values('اختبار',100) returning id");
 const add=(url,kind='image',thumb=null)=>first('insert into product_media(product_id,kind,url,thumb_url) values($1,$2,$3,$4) returning thumb_url',[pid,kind,url,thumb]);
 assert.equal(await add(url),url.replace('/object/','/render/image/')+'?width=480&height=480&resize=contain&quality=82');
 assert.equal(await add(url,'image',url+'.webp'),url+'.webp');
 for(const path of [url.replace('catalogue-media','private'),url.replace('supabase.co','example.org'),url+'?x=1'])assert.equal(await add(path),null);
 assert.equal(await add(url,'video'),null);
 const confirm=(key,amount=33)=>first('select public.admin_ai_confirm_model_call($1,120,4,$2,true,2)',[key,amount]);
 for(const role of ['anon','authenticated']){
  await db.exec('reset role; set role '+role);
  await assert.rejects(confirm(id(44)),{code:'42501'});
 }
 await db.exec('reset role; set role service_role');
 assert.equal(await confirm(id(44)),false);
 const key=(await first('select public.admin_ai_begin_model_call()')).id;
 assert.equal(await confirm(key,null),false);
 assert.equal(await confirm(key),true);assert.equal(await confirm(key),true);
 assert.equal(await confirm(key,90),false);
 await db.exec('reset role');
 assert.equal(await first('select output_tokens from naturecare_private.admin_ai_model_calls where id=$1',[key]),33);
});
