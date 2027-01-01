// A signed-in console against a synthetic server whose live channel answers, sends signals and fails on request
// (console-live-browser.cjs, console-live-stock-browser.cjs).
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),{before,after}=require('node:test');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
const answer=data=>new Promise(r=>setTimeout(()=>r({data:structuredClone(data),error:null}),window.serverDelay||0));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
window.uuid=uuid;window.calls=[];window.rooms={};window.joins=[];window.joinAnswer=window.joinAnswer||'SUBSCRIBED';
const P=uuid(900),A=uuid(901),C1=uuid(1),C2=uuid(2),W1=uuid(3);
const order=(n,more)=>({id:uuid(n),order_no:n,status:'assigned',customer_name:'زبون '+n,customer_phone:'0933'+String(n).padStart(6,'0'),customer_address:'المزة، شارع '+n,province_id:P,province:'دمشق',area_id:A,area:'المزة',
 delivery_fee:5,created_at:'2026-11-29T08:00:00Z',status_at:'2026-11-29T08:00:00Z',order_source:'marketer_app',captain_id:C1,captain:'سامي',captain_phone:'0944000001',team_no:7,team:'فريق الشام',team_code:'SHAM2026',member_id:uuid(30),marketer:'ميرا',
 total:265,items_total:260,items_count:3,company_amount:200,marketer_profit:60,products:[{name:'زيت',qty:3}],pricing:false,...more});
const S=window.server={orders:[],followups:[],decisions:[],requests:[],express:[],
 add:(n,more)=>S.orders.unshift(order(n,more)),order:n=>S.orders.find(o=>o.order_no===n)};
for(let n=101;n<=(window.orderCount||160);n++)S.add(n);
for(let n=1;n<=3;n++){
 S.followups.push({id:uuid(400+n),order_id:uuid(100+n),order_no:100+n,kind:'postpone',customer:'زبون '+n,captain:'سامي',area:'المزة',province:'دمشق',reason:'customer_request',deliver_from:'2026-12-20T09:00:00Z',deliver_to:'2026-12-20T12:00:00Z',due_at:'2026-12-20T08:00:00Z',postpone_count:1,order_status:'postponed',events:[]});
 S.decisions.push({id:uuid(500+n),order_id:uuid(100+n),order_no:100+n,status:'open',reason:'other',note:'سؤال '+n,captain:'سامي',customer:'زبون '+n,total:100,order_status:'in_delivery',created_at:'2026-12-20T08:00:00Z'});
 S.requests.push({id:'r'+n,request_no:n,captain_id:'c1',captain:'سامي',kind:'payment',method:'cash',amount:1000*n,status:'pending',note:'دفعة '+n,created_at:'2026-12-20T08:00:00Z',proof:null});
 S.express.push({id:uuid(100+n),order_no:100+n,area_id:A,captain:'سامي',phase:'offered',approval:'pending',message:null,total:100*n,extra:10,created:'2026-12-20T08:00:00Z',offered_until:'2099-01-01T00:00:00Z',revision:1,payer:'profit',response:{can_settle:n===2}});
}
// Warehouses, their stock, invoices and transfers, and what the home page counts.
const T='2026-12-20T08:00:00Z',W2=uuid(4);
const goods=(n,more)=>({product_id:uuid(700+n),name:'منتج '+n,code:'SKU'+n,category:'عناية',qty:50+n,reserved:2,available:48+n,stock_state:'ok',last_movement:null,...more});
const invoice=(n,more)=>({id:uuid(800+n),invoice_no:n,warehouse_id:W1,warehouse_name:'مستودع المزة',reference:'CAP-'+n,source:'المورد '+n,received_on:'2026-12-20',submitter_name:'سامي',submitted_by_admin:false,status:'pending',created_at:T,lines:1,
 items:[{product_id:uuid(701),name:'منتج 1',qty:5,qty_before:51,qty_after:56,reserved:2}],...more});
const transfer=(n,more)=>({id:uuid(850+n),transfer_no:n,source_id:W2,source_name:'المستودع الرئيسي',destination_id:W1,destination_name:'مستودع المزة',captain_id:C1,captain_name:'سامي',status:'ready',note:'',revision:2,shipping_reference:null,
 events:[{revision:2,action:'prepare',date:T,actor:'أمين المستودع',payload:{items:[]}}],
 items:[{product_id:uuid(701),name:'منتج 1',requested:10,prepared:10,shipped:0,received:0,remaining:0,damaged:0,missing:0,excess:0,returned:0,written_off:0}],...more});
Object.assign(S,{invoice,transfer,goods,
 warehouses:[{id:W1,name:'مستودع المزة',province:'دمشق',captains:'سامي',main:false,products:60,low:1},{id:W2,name:'المستودع الرئيسي',province:'دمشق',captains:'',main:true,products:60,low:0}],
 stock:Array.from({length:60},(_,i)=>goods(i+1)),movements:Array.from({length:3},(_,i)=>({id:uuid(900+i),product_id:uuid(701),name:'منتج 1',kind:'sale',qty:-1,qty_before:52-i,qty_after:51-i,created_at:T,order_no:101+i})),
 invoices:[1,2,3,4].reverse().map(n=>invoice(n)),transfers:[1,2,3].reverse().map(n=>transfer(n)),
 supply:{requests:[],holds:[],counts:{open_requests:0,urgent_requests:0,held_orders:0},settings:{}},peer:{pending:0,disputed:0,overdue:0},rounds:0,inquiries:0,leadership:null,
 attention:[{id:'withdrawals',tone:'amber',count:2,amount:90000,oldest:T,route:'pickups'},{id:'low_stock',tone:'blue',count:4,names:'زيت، كريم',route:'stock'}],
 trends:{days:14,from:'2026-12-07',to:'2026-12-20',currency:'ل.س',series:Array.from({length:14},(_,i)=>({day:'2026-12-'+String(7+i).padStart(2,'0'),created:20+i,delivered:10+i,collected:100000+i})),
  totals:{created:371,delivered:231,collected:1400091,payments:14},split:{delivered:231,open:100,cancelled:30,returned:10},yesterday:{created:30,delivered:20,collected:90000}}});
// A sort is «<column>_asc» or «<column>_desc»: the empty values last both ways, and equal rows as they came. → null: no such sort.
const words=new Intl.Collator('ar'),sorted=(rows,sort,columns)=>{
 if(!sort)return rows;
 const [,column,way]=/^([a-z]+)_(asc|desc)$/.exec(sort)||[],of=columns[column],turn=way==='desc'?-1:1;if(!of)return null;
 return rows.map((r,i)=>[of(r)??'',i,r]).sort(([a,i],[b,j])=>(a==='')-(b==='')||turn*(typeof a==='string'&&typeof b==='string'?words.compare(a,b):a<b?-1:a>b?1:0)||i-j).map(x=>x[2]);
};
// The teams and the people of the directories.
const team=(n,more)=>({id:uuid(1000+n),team_no:n,name:['الياسمين','الورد','بردى','الغوطة'][n%4]+' '+n,code:'TEAM'+String(n).padStart(4,'0'),active:true,margin:5,supervisor_id:uuid(1100+n%3),supervisor:['هالة','ريم','سوسن'][n%3],
 manager_id:uuid(1150),manager:'نادين',deputy_id:null,deputy:null,marketers:n%4,pending:n%5===0?2:0,capacity:100,warn:95,full:false,near:false,...more});
const person=(n,more)=>({id:uuid(1200+n),name:['وائل','أحمد','باسل','زياد'][n%4]+' '+n,phone:'09440'+String(n).padStart(5,'0'),active:true,linked:true,warehouse:'مستودع '+(n%3+1),province:'دمشق',areas:n%4,due:n*1000,delivered:n,pending_requests:0,...more});
Object.assign(S,{team,person,teams:Array.from({length:60},(_,i)=>team(i+1)),people:Array.from({length:60},(_,i)=>person(i+1))});
window.signal=(section,kind,id)=>window.rooms['console:'+section]?.forEach(r=>r.heard?.({event:'changed',payload:{kind,id:id??null,revision:1}}));
window.dropLive=()=>{window.joinAnswer='CHANNEL_ERROR';for(const list of Object.values(window.rooms))for(const r of [...list])r.status?.('CHANNEL_ERROR');};
window.supabase={createClient:()=>({
 // window.signedOut: nobody has signed in yet, and the login form lets anyone in.
 auth:{getSession:async()=>({data:{session:window.signedOut?null:session}}),signInWithPassword:async()=>{window.signedOut=false;return {data:{session},error:null};},onAuthStateChange:f=>{window.authChange=f;return {};},stopAutoRefresh:()=>{}},
 from:table=>{const rows=window.tables?.[table]||{captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1},{id:C2,name:'نور',active:true,warehouse_id:W1}],warehouses:[{id:W1,name:'مستودع المزة'}],captain_balances:window.balances||[],price_requests:window.priceRequests?.filter(r=>r.status==='pending')||[],notifications:window.notices||[]}[table]||[];
  // A table that cannot be read: window.brokenTables=['captain_balances'].
  const q={then:(ok,err)=>Promise.resolve(window.brokenTables?.includes(table)?{data:null,error:{code:'',message:'Failed to fetch'}}:{data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 // An Edge Function: recorded beside the database calls, and answered (or refused with its own Arabic) by window.replies too.
 functions:{invoke:(name,{body}={})=>{window.calls.push([name,body]);
  return Promise.resolve(window.replies?.[name]?.(body)).then(answer,error=>({data:null,error:Object.assign(Error('Edge Function returned a non-2xx status code'),{context:{status:error.status,json:async()=>({error:error.message})}})}));}},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 realtime:{setAuth:async()=>{},disconnect:async()=>{}},getChannels:()=>Object.values(window.rooms).flat(),
 channel:(topic,options)=>{const room={topic,private:options?.config?.private,on(type,filter,fn){if(filter.event==='changed')room.heard=fn;return room;},
  subscribe(fn){room.status=fn;window.joins.push(topic);(window.rooms[topic]=window.rooms[topic]||[]).push(room);if(window.joinAnswer)setTimeout(()=>fn?.(window.joinAnswer),0);return room;}};return room;},
 removeChannel:async room=>{window.rooms[room.topic]=(window.rooms[room.topic]||[]).filter(r=>r!==room);},removeAllChannels:async()=>{window.rooms={};},
 rpc:function rpc(name,args,late=false){
  if(!late)window.calls.push([name,args]);
  // The next answer of one function, held back until the test lets it go: window.held={admin_team_directory:promise}.
  const gate=window.held?.[name];if(gate){delete window.held[name];return gate.then(()=>rpc(name,args,true));}
  // A server that is behind the console: window.missing=['admin_orders_undo'].
  const failed=(code,message)=>Promise.resolve({data:null,error:{code,message}});
  if(window.missing?.includes(name))return failed('PGRST202','Could not find the function public.'+name+' in the schema cache');
  // A test's own answer, set before the page starts: window.replies={admin_search:args=>({…})}. A promise holds it back, and
  // one that is rejected is a call that failed, with the code of its error if it has one.
  if(window.replies?.[name])return Promise.resolve(window.replies[name](args)).then(answer,error=>({data:null,error:{code:error.code||'P0001',message:error.message,...error.details!=null&&{details:error.details}}}));
  // The headings sort on the server (20261231035800_list_sorts.sql). window.missing=['sorts'] is a server before it: the people, the
  // transfers and the invoices know no p_sort, the orders know their first names alone, and the teams take no notice of one.
  const old=window.missing?.includes('sorts');
  if(args&&'p_sort' in args&&name!=='admin_inventory_page'&&old)return failed('PGRST202','Could not find the function public.'+name+'(…, p_sort) in the schema cache');
  // None of the arguments beside p_sort has a default there: a call that leaves one out finds no function.
  const whole={admin_user_directory:['p_role','p_search','p_limit','p_offset'],stock_transfer_page:['p_warehouse','p_status','p_offset'],inventory_invoice_page:['p_warehouse','p_search','p_status','p_offset']}[name];
  if(whole&&args&&'p_sort' in args&&whole.some(key=>args[key]===undefined))return failed('PGRST202','Could not find the function public.'+name+' without one of its arguments');
  if(name==='my_access')return answer(window.access||{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{}});
  if(name==='admin_products')return answer([{id:uuid(11),name:'زيت',price:50}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_order_directory'){
   const f=args.p_filters,st=f.statuses||[],count=s=>S.orders.filter(o=>o.status===s).length;
   const rows=S.orders.filter(o=>(!st.length||st.includes(o.status)||st.includes('waiting')&&o.status==='new'&&!o.captain_id||st.includes('pricing')&&window.priceRequests?.some(r=>r.order_id===o.id&&r.status==='pending'))&&(!f.search||(o.customer_name+o.order_no).includes(f.search)));
   if(f.sort==='oldest')rows.reverse();
   let list=rows;
   if(!['newest','oldest','updated',undefined].includes(f.sort)){
    if(old&&!/^total_(asc|desc)$/.test(f.sort))return failed('P0001','ترتيب غير معروف');
    list=sorted(rows,f.sort,{number:o=>o.order_no,customer:o=>o.customer_name,area:o=>o.area,captain:o=>o.captain,total:o=>o.total,updated:o=>o.status_at,
     status:o=>['new','assigned','in_delivery','no_answer','closed','other','delivered','returned','cancelled'].indexOf(o.status)});
    if(!list)return failed('P0001','ترتيب غير معروف');
   }
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows:list.slice(args.p_offset,args.p_offset+args.p_limit),
    facets:{all:S.orders.length,waiting:S.orders.filter(o=>o.status==='new'&&!o.captain_id).length,new:count('new'),assigned:count('assigned'),in_delivery:count('in_delivery'),followup:0,delivered:count('delivered'),cancelled:count('cancelled'),returned:0,pricing:0,stale:0}});
  }
  if(name==='admin_order_details'){const o=S.orders.find(x=>x.id===args.p_order);
   // Held on request: the test answers at the moment it chooses.
   return (window.holdDetails?data=>new Promise(r=>{window.answerDetails=()=>r({data:structuredClone(data),error:null});}):answer)({...o,items:[{id:'i1',product_id:uuid(11),name:'زيت',qty:3,unit_price:60,list_price:60,line_total:180,admin_price:50,supervisor_share:5,marketer_price:55,marketer_profit:5,cost:20,manager_share:1,deputy_share:0}],warehouse:'مستودع المزة',member_status:'approved',
    breakdown:{items_total:260,delivery_fee:5,total:o.total,product_value:210,cost:80,supervisor:21,marketer:29,manager:4,deputy:0,company_net:125},events:[],price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}});}
  if(name==='set_order_note'){S.orders.find(x=>x.id===args.p_order).note=args.p_note;setTimeout(()=>window.signal('orders','order',args.p_order),0);return answer(null);}
  if(name==='edit_order')return answer(null);
  // Several orders at once and their «تراجع», as 20261231035000_order_batches.sql and the two after it answer.
  if(['admin_order_captains','admin_orders_assign','admin_orders_postpone','admin_orders_status','admin_orders_undo'].includes(name)){
   if(window.access&&window.access.role!=='full'&&!window.access.perms.includes('console:orders:write'))return failed('PT403','غير مسموح');
   const done=rows=>rows.filter(r=>r.state==='done').length,refused=rows=>rows.filter(r=>r.state==='refused').length;
   // The captains as S.captains says of each: open, late, area (this one is of every area), and what he is short of ({زيت:2}).
   if(name==='admin_order_captains'){
    const chosen=(args.p_orders||[]).map(id=>S.orders.find(o=>o.id===id)).filter(Boolean),need=3*chosen.length;
    const list=(S.captains||[{id:C1,name:'سامي',phone:'0944000001'},{id:C2,name:'نور',phone:'0944000002'}]).map(({id,name,phone,warehouse='مستودع المزة',open=3,late=0,area=id===C1,short=0})=>({id,name,phone,warehouse_id:W1,warehouse,open,late,oldest_order:null,oldest_no:null,oldest_at:null,
     area_orders:area?chosen.length:0,with_him:chosen.filter(o=>o.captain_id===id).length,stock:!chosen.length?'unknown':short?'short':'enough',missing:short&&chosen.length?[{product_id:uuid(11),product:'زيت',need,free:need-short,short}]:[]}));
    const rank={enough:0,unknown:1,short:2};list.sort((x,y)=>y.area_orders-x.area_orders||rank[x.stock]-rank[y.stock]||x.open-y.open||x.name.localeCompare(y.name,'ar'));
    return answer({orders:chosen.length,without_products:0,products:chosen.length?[{product_id:uuid(11),product:'زيت',qty:need}]:[],captains:list});
   }
   const steps=S.steps||(S.steps={}),known=steps[args.p_request],mark=o=>JSON.stringify([o.status,o.captain_id,o.postponed||null]);
   if(name==='admin_orders_undo'){
    if(!known)return failed('PT404','الإجراء غير موجود أو نفّذه حساب آخر');
    if(Date.now()>known.until)return failed('PT409','انتهت مهلة التراجع (5 دقائق)');
    known.undone=known.undone||known.before.map(b=>{
     const o=S.orders.find(x=>x.id===b.id),same=mark(o)===b.after;if(same)Object.assign(o,b.was);
     return {order_id:o.id,order_no:o.order_no,state:same?'done':'refused',reason:same?null:'تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه',captain_id:o.captain_id,captain:o.captain,status:o.status};});
    return answer({request:args.p_request,action:'undo',undone:known.action,done:done(known.undone),refused:refused(known.undone),results:known.undone});
   }
   const sent=JSON.stringify({...args,p_request:null}),ids=args.p_orders||args.p_items?.map(x=>x.order_id),action=name.slice(13);
   if(!args.p_request)return failed('PT400','معرف العملية مطلوب');
   if(!ids?.length)return failed('PT400','لم يُحدَّد أي طلب');
   if(ids.length>50)return failed('PT400','الحد 50 طلبًا في المرة الواحدة');
   if(known)return known.sent===sent?answer(known.answer):failed('PT409','معرف العملية استُخدم لبيانات مختلفة');
   const before=[],results=ids.map((order_id,at)=>{
    const o=S.orders.find(x=>x.id===order_id),to=args.p_items?.[at].captain_id||C1;
    const row=(state,reason=null,needs_reason=false)=>({order_id,order_no:o?.order_no??null,state,reason,captain_id:o?.captain_id??null,captain:o?.captain??null,status:o?.status??null,undo:state==='done'&&!o.final,undo_reason:state==='done'&&o.final||null,...(action==='assign'?{needs_reason}:{})});
    if(!o)return row('refused','الطلب غير موجود');
    const live=['assigned','in_delivery','no_answer','closed','other'].includes(o.status),was={status:o.status,captain_id:o.captain_id,captain:o.captain,captain_phone:o.captain_phone,postponed:o.postponed||null,note:o.note||null};
    const kept=()=>{if(!o.final)before.unshift({id:o.id,was,after:mark(o)});return row('done');};
    if(action==='status'){
     if(!live)return row('refused','لا يمكن تغيير حالة هذا الطلب');
     if(args.p_status==='other'&&!args.p_note)return row('refused','اكتب الملاحظة');
     if(o.status===args.p_status)return row('already');
     Object.assign(o,{status:args.p_status,note:args.p_note||null});return kept();
    }
    if(action==='postpone'){
     if(!o.captain_id)return row('refused','الطلب بلا كابتن؛ يلزم إسناده قبل التأجيل');
     if(!live)return row('refused','حالة الطلب لا تسمح بهذا الإجراء');
     if(!(Date.parse(args.p_deliver_from)>Date.now()))return row('refused','اختر موعد توصيل لاحقاً');
     const same=o.postponed?.deliver_from===args.p_deliver_from&&o.postponed.deliver_to===args.p_deliver_to;
     if(same&&!(args.p_confirmed&&!o.postponed.confirmed))return row('already',args.p_note?'الطلب مؤجل إلى الموعد نفسه؛ لم تُسجَّل الملاحظة أو موعد التذكير':null);
     for(const f of S.followups)if(f.order_id===o.id&&f.version)Object.assign(f,{deliver_from:args.p_deliver_from,deliver_to:args.p_deliver_to,confirmed:!!args.p_confirmed,version:f.version+1});
     o.postponed={reason:args.p_reason||'other',deliver_from:args.p_deliver_from,deliver_to:args.p_deliver_to,confirmed:!!args.p_confirmed,postpone_count:(o.postponed?.postpone_count||0)+(same?0:1)};return kept();
    }
    if(['delivered','cancelled','returned'].includes(o.status))return row('refused','لا يمكن إسناد هذا الطلب');
    if(o.captain_id===to)return row('already');
    if(o.captain_id&&!args.p_reason)return row('refused','الطلب مع الكابتن '+o.captain+'؛ يلزم سبب لنقله',true);
    if(to!==C1&&!args.p_reason)return row('refused','الكابتن المختار ليس كابتن المنطقة؛ يلزم سبب',true);
    Object.assign(o,{status:'assigned',captain_id:to,captain:to===C1?'سامي':S.captains?.find(c=>c.id===to)?.name||'نور',captain_phone:'0944000001'});return kept();});
   const until=Date.now()+3e5,reply={request:args.p_request,action,done:done(results),already:results.filter(r=>r.state==='already').length,refused:refused(results),undo_until:before.length?new Date(until).toISOString():null,results};
   steps[args.p_request]={sent,answer:reply,before,until,action};return answer(reply);
  }
  if(name==='admin_followups'){const now=S.followups.filter(f=>args.p_filter!=='overdue');return answer({rows:now,counts:{today:0,tomorrow:0,later:0,overdue:0,postponed:S.followups.length,unconfirmed:0}});}
  // The result of a call (20261231033000_followup_result.sql): one follow-up, one request, and the version that the page read.
  if(name==='admin_followup_result'){
   const f=S.followups.find(x=>x.id===args.p_id),known=S.results||(S.results={});
   if(known[args.p_request])return answer(known[args.p_request]);
   if(!f)return failed('PT409','أُغلقت هذه المتابعة؛ حدّث الصفحة');
   if(args.p_expected_version!==f.version)return failed('PT409','تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة');
   if(args.p_result==='confirmed'&&f.kind==='postpone'&&Date.parse(f.deliver_to)<=Date.now())return failed('PT400','انتهت فترة التوصيل؛ حدد موعدًا جديدًا');
   if(args.p_remind_at&&args.p_remind_at>f.deliver_from)return failed('PT400','موعد الاتصال يجب أن يسبق بداية فترة التوصيل');
   Object.assign(f,{version:f.version+1,outcome:args.p_result==='confirmed'?'agreed':args.p_result,note:args.p_note,...(args.p_result==='confirmed'?{confirmed:true}:{due_at:args.p_remind_at||f.due_at}),...(args.p_result==='confirmed'&&f.kind==='call'?{status:'done'}:{})});
   if(f.status==='done')S.followups.splice(S.followups.indexOf(f),1);
   return answer(known[args.p_request]={...f});
  }
  if(name==='admin_decisions'){const of=s=>S.decisions.filter(d=>d.status===s);return answer({rows:of(args.p_status),counts:{open:of('open').length,answered:of('answered').length,closed:of('closed').length}});}
  if(name==='admin_captain_payment_request'){const r=S.requests.find(x=>x.id===args.p_id);return answer({...r,captain_balance:100000,captain_delivery:0,captain_shipping:0,can_decide:true,others:[],recent:[]});}
  if(name==='admin_captain_payment_requests'){const st=args.p_filter?.status||'pending',of=s=>S.requests.filter(r=>r.status===s),pending=of('pending'),total=pending.reduce((a,r)=>a+r.amount,0);
   return answer({rows:st==='all'?S.requests:of(st),counts:{pending:pending.length,approved:of('approved').length,rejected:0,cancelled:0,all:S.requests.length},pending_total:total,pending_by_captain:{c1:{count:pending.length,total}},captains:[{id:'c1',name:'سامي'}],can_decide:true});}
  if(name==='express_report'&&args.p_action==='paid'&&window.expressFails){const message=window.expressFails;window.expressFails='';return Promise.resolve({data:null,error:{code:'P0001',message}});}
  if(name==='express_report')return answer({from:'2026-12-14',to:'2026-12-20',today:'2026-12-20',day:'2026-12-19',rows:[],reasons:[],
   rewards:[{captain:C1,name:'سامي',score:{n:10,delivered:6,fees:1500,rate:10,amount:150}},{captain:C2,name:'نور',approved:true,score:{n:10,delivered:8,fees:2000,rate:15,amount:300}}]});
  if(name==='express_admin')return answer(args.p_action==='history'?{events:[],messages:[]}:{paused:false,policies:{},orders:S.express});
  const slice=(rows,size=50)=>({total:rows.length,rows:rows.slice(args.p_offset||0,(args.p_offset||0)+size)});
  if(name==='working_orders')return answer(S.orders);
  if(name==='admin_inventory_warehouses')return answer(S.warehouses);
  if(name==='admin_inventory_page')return answer(slice(S.stock.filter(p=>p.name.includes(args.p_search||'')&&(args.p_state==='all'||args.p_state===p.stock_state)),args.p_limit));
  if(name==='admin_inventory_movements')return answer(slice(S.movements));
  // A list with its sort, or the refusal of one it does not know.
  const page=(rows,columns,size)=>{const list=sorted(rows,args.p_sort,columns);return list?answer(slice(list,size)):failed('P0001','ترتيب غير معروف');};
  if(name==='inventory_invoice_page')return page(S.invoices.filter(i=>(args.p_status==='all'||args.p_status===i.status)&&i.reference.includes(args.p_search||'')),
   {number:i=>i.invoice_no,warehouse:i=>i.warehouse_name,sender:i=>i.submitter_name,received:i=>i.received_on,lines:i=>i.lines,status:i=>['pending','approved','rejected'].indexOf(i.status),created:i=>i.created_at});
  if(name==='inventory_invoice_details')return answer(S.invoices.find(i=>i.id===args.p_id));
  if(name==='admin_decide_inventory_invoice'){Object.assign(S.invoices.find(i=>i.id===args.p_id),{status:args.p_approve?'approved':'rejected'});setTimeout(()=>window.signal('invoices','invoice',args.p_id),0);return answer(null);}
  // The oldest first, as the server gives them.
  if(name==='admin_pending_inventory_invoices')return answer(slice(S.invoices.filter(i=>i.status==='pending').reverse(),3));
  if(name==='stock_transfer_page')return page(S.transfers.filter(t=>args.p_status==='all'||args.p_status===t.status).map(t=>({...t,remaining:t.items[0].remaining,differences:0})),
   {number:t=>t.transfer_no,source:t=>t.source_name,destination:t=>t.destination_name,captain:t=>t.captain_name,status:t=>['draft','ready','in_transit','partial','completed','cancelled'].indexOf(t.status),remaining:t=>t.remaining,differences:t=>t.differences,updated:t=>t.updated_at});
  if(name==='admin_user_directory'){
   const found=S.people.filter(p=>!args.p_search||p.name.includes(args.p_search)),columns={captain:{name:p=>p.name,warehouse:p=>p.warehouse,province:p=>p.province,areas:p=>p.areas,due:p=>p.due,delivered:p=>p.delivered,status:p=>p.active?0:2},
    marketer:{name:p=>p.name,team:p=>p.team,supervisor:p=>p.supervisor,province:p=>p.province,status:p=>p.status,balance:p=>p.balance,held:p=>p.held}}[args.p_role]||{name:p=>p.name,teams:p=>p.teams,marketers:p=>p.marketers,province:p=>p.province,status:p=>p.active?0:1,balance:p=>p.balance,held:p=>p.held};
   const list=sorted([...found].sort((a,b)=>words.compare(a.name,b.name)),args.p_sort,columns);if(!list)return failed('P0001','ترتيب غير معروف');
   return answer({role:args.p_role,total:found.length,offset:args.p_offset||0,limit:args.p_limit,counts:{captain:S.people.length,marketer:34,supervisor:5,manager:2,deputy:3},rows:list.slice(args.p_offset||0,(args.p_offset||0)+(args.p_limit||50))});
  }
  if(name==='admin_team_directory'){
   const f=args.p_filters||{},rows=S.teams.filter(t=>(!f.search||(t.name+t.code).includes(f.search)||String(t.team_no)===f.search)&&(!f.status||f.status==='all'||f.status==='active'&&t.active||f.status==='inactive'&&!t.active));
   const list=old?rows:sorted(rows,f.sort,{number:t=>t.team_no,name:t=>t.name,marketers:t=>t.marketers,supervisor:t=>t.supervisor,pending:t=>t.pending});if(!list)return failed('P0001','ترتيب غير معروف');
   return answer({total:rows.length,offset:args.p_offset,limit:args.p_limit,rows:list.slice(args.p_offset,args.p_offset+args.p_limit),
    summary:{teams:S.teams.length,active:S.teams.filter(t=>t.active).length,approved:S.teams.reduce((n,t)=>n+t.marketers,0),pending:0,capacity:100,warn:95,full:0,near:0,team_requests:0}});
  }
  if(name==='admin_team_filters')return answer({supervisors:[],managers:[],deputies:[]});
  if(name==='admin_team_details'){const t=S.teams.find(x=>x.id===args.p_team),lead=role=>t[role+'_id']?{id:t[role+'_id'],name:t[role],phone:null}:null;
   return t?answer({...t,supervisor:lead('supervisor'),manager:lead('manager'),deputy:lead('deputy'),members:{approved:t.marketers,pending:t.pending},orders:{}}):failed('PT404','الفريق غير موجود');}
  if(name==='team_directory')return answer({accounts:[],teams:S.teams.map(t=>({id:t.id,name:t.name,join_code:t.code,active:t.active,default_margin:t.margin,supervisor_id:t.supervisor_id,manager_id:t.manager_id,deputy_id:t.deputy_id}))});
  if(name==='save_sales_team'){const t=S.teams.find(x=>x.id===args.p_id),d=args.p_data;if(t.locked)return failed('P0001','اختر مشرفة فعالة');
   Object.assign(t,{name:d.name,code:d.join_code,active:d.active,supervisor_id:d.supervisor_id,manager_id:d.manager_id,deputy_id:d.deputy_id,...(d.default_margin?{margin:Number(d.default_margin)}:{})});return answer(t.id);}
  if(name==='stock_transfer_details')return answer(S.transfers.find(t=>t.id===args.p_id));
  if(name==='admin_stock_attention')return answer(S.supply);
  if(name==='admin_attention')return answer({items:S.attention});
  // Nothing waits outside the orders, and no notice came (console-waiting.js, console-notices.js): a test that wants some replies itself.
  if(name==='admin_waiting_work')return answer({items:[]});
  if(name==='admin_notifications')return answer({filter:args.p_filter,total:0,unread:0,action_count:0,action:[],rows:[]});
  if(name==='admin_home_trends')return answer(S.trends);
  if(name==='peer_transfer_attention')return answer(S.peer);
  if(name==='admin_rounds')return answer({rows:[],open:S.rounds});
  if(name==='admin_open_inquiry_count')return answer(S.inquiries);
  if(name==='admin_leadership_summary')return answer(S.leadership);
  return answer([]);
 }})};`;
let browser,server,origin;
before(async()=>{
 const root=path.resolve('dist');
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname,file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',{'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'}[path.extname(file)]||'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
});
after(async()=>{await browser?.close();server?.close();});
const DESK={width:1440,height:900},PHONE={width:390,height:844};
/** A signed-in console on `hash`; every page error fails the test that opened it. `site`: the address of a server of the test's own. */
// What a failed journey leaves behind (the workflow keeps test-results/): the screen, and what happened to the presses and
// the windows before it, which the words of a timeout do not say. The data of this server is made up.
const watchPresses=()=>{
 const seen=window.pressLog=[],note=(kind,e)=>{
  const n=e.target,b=n?.closest?.('button,a,[data-action]');
  seen.push({at:Math.round(performance.now()),kind,on:b?.dataset.action||b?.textContent.trim().slice(0,40)||n?.id||n?.nodeName,in:n?.closest?.('dialog')?.id||'page'});if(seen.length>80)seen.shift();
 };
 for(const kind of ['pointerdown','pointerup','pointercancel','click','close','cancel'])window.addEventListener(kind,e=>note(kind,e),true);
};
async function keep(name,page){
 const at='test-results/console-journeys/'+name.replace(/[^\p{L}\p{N}]+/gu,'-').slice(0,90);await fs.mkdir(path.dirname(at),{recursive:true});
 const state=await page.evaluate(()=>({at:Math.round(performance.now()),hash:location.hash,focus:document.activeElement?.dataset?.action||document.activeElement?.id||document.activeElement?.nodeName,
  windows:[...document.querySelectorAll('dialog')].filter(d=>d.open||d.id==='sheet').map(d=>({id:d.id,open:d.open,class:d.className,words:d.innerText.slice(0,1500)})),presses:window.pressLog}));
 await fs.writeFile(at+'.json',JSON.stringify(state,null,1));await page.screenshot({path:at+'.png',timeout:5000});
}

async function open(t,hash,{size=DESK,setup=()=>{},arg,options={},clock=false,site=origin}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport:size,hasTouch:size.width<760,...options}),errors=[];
 context.setDefaultTimeout(10000);
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(site)?r.continue():r.abort());
 await context.addInitScript(setup,arg);await context.addInitScript(watchPresses);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 // With its own clock a test can put time behind it (page.clock.fastForward); clock:{time} is where it starts.
 if(clock)await page.clock.install(clock===true?{}:clock);
 t.after(async()=>{if(t.error)await keep(t.name,page).catch(()=>{});await context.close();assert.deepEqual(errors,[]);});
 await page.goto(site+'/console#'+hash);
 return page;
}
const live=page=>page.locator('.topbar .live-state[data-state="live"]');
const reads=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).length,name);
/** The words under 4.5:1 and the icons under 3:1 in `rows`, in every style and accent of the console, on the ground they are
    seen on. The rows keep the tint of a change while it runs. */
const weakText=(page,rows)=>page.evaluate(rows=>{
 for(const n of document.querySelectorAll('.live-changed'))clearTimeout(n.liveTint);
 const root=document.documentElement;root.setAttribute('data-nc-motion','reduce');
 const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});c.canvas.width=c.canvas.height=1;
 const over=(top,under)=>{c.fillStyle=under;c.fillRect(0,0,1,1);c.fillStyle=top;c.fillRect(0,0,1,1);const [r,g,b]=c.getImageData(0,0,1,1).data;return `rgb(${r},${g},${b})`;};
 const ground=n=>{const list=[];for(let x=n;x;x=x.parentElement)list.push(getComputedStyle(x).backgroundColor);return list.reverse().reduce((under,top)=>over(top,under),'rgb(255,255,255)');};
 const light=color=>{const [r,g,b]=color.match(/\d+/g).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
 const ratio=n=>{const under=ground(n),[a,b]=[light(over(getComputedStyle(n).color,under)),light(under)].sort((x,y)=>y-x);return (a+.05)/(b+.05);};
 const found=[];
 for(const style of ['modern','minimal','glass','dark'])for(const accent of ['forest','olive','slate']){
  root.setAttribute('data-nc-style',style);root.setAttribute('data-accent',accent);
  for(const row of document.querySelectorAll(rows))for(const n of [row,...row.querySelectorAll('*')]){
   if(!n.getClientRects().length||getComputedStyle(n).visibility==='hidden'||parseFloat(getComputedStyle(n).fontSize)===0)continue;
   const own=[...n.childNodes].some(x=>x.nodeType===3&&x.data.trim()),mark=n.matches('.round-icon,.creq-done-mark,.creq-arrow');
   if(own&&ratio(n)<4.5||mark&&ratio(n)<3)found.push([style,accent,row.className,n.nodeName+'.'+n.className,n.textContent.trim().slice(0,20),ratio(n).toFixed(2)].join(' '));
  }
 }
 return found;
},rows);
module.exports={open,live,reads,weakText,DESK,PHONE,uuid:n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')};
