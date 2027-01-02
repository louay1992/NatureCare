const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {live,harness}=require('./captain-live-harness.cjs');
const source=file=>fs.readFileSync(file,'utf8');

test('list projections on the migrated database respect team, section, payment and activity scope',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 t.after(()=>db.close());
 await bootstrap(db);
 const [admin,finance,staff,sup,other,catalogue]=['admin','finance','staff','sup','other','catalogue'].map(n=>n+'-batch@test');
 for(const email of [admin,finance,staff,sup,other,catalogue])await seedAccount(db,email);
 const as=async(email,fn)=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email),'/rpc/'+fn]);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 await db.exec(`insert into admins(email,auth_user_id,perms) values
   ('${admin}','${userId(admin)}',null),('${staff}','${userId(staff)}','{console:staff:read}'),
   ('${finance}','${userId(finance)}','{console:finance:read}'),('${catalogue}','${userId(catalogue)}','{console:catalogue:read}');
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${userId(sup)}','${id(901)}','${userId(admin)}','supervisor','مشرفة','0911999001','${id(1)}'),
    ('${userId(other)}','${id(902)}','${userId(admin)}','supervisor','مشرفة ٢','0911999002','${id(1)}');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values
    ('${id(10)}','فريق أ','TEAM001','${userId(sup)}',10),('${id(11)}','فريق ب','TEAM002','${userId(sup)}',10),
    ('${id(12)}','فريق ج','TEAM003','${userId(other)}',10),('${id(13)}','فريق د','TEAM004','${userId(sup)}',10);
   update sales_teams set active=false where id='${id(13)}';
   insert into marketer_memberships(id,name,phone,team_id,province_id,status) values
    ('${id(21)}','ليلى','0933000001','${id(10)}','${id(1)}','pending'),
    ('${id(22)}','هدى','0933000002','${id(10)}','${id(1)}','approved'),
    ('${id(23)}','سلمى','0933000003','${id(12)}','${id(1)}','pending');
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,warehouse_id,delivery_fee) values('${id(2)}','سامي','0944000001','${id(3)}',0);
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total)
    values('${id(50)}','A','0933111111','${id(2)}','assigned',100,100,100);
   insert into naturecare_private.order_edit_requests(order_id,captain_id,membership_id,items)
    values('${id(50)}','${id(2)}','${id(22)}','[{"name":"ورد","qty":2},{"name":"زيت","qty":1}]');
   insert into naturecare_private.captain_payment_requests(id,captain_id,actor_id,kind,amount,status,decided_at)
    values('${id(30)}','${id(2)}','${id(8)}','expense',100,'pending',null),
          ('${id(31)}','${id(2)}','${id(8)}','expense',25,'rejected',now());
   insert into commerce_audit_log(actor_id,entity_kind,entity_id,action,before_data,after_data)
    values('${userId(admin)}','products','${id(70)}','UPDATE','{"name":"A"}','{"name":"B"}');`);
 await as(sup,'commerce_team_panels');
 const teams=await one('select commerce_team_panels()');
 assert.deepEqual(Object.keys(teams).sort(),[id(10),id(11)]);
 assert.deepEqual(teams[id(11)],{members:[],pricing:[]});
 assert.deepEqual(teams[id(10)].members.map(x=>x.id),[id(21)]);
 assert.equal(teams[id(10)].pricing[0].items,'ورد ×2، زيت ×1');
 const before=await one('select commerce_team_console($1)',[id(10)]);
 for(const field of ['members','pricing']){
  const old=before[field].filter(x=>field==='pricing'||x.status==='pending');
  assert.equal(teams[id(10)][field].length,old.length);
  for(const [k,v] of Object.entries(teams[id(10)][field][0]))assert.equal(old[0][k],v);
 }
 assert.equal('products' in teams[id(10)],false);
 const phones=()=>one('select admin_marketers_by_phone($1)',[['0933000001','0933000002','0933000002','0933000009']]);
 const statuses=()=>one('select admin_captain_request_statuses($1)',[[id(30),id(31),id(32),id(30)]]);
 await as(finance,'admin_captain_request_statuses');
 assert.deepEqual(await statuses(),{[id(30)]:'pending',[id(31)]:'rejected'});
 await assert.rejects(()=>one('select admin_captain_request_statuses($1)',[Array(21).fill(id(30))]),/20/);
 await as(finance,'admin_marketers_by_phone');await assert.rejects(phones,/صلاحيات/);
 await as(staff,'admin_marketers_by_phone');assert.deepEqual(await phones(),{'0933000002':id(22)});
 await assert.rejects(()=>one('select admin_marketers_by_phone($1)',[Array(501).fill('0933000002')]),/500/);
 await as(staff,'admin_captain_request_statuses');await assert.rejects(statuses,/صلاحيات/);
 await as(catalogue,'admin_product_history');
 assert.equal((await one('select admin_product_history($1)',[id(70)]))[0].audit_id,undefined);
 await as(admin,'admin_product_history');
 const row=(await one('select admin_product_history($1)',[id(70)]))[0];
 assert.match(row.audit_id,/^\d+$/);
 const detail=await one('select admin_audit_changes($1)',[[row.audit_id]]);
 assert.equal(detail.rows[0].entity_id,id(70));
 assert.equal(detail.rows[0].changes.find(c=>c.field==='name').before,'A');
 for(const fn of ['admin_marketers_by_phone(text[])','admin_captain_request_statuses(uuid[])','commerce_team_panels()'])
  assert.equal(await one("select has_function_privilege('anon',$1,'execute')",[fn]),false);
});

test('the captain batches distinct signal ids by kind and retries a failed kind through its lane',async()=>{
 const h=harness(),groups=[];
 h.apply.signals=async (kind,ids)=>{groups.push([kind,...ids]);if(kind==='price')throw Error('offline');};
 h.controller.start('A');h.status('SUBSCRIBED');await h.clock.flush();
 for(let i=0;i<10;i++)h.send({kind:'order',id:'o'+i,revision:1});
 h.send({kind:'order',id:'o1',revision:2});
 h.send({kind:'payment',id:'p1'});
 h.send({kind:'price',id:'a'});h.send({kind:'price',id:'b'});
 await h.clock.advance(300);
 assert.deepEqual(groups,[['order',...Array.from({length:10},(_,i)=>'o'+i)],['price','a','b']]);
 assert.deepEqual(h.signals.map(x=>x.id),['p1']);
 await h.clock.advance(20000);
 assert.deepEqual(h.lanes.at(-1).list,['prices']);
});

function web(){
 const code=source('captain-app.js'),calls=[],who='A';
 const D={orders:[{id:'gone',status:'assigned',tracking_revision:1}],payments:[],pr:{},notifs:[]};
 const state={D,CaptainLive:live,me:{id:who},authGate:{},offline:{checkpoint(){}},appRefresh:null,OPEN:[],setBadge(){},detectNotifs(){},render_if_idle(){},sb:{
  async rpc(name){calls.push(name);return {data:state.delta};},
  from(table){
   calls.push(table);const filters={};
   return {select(){return this;},eq(k,v){filters[k]=v;return this;},limit(){return {data:[]};},
    async in(key,ids){
     assert.equal(key,'id');assert.equal(filters.captain_id,who);
     if(table==='notifications')assert.equal(filters.audience,'captain');
     if(state.fail)return {error:Error('offline')};
     if(state.bad)return {data:[{id:ids[0],captain_id:'B'}]};
     if(state.switch)state.me={id:'B'};
     return {data:[...ids].reverse().filter(id=>id!=='gone').map(id=>({id,...filters,status:'assigned',tracking_revision:2}))};
    }};
  }
 }};
 vm.runInNewContext(code.slice(code.indexOf('const ORDER_SELECT='),code.indexOf('function liveController()'))+'\nthis.lane=liveLane;this.batch=liveSignals;',state);
 return {state,calls,D};
}
test('web captain delta and bursts preserve ids, omissions, owner changes and query budgets',async()=>{
 for(const size of [0,1,2,10,11]){
  const {state,calls,D}=web(),ids=Array.from({length:size},(_,i)=>i?'o'+i:'gone');
  state.delta={rows:ids.map(id=>({id,revision:2})),open:[]};
  if(size>10)state.sb.rpc=async name=>{calls.push(name);return {data:name==='working_orders'?[]:state.delta};};
  await state.lane('A','orders',{from:{}});
  assert.equal(calls.length,size?3:2);assert.equal(calls.includes('working_orders'),size>10);
  if(size<=10)assert.deepEqual(Array.from(D.orders,r=>r.id),ids.slice(1).reverse());
 }
 for(const [kind,count] of [['payment',2],['notice',1],['price',1],['order',2]]){
  const {state,calls}=web();await state.batch(kind,['a','b','c']);assert.equal(calls.length,count);
 }
 const {state,D}=web();state.fail=true;
 await assert.rejects(()=>state.batch('order',['gone','new']),/offline/);
 state.fail=false;state.bad=true;await assert.rejects(()=>state.batch('order',['gone','new']),/الحساب/);
 state.bad=false;state.switch=true;await state.batch('order',['gone','new']);
 assert.deepEqual(D.orders.map(r=>r.id),['gone']);
});

test('one projection for all the supervisor teams, including the empty and unavailable cases',async()=>{
 const code=source('staff-access.js');
 for(const n of [0,1,20]){
  const teams=Array.from({length:n},(_,i)=>({id:'team'+i,margin:10,name:'t'+i})),calls=[],screen={};
  const client={async rpc(fn){
   calls.push(fn);
   return fn==='staff_my_profile'?{data:{role:'supervisor',teams}}:{data:{team0:{members:[{id:'m',status:'pending'}]}}};
  }};
  await vm.runInNewContext(code.slice(code.indexOf('function teamPanel'),code.indexOf('screen.addEventListener'))+';profile()',
   {client,screen,E:String,SALES_ROLES:[],staffRoles:{}});
  assert.deepEqual(calls,n?['staff_my_profile','commerce_team_panels']:['staff_my_profile']);
  assert.equal((screen.innerHTML.match(/data-team=/g)||[]).length,n);
  if(n)assert.match(screen.innerHTML,/data-member="m"/);
  if(n>1)assert.match(screen.innerHTML,/تعذّر تحميل/);
 }
});

test('import batches unique phones and keeps individual quotes, errors and submission keys',async()=>{
 const code=source('console-app.js'),body=code.slice(code.indexOf('async function runImport'),code.indexOf('// ---- Audit log'))+';runImport()';
 for(const scenario of ['normal','error','session']){
  const phones=Array.from({length:501},(_,i)=>'09'+String(i).padStart(8,'0'));
  const orders=[...phones,phones[0],null].map((memberPhone,ref)=>({ref,memberPhone,errors:[],lines:[]}));
  const calls=[],written=[],ctx={generation:1,importer:{orders,signature:'file',results:{}},busy:false,paintImportProgress(){},refreshAfterWrite(){},
   arabicError:e=>e.message,importRequestId:(file,ref)=>file+ref,backend:{
    async rpc(name,{p_phones}){
     assert.equal(name,'admin_marketers_by_phone');calls.push(p_phones.length);
     if(scenario==='session')ctx.generation++;
     if(scenario==='error'&&calls.length===1)throw Error('offline');
     return Object.fromEntries(p_phones.map(phone=>[phone,'m'+phone]));
    },
    async quoteAdminOrder(){return {revision:2};},
    async submitAdminOrder(key,revision,draft){assert.equal(revision,2);written.push([key,draft.member]);}
   }};
  await vm.runInNewContext(body,ctx);
  if(scenario==='session'){assert.equal(written.length,0);assert.deepEqual(calls,[500]);continue;}
  assert.deepEqual(calls,[500,1]);
  if(scenario==='error'){
   assert.deepEqual(written,[['file500','m'+phones[500]],['file502',null]]);
   assert.equal(ctx.importer.results[501].error,'offline');
  }else assert.deepEqual(written,orders.map(o=>['file'+o.ref,o.memberPhone?'m'+o.memberPhone:null]));
 }
});

test('product history retrieves exact log ids in pages without chasing previous names',async()=>{
 const {productHistory}=await import('../console-audit.js');
 const rows=Array.from({length:150},(_,i)=>({kind:'products',audit_id:String(i+1)})),calls=[];
 const backend={productHistory:async()=>rows,async rpc(name,{p_ids}){
  assert.equal(name,'admin_audit_changes');calls.push(p_ids.length);
  return {rows:p_ids.map(key=>({id:Number(key),entity_id:key==='3'?'other':'mine',changes:[key]})).reverse()};
 }};
 const result=await productHistory(backend,'mine','A');
 assert.deepEqual(calls,[100,50]);assert.deepEqual(result[149].changes,['150']);assert.equal(result[2].changes,undefined);
 assert.equal(await productHistory(backend,'mine','A',{log:false}),rows);
 assert.deepEqual(calls,[100,50]);
});

test('during rollout only a missing RPC can fall back to the previous console reads',async()=>{
 const staff=source('staff-access.js'),orders=source('console-app.js'),evening=source('console-evening-page.js');
 for(const code of ['PGRST202','42501','offline']){
  const missing=code==='PGRST202',error=Object.assign(Error(code),{code});
  const screen={},teams=[{id:'a'},{id:'b'}],seen=[];
  const client={async rpc(name,args){
   if(name==='staff_my_profile')return {data:{role:'supervisor',teams}};
   if(name==='commerce_team_panels')return {error};
   assert.equal(name,'commerce_team_console');
   seen.push(args.p_team);return {data:{members:[{id:'m',status:'pending'}]}};
  }};
  await vm.runInNewContext(staff.slice(staff.indexOf('function teamPanel'),staff.indexOf('screen.addEventListener'))+';profile()',
   {client,screen,E:String,SALES_ROLES:[],staffRoles:{}});
  assert.deepEqual(seen,missing?['a','b']:[]);
  assert.equal(screen.innerHTML.includes('data-member="m"'),missing);

  const phones=[],written=[],rows=['0900000001','0900000001','0900000002'].map((memberPhone,ref)=>({ref,memberPhone,errors:[],lines:[]}));
  const ctx={generation:1,importer:{orders:rows,signature:'f',results:{}},busy:false,paintImportProgress(){},refreshAfterWrite(){},
   arabicError:e=>e.message,importRequestId:(file,ref)=>file+ref,backend:{
    async rpc(){throw error;},
    async users(role,phone){phones.push(phone);return {rows:[{id:phone,phone,status:'approved'}]};},
    async quoteAdminOrder(){return {revision:2};},
    async submitAdminOrder(key,revision,draft){written.push(draft.member);}
   }};
  await vm.runInNewContext(orders.slice(orders.indexOf('async function runImport'),orders.indexOf('// ---- Audit log'))+';runImport()',ctx);
  assert.deepEqual(phones,missing?['0900000001','0900000002']:[]);
  assert.deepEqual(written,missing?rows.map(o=>o.memberPhone):[]);

  const lists={payments:['a','b'].map(id=>({id,row:{id,status:'pending'}}))},payments={rows:[]},ids=[];
  const backend={async rpc(name,args){
   if(name==='admin_captain_request_statuses')throw error;
   assert.equal(name,'admin_captain_payment_request');ids.push(args.p_id);
   return {status:args.p_id==='b'?'approved':'pending'};
  }};
  await vm.runInNewContext(evening.slice(evening.indexOf('async function endings'),evening.indexOf('// The home page says'))+';endings(payments)',
   {lists,payments,backend,PAID:{approved:true}});
  assert.deepEqual(ids,missing?['a','b']:[]);
  assert.equal(payments.rows.length,missing?1:0);
  assert.equal(lists.payments[1].row.status,missing?'approved':'pending');
 }
});
