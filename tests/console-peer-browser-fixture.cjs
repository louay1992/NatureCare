/* Synthetic administrator RPC responses shared by the peer console journeys. */
module.exports=`
const session={user:{id:'peer-qa',email:'peer-qa@example.test'},access_token:'fixture'};
const answer=data=>Promise.resolve({data,error:null});
window.calls=[];window.settings={stock_enabled:false,cash_enabled:false,max_amount:null,daily_limit:null,reminder_hours:null,escalation_hours:null};
window.policyRows=[{captain_id:'c1',name:'كابتن المزة',province_id:'pr1',stock_enabled:null,cash_enabled:null,max_amount:null,daily_limit:null,revision:0},{captain_id:'c2',name:'كابتن كفرسوسة',province_id:'pr1',stock_enabled:null,cash_enabled:null,max_amount:null,daily_limit:null,revision:0}];window.policyConflict=false;window.proofCalls=[];window.badProofOrigin=false;
const rows=[
 {id:'cash-81',reference:'NC-CASH-81',transfer_no:81,kind:'cash',status:'disputed',revision:3,sender_id:'c1',receiver_id:'c2',sender_name:'كابتن المزة',receiver_name:'كابتن كفرسوسة',amount:500000,currency:'ل.س',units:0,note:'اختلاف قبل المطابقة',handed_over:true,created_at:'2026-12-01T07:00:00Z',updated_at:'2026-12-01T08:00:00Z',me_role:'admin',items:[],actions:['admin_accept','admin_return'],events:[{action:'send',actor:'كابتن المزة',date:'2026-12-01T07:00:00Z',revision:1,note:'تسليم عهدة'},{action:'dispute',actor:'كابتن كفرسوسة',date:'2026-12-01T08:00:00Z',revision:3,note:'أحتاج مطابقة النقد',payload:{actual_amount:490000}}]},
 {id:'stock-82',reference:'NC-STOCK-82',transfer_no:82,kind:'stock',status:'accepted',revision:2,sender_id:'c1',receiver_id:'c2',sender_name:'كابتن المزة',receiver_name:'كابتن كفرسوسة',source_name:'مستودع المزة',destination_name:'مستودع كفرسوسة',amount:null,currency:'ل.س',item_count:2,units:13,note:'<img src=x onerror=window.xss=true>',handed_over:true,created_at:'2026-12-01T07:30:00Z',updated_at:'2026-12-01T08:00:00Z',me_role:'admin',actions:['reverse'],items:[{product_id:'p1',name:'زيت الأرغان للعناية اليومية مع اسم طويل للاختبار',qty:10,image:null,source_before:50,source_after:40,destination_before:5,destination_after:15},{product_id:'p2',name:'صابون الغار',qty:3,image:null}],events:[{action:'send',actor:'كابتن المزة',date:'2026-12-01T07:30:00Z',revision:1},{action:'accept',actor:'كابتن كفرسوسة',date:'2026-12-01T08:00:00Z',revision:2}]}
];
rows.push(...[83,84].map((n,i)=>({...structuredClone(rows[0]),id:'cash-'+n,reference:'NC-CASH-'+n,transfer_no:n,status:'pending',revision:1,amount:[150000,250000][i],note:'',handed_over:false,events:[{action:'send',actor:'كابتن المزة',date:'2026-12-01T07:00:00Z',revision:1}]})));
rows.push({...structuredClone(rows[0]),id:'cash-85',reference:'NC-CASH-85',transfer_no:85,status:'accepted',revision:2,amount:620000,receipt:{sender:{before:1000000,after:380000},receiver:{before:200000,after:820000}},actions:['reverse']});
const requests=[{id:'req-90',request_no:90,reference:'NC-REQ-90',requester_id:'c1',provider_id:'c2',requester_name:'كابتن المزة',provider_name:'كابتن كفرسوسة',status:'requested',revision:1,note:'منتجات لتجهيز طلبات المنطقة',created_at:'2026-12-01T06:00:00Z',updated_at:'2026-12-01T06:00:00Z',item_count:1,units:4,transfer_id:null,me_role:'admin',actions:[],items:[{product_id:'p1',name:'زيت الأرغان',image:null,qty:4}],events:[{action:'request',actor:'كابتن المزة',date:'2026-12-01T06:00:00Z'}]},{id:'req-91',request_no:91,reference:'NC-REQ-91',requester_id:'c2',provider_id:'c1',requester_name:'كابتن كفرسوسة',provider_name:'كابتن المزة',status:'fulfilled',revision:2,note:'',created_at:'2026-12-01T07:00:00Z',updated_at:'2026-12-01T08:00:00Z',item_count:1,units:3,transfer_id:'stock-82',me_role:'admin',actions:[],items:[{product_id:'p2',name:'صابون الغار',image:null,qty:3}],events:[]}];
window.failAction=true;window.holdAction=false;window.holdDetails=false;window.holdList=false;window.failPage=false;
window.supabase={createClient:()=>({
 storage:{from:bucket=>({createSignedUrl:async(path,seconds)=>{window.proofCalls.push({bucket,path,seconds});return{data:{signedUrl:(window.badProofOrigin?'https://example.invalid':new URL(DELIVERY_CONFIG.supabaseUrl).origin)+'/storage/v1/object/sign/'+bucket+'/'+path+'?token=synthetic'},error:null};}})},
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>answer(table==='captains'?[{id:'c1',name:'كابتن المزة',active:true},{id:'c2',name:'كابتن كفرسوسة',active:true}]:table==='notifications'?[{id:'n1',kind:'peer_transfer',peer_transfer_id:'cash-81',title:'مطابقة تحويل بين الكباتن',body:'عملية بحاجة إلى متابعة',created_at:'2026-12-01T08:00:00Z'}]:[]).then(ok,err)};for(const key of ['select','order','limit','range','eq'])q[key]=()=>q;return q;},
 rpc:(name,args={})=>{
  // A server before the notification centre: its notices are the rows above (the centre itself: tests/console-notices-browser.cjs).
  if(name==='admin_notifications')return Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function'}});
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full'});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],settings:{currency:'ل.س'},provinces:[{id:'pr1',name:'دمشق'}],areas:[],audit:[],teams:[],memberships:[],media:[]});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_pending_inventory_invoices')return answer({total:0,rows:[]});
  if(name==='peer_transfer_captain_policy'){if(args.p_policy){const row=window.policyRows.find(r=>r.captain_id===args.p_captain);if(window.policyConflict||args.p_policy.revision!==row.revision)return Promise.resolve({data:null,error:{message:'تغيّرت قواعد الكابتن. أعد فتح أحدث نسخة.'}});Object.assign(row,args.p_policy,{revision:row.revision+1});}return answer({rows:structuredClone(window.policyRows),settings:window.settings});}
  if(name==='peer_stock_request_page'){const f=args.p_filters||{},matches=requests.filter(r=>(f.status==='all'||!f.status||r.status===f.status)&&(!f.search||r.reference.includes(f.search)));return answer({rows:structuredClone(matches),total:matches.length,incoming_count:0});}
  if(name==='peer_stock_request_details')return answer(structuredClone(requests.find(r=>r.id===args.p_id)));
  if(name==='peer_transfer_analytics')return answer({issued_at:'2026-12-01T10:00:00Z',summary:{transfers:5,pending:3,disputed:1,stock_units:13,by_currency:[{currency:'ل.س',amount:620000,pending:990000}]},captains:[{captain_id:'c1',name:'كابتن المزة',sent:2,received:0,pending:3,stock_units:13,cash:[{currency:'ل.س',sent:620000,received:0}]},{captain_id:'c2',name:'كابتن كفرسوسة',sent:0,received:2,pending:3,stock_units:13,cash:[{currency:'ل.س',sent:0,received:620000}]}],products:[{product_id:'p1',name:'زيت الأرغان',units:10,transfers:1},{product_id:'p2',name:'صابون الغار',units:3,transfers:1}],routes:[{source_id:'w1',source_name:'مستودع المزة',destination_id:'w2',destination_name:'مستودع كفرسوسة',transfers:2,units:13,cash:[{currency:'ل.س',amount:620000}]}]});
  if(name==='peer_proof_list')return answer([{id:'proof-1',name:'إثبات الاستلام.png',mime_type:'image/png',size_bytes:1800,bucket:'captain-peer-proofs',path:args.p_transfer+'/proof-1.png',created_at:'2026-12-01T08:00:00Z'}]);
  if(name==='peer_transfer_attention')return answer({pending:rows.filter(r=>r.status==='pending').length,disputed:rows.filter(r=>r.status==='disputed').length,overdue:rows.filter(r=>r.overdue&&['pending','disputed'].includes(r.status)).length});
  if(name==='peer_transfer_settings'){if(args.p_settings)window.settings={...args.p_settings};return answer(window.settings);}
  if(name==='peer_transfer_page'||name==='peer_transfer_export'){
   if(window.failPage)return Promise.resolve({data:null,error:{message:'ليس لديك تفويض لقراءة السجل'}});
   const f=args.p_filters||{},base=rows.filter(r=>(f.kind==='all'||r.kind===f.kind)&&(!f.search||r.reference.includes(f.search)||r.sender_name.includes(f.search))&&(!f.province_id||f.province_id==='pr1')&&(!f.currency||r.currency===f.currency)),selected=base.filter(r=>f.status==='overdue'?!!r.overdue:f.status==='all'||!f.status||r.status===f.status);
   if(name==='peer_transfer_export')return answer({rows:structuredClone(selected),total:selected.length,issued_at:'2026-12-01T10:00:00Z'});
   const result={rows:selected.slice(args.p_offset||0,(args.p_offset||0)+50),total:selected.length,stats:{pending:base.filter(r=>r.status==='pending').length,disputed:base.filter(r=>r.status==='disputed').length,overdue:base.filter(r=>r.overdue).length},attention:1,incoming_count:0};
   if(window.holdList&&f.search==='old')return new Promise(resolve=>window.releaseList=()=>resolve({data:{...result,rows:[{...rows[0],reference:'OLD RESPONSE'}],total:1},error:null}));
   return answer(result);
  }
  if(name==='peer_transfer_details'){
   const row=structuredClone(rows.find(r=>r.id===args.p_id));
   if(window.holdDetails)return new Promise(resolve=>window.releaseDetails=()=>resolve({data:row,error:null}));
   return answer(row);
  }
  if(name==='peer_transfer_action'){
   if(window.failAction){window.failAction=false;return Promise.resolve({data:null,error:{message:'انقطع الاتصال. أعد المحاولة بنفس المرجع.'}});}
   const commit=()=>{const row=rows.find(r=>r.id===args.p_id);row.status=args.p_action==='reverse'?'reversed':args.p_action==='admin_return'?'cancelled':'accepted';row.revision++;row.actions=row.status==='accepted'?['reverse']:[];
    row.events.push({action:args.p_action,actor:'الإدارة',date:'2026-12-01T09:00:00Z',revision:row.revision,note:args.p_payload.note});
    if(row.kind==='cash')row.receipt={sender:{before:1000000,after:500000},receiver:{before:200000,after:700000}};
    return {data:row,error:null};};
   return window.holdAction?new Promise(resolve=>window.releaseAction=()=>resolve(commit())):Promise.resolve(commit());
  }
  return answer([]);
 },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};
`;
