// Harness and fixture for the administrator investment centre (route `investments`) and the product studio's
// investment tab: isolated answers shaped exactly as docs/investment/server-contract.md (section 5), with recorded
// calls. Every money rule stays on the server: the fixture only answers. Scenarios are added below one at a time.
// Needs `npm run build` first. INVEST_SHOTS=<dir> also saves screenshots of each destination.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'admin-test',email:'admin@example.test'},access_token:'fixture'};
window.invCalls=[];window.invFail={};window.invSigned=[];window.invUploads=[];
const CUR='ل.س',T='2026-12-03T08:00:00Z';
const settings={revision:4,enabled:false,selected_enabled:true,collective_enabled:false,baskets_enabled:false,transfers_enabled:true,cash_deposit_enabled:true,cash_deposit_min:10000,cash_deposit_max:null,
 shamcash_enabled:false,shamcash_code:null,shamcash_name:null,shamcash_instructions:null,shamcash_qr_path:null,shamcash_min:0,shamcash_max:null,team_sales_policy:'exclude',settlement_enabled:false,
 early_close_enabled:false,allocation_policy:'oldest_eligible',currency:CUR,updated_at:T,updated_by:'admin@example.test',job_scheduled:false};
const ev=(kind,label,actor,note)=>({at:T,kind,label,note:note||null,actor});
const sham=(id,no,user,status,extra)=>Object.assign({id,deposit_no:no,reference:'NC-DEP-'+no,channel:'shamcash',status,status_label:{pending_review:'بانتظار التحقق',needs_info:'مطلوب توضيح',confirmed:'تم اعتماد الإيداع',rejected:'رُفض الطلب'}[status],
 amount:200000,confirmed_amount:null,currency:CUR,revision:2,created_at:T,updated_at:T,entry_id:null,can:{cancel:true,submit:false},cash:null,
 shamcash:{destination:{code:'SC-778812',name:'NatureCare <i>رسمي</i>',instructions:'حوّل المبلغ ثم أرسل رقم العملية.',qr_path:null},reference:'TX-900'+no,declared_amount:200000,proof_path:'u-'+no+'/'+id+'/proof.jpg',submitted_at:T,info_request:null,reject_reason:null,reviewed_at:null},
 events:[ev('created','أُنشئ الطلب','you'),ev('submitted','أُرسل مرجع التحويل','you')],user_id:'u-'+no,user_name:user,user_phone:'09330000'+no,user_role:'marketer',custody_before:null,custody_after:null,duplicates:0},extra||{});
const cash=(id,no,user,status,extra)=>Object.assign({id,deposit_no:no,reference:'NC-DEP-'+no,channel:'captain_cash',status,status_label:{pending:'بانتظار الكابتن',confirmed:'تم استلام الإيداع',cancelled:'أُلغي الطلب'}[status],
 amount:150000,confirmed_amount:status==='confirmed'?150000:null,currency:CUR,revision:1,created_at:T,updated_at:T,entry_id:null,can:{cancel:true,submit:false},shamcash:null,
 cash:{area_id:'a-1',area:'المزة',province:'دمشق',captain_name:'سامي',captain_phone:'0944000001',contact_name:user,contact_phone:'0933000099',note:null,difference_reason:null,confirmed_at:status==='confirmed'?T:null,decline_reason:null},
 events:[ev('created','أُنشئ الطلب','you'),ev('assigned','أُسند إلى الكابتن سامي','system')],user_id:'u-'+no,user_name:user,user_phone:'09330000'+no,user_role:'supervisor',custody_before:status==='confirmed'?50000:null,custody_after:status==='confirmed'?200000:null,duplicates:0},extra||{});
const deposits=[sham('d-1',31,'<b>ريم</b>','pending_review',{duplicates:1}),sham('d-2',32,'هدى','pending_review'),sham('d-3',33,'سلمى','pending_review'),cash('d-4',34,'نور','pending'),cash('d-5',35,'لمى','confirmed')];
const open=['pending','awaiting_transfer','pending_review','needs_info'];
const wallet=(a,h,p,r,g)=>({available:a,held:h,active_principal:p,recovered_principal:r,realized_profit:g,withdrawable:a,pending_deposits:200000,pending_deposit_count:1});
const wallets=[{user_id:'u-31',user_name:'<b>ريم</b>',user_phone:'0933000031',user_role:'marketer',wallet:wallet(250000,0,300000,200000,20000),positions_active:1,last_entry_at:T},
 {user_id:'u-35',user_name:'لمى',user_phone:'0933000035',user_role:'supervisor',wallet:wallet(500000,100000,0,0,0),positions_active:0,last_entry_at:T}];
const entry=(seq,kind,title,direction,amount,before,after)=>({id:'e-'+seq,seq,at:T,kind,group:'transfer',title,direction,amount,status:'posted',reference:'NC-TRF-'+seq,before,after,ref_type:'transfer',ref_id:'t-'+seq,note:null});
const statement={user:{id:'u-31',name:'<b>ريم</b>',phone:'0933000031',role:'marketer'},wallet:wallets[0].wallet,currency:CUR,total:2,offset:0,
 rows:[entry(2,'selected_fund','مشاركة في منتج','out',500000,750000,250000),entry(1,'transfer_in','تحويل من الرصيد المالي','in',750000,0,750000)]};
const transfers=[{id:'t-1',transfer_no:12,reference:'NC-TRF-12',direction:'to_invest',amount:750000,currency:CUR,fee:0,status:'completed',at:T,financial:{before:900000,after:150000},investment:{before:0,after:750000},user_id:'u-31',user_name:'<b>ريم</b>',user_phone:'0933000031'}];
const position=(id,no,model,status,extra)=>Object.assign({id,position_no:no,reference:'NC-INV-'+no,model,status,status_label:status==='active'?'نشطة':'محجوزة',product:{id:'p-1',name:'كريم <u>الورد</u>',image:null},currency:CUR,unit_cost:100000,unit_profit:10000,
 pieces:model==='selected'?5:null,shares:model==='collective'?10:null,shares_total:model==='collective'?100:null,principal:500000,terms_version:3,team_policy:'exclude',confirmed_at:T,revision:2,
 progress:{waiting:2,reserved:1,awaiting_settlement:0,settled:2},recovered_principal:200000,realized_profit:20000,remaining_principal:300000,campaign:null,basket:null,can:{cancel:false},
 user_id:'u-31',user_name:'<b>ريم</b>',user_phone:'0933000031'},extra||{});
const positions=[position('pos-1',45,'selected','active'),position('pos-2',46,'collective','held',{campaign:{id:'c-2',title:'دفعة الشتاء',reference:'NC-CMP-4'},recovered_principal:0,realized_profit:0,progress:{waiting:0,reserved:0,awaiting_settlement:0,settled:0}})];
const campaign=(id,no,title,status,extra)=>Object.assign({id,campaign_no:no,reference:'NC-CMP-'+no,title,note:null,status,status_label:{draft:'مسودة',open:'الاكتتاب مفتوح',active:'نشطة',cancelled:'أُلغيت'}[status],product:{id:'p-1',name:'كريم الورد',image:null},
 currency:CUR,batch_qty:100,shares_total:100,share_price:100000,unit_cost:100000,unit_profit:10000,min_shares:1,max_shares:20,subscribed_shares:status==='draft'?0:60,remaining_shares:status==='draft'?100:40,my_shares:0,
 opens_at:T,closes_at:'2026-12-20T08:00:00Z',activated_at:null,closed_at:null,sold_units:0,settled_units:0,revision:3,warehouse_ids:null,warehouses:null,
 subscribers:status==='draft'?[]:[{user_id:'u-31',user_name:'<b>ريم</b>',shares:10,amount:1000000,position_id:'pos-2',status:'held'}],can:{open:status==='draft',activate:false,cancel:status==='open',close:false}},extra||{});
const campaigns=[campaign('c-1',3,'دفعة <b>الربيع</b>','draft'),campaign('c-2',4,'دفعة الشتاء','open')];
const baskets=[{id:'b-1',title:'سلة العناية',note:null,revision:1,status:'preview',currency:CUR,items:[{product:{id:'p-1',name:'كريم الورد'},pieces:5,terms_id:'tm-3',terms_version:3,unit_cost:100000,unit_profit:10000,team_policy:'exclude',fundable:40,allowed:true,reason:null},
 {product:{id:'p-2',name:'زيت الأرغان'},pieces:2,terms_id:'tm-9',terms_version:1,unit_cost:50000,unit_profit:4000,team_policy:'exclude',fundable:10,allowed:true,reason:null}],principal:600000,profit_at_completion:58000,available:true,reason:null}];
const sales=[{order_item_id:'oi-1',order_id:'o-1',order_no:120,product:{id:'p-1',name:'كريم الورد'},qty:3,source:'marketer_app',seller_name:'<b>ريم</b>',seller_role:'marketer',supervisor_name:'لمى',attribution:'seller',attribution_version:1,state:'open',
  order_created_at:T,eligible_at:null,linked:2,unlinked:1,links:[{id:'l-1',model:'selected',reference:'NC-INV-45',user_name:'هدى',qty:2,status:'reserved'}],skipped:[{reference:'NC-INV-47',user_name:'<b>ريم</b>',reason:'self'},{reference:'NC-INV-48',user_name:'لمى',reason:'team'}]},
 {order_item_id:'oi-2',order_id:'o-2',order_no:121,product:{id:'p-1',name:'كريم الورد'},qty:1,source:'console',seller_name:null,seller_role:null,supervisor_name:null,attribution:'review',attribution_version:1,state:'open',order_created_at:T,eligible_at:null,linked:0,unlinked:1,links:[],skipped:[]},
 {order_item_id:'oi-3',order_id:'o-3',order_no:122,product:{id:'p-2',name:'زيت الأرغان'},qty:2,source:'marketer_app',seller_name:'هدى',seller_role:'marketer',supervisor_name:'لمى',attribution:'seller',attribution_version:2,team_at_correction:true,state:'void',void_reason:'written_off',
  order_created_at:T,eligible_at:null,linked:0,unlinked:2,links:[{id:'l-2',model:'selected',reference:'NC-INV-45',user_name:'هدى',qty:1,status:'released',reason:'written_off'},{id:'l-3',model:'selected',reference:'NC-INV-46',user_name:'سلمى',qty:1,status:'released',reason:'<i>سبب جديد</i>'}],skipped:[]}];
const coverage=[{product_id:'p-1',name:'كريم <u>الورد</u>',image:null,enabled:true,paused:false,funded_open:12,stock_in_scope:60,order_reserved:4,fundable:48,uncovered:0},{product_id:'p-2',name:'زيت الأرغان',image:null,enabled:true,paused:true,funded_open:9,stock_in_scope:5,order_reserved:0,fundable:0,uncovered:4}];
const run=(no,mode)=>({id:'run-'+no,run_no:no,reference:'NC-SET-'+no,mode,cutoff:'2026-12-02T21:00:00Z',at:T,by:'admin@example.test',links:3,pieces:5,principal:500000,profit:50000,positions:2});
const runs=[run(3,'closed_days')];
const preview=mode=>({mode,cutoff:mode==='now'?T:'2026-12-02T21:00:00Z',enabled:settings.settlement_enabled,currency:CUR,links:mode==='now'?4:3,pieces:mode==='now'?7:5,principal:mode==='now'?700000:500000,profit:mode==='now'?70000:50000,positions:2,
 rows:[{position_id:'pos-1',reference:'NC-INV-45',user_name:'<b>ريم</b>',model:'selected',pieces:2,principal:200000,profit:20000},{position_id:'pos-9',reference:'NC-INV-49',user_name:'هدى',model:'selected',pieces:3,principal:300000,profit:30000}]});
const logRows=[{id:2,at:T,actor_kind:'admin',actor_name:'admin@example.test',entity:'deposit',entity_id:'d-5',reference:'NC-DEP-35',action:'confirmed',label:'اعتُمد الإيداع',note:'<b>ملاحظة</b>'},{id:1,at:T,actor_kind:'system',actor_name:null,entity:'settlement',entity_id:'run-3',reference:'NC-SET-3',action:'run',label:'تشغيل التسوية',note:null}];
const terms=(v,extra)=>Object.assign({id:'tm-'+v,product_id:'p-1',version:v,enabled:true,paused:false,unit_cost:100000,unit_profit:10000,currency:CUR,min_pieces:5,max_pieces:10,eligible_qty:100,reserve_qty:0,warehouse_ids:null,warehouses:null,team_policy:'inherit',effective_team_policy:'exclude',effective_at:T,created_at:T,created_by:'admin@example.test',note:null},extra||{});
const product={product:{id:'p-1',name:'كريم الورد',image:null,active:true},current:terms(3),pending:null,versions:[terms(3),terms(2,{unit_profit:8000,note:'<b>قديم</b>'})],stats:{funded_open:12,stock_in_scope:60,order_reserved:4,fundable:48,uncovered:0,positions_active:3,investors:2},warehouses:[{id:'w-1',name:'المستودع الرئيسي'},{id:'w-2',name:'مستودع حلب'}],general_team_policy:'exclude'};
const page=(rows,args)=>({total:rows.length,offset:args&&args.p_offset||0,rows,currency:CUR});
const has=(q,...values)=>!q||values.join(' ').includes(q);
const stale=message=>({error:{code:'NC409',message}});
const admin={
 invest_admin_overview:()=>({settings,currency:CUR,totals:{wallets:2,available:750000,held:100000,active_principal:300000,recovered_principal:200000,realized_profit:20000,pending_deposits:800000,pending_deposit_count:4},
  attention:{shamcash_review:deposits.filter(d=>d.status==='pending_review').length,cash_pending:deposits.filter(d=>d.status==='pending').length,sales_review:1,uncovered_products:1,disputed_links:0},job:{scheduled:false,awaiting_links:3,last_run:runs[0]},as_of:T}),
 invest_admin_settings:a=>{if(a.p_settings){if(a.p_settings.revision!==settings.revision)return stale('تغيّرت الإعدادات منذ قراءتها.');Object.assign(settings,a.p_settings,{revision:settings.revision+1});}return settings;},
 invest_admin_deposits:a=>{const f=a.p_filters;return page(deposits.filter(d=>(!f.channel||d.channel===f.channel)&&(!f.status||(f.status==='open'?open.includes(d.status):f.status==='done'?!open.includes(d.status):d.status===f.status))&&has(f.q,d.reference,d.user_name,d.user_phone)),a);},
 invest_admin_deposit:a=>{const d=deposits.find(d=>d.id===a.p_id);return Object.assign({},d,{proof:d.shamcash?{bucket:'invest-deposit-proofs',path:d.shamcash.proof_path}:null,duplicate_rows:d.duplicates?[{id:'d-9',reference:'NC-DEP-12',user_name:'<b>هدى</b>',status:'confirmed',amount:200000}]:[]});},
 invest_admin_shamcash_decide:a=>{const d=deposits.find(d=>d.id===a.p_id);if(a.p_revision!==d.revision)return stale('تغيّر الطلب منذ قراءته.');
  const to={confirm:['confirmed','تم اعتماد الإيداع'],need_info:['needs_info','مطلوب توضيح'],reject:['rejected','رُفض الطلب']}[a.p_action];Object.assign(d,{status:to[0],status_label:to[1],revision:d.revision+1,confirmed_amount:a.p_action==='confirm'?a.p_amount:null});
  d.events=d.events.concat(ev(to[0],to[1],'admin',a.p_note));return admin.invest_admin_deposit({p_id:d.id});},
 invest_admin_cash_deposit:a=>{const d=deposits.find(d=>d.id===a.p_id);if(a.p_revision!==d.revision)return stale('تغيّر الطلب منذ قراءته.');
  if(a.p_action==='assign'){d.cash.captain_name='ماهر';d.events=d.events.concat(ev('assigned','أُسند إلى الكابتن ماهر','admin'));}
  if(a.p_action==='cancel')Object.assign(d,{status:'cancelled',status_label:'أُلغي الطلب'});
  if(a.p_action==='reverse'){Object.assign(d,{status_label:'معتمد',reversed:{at:T,reason:a.p_payload.reason,entry_id:'e-rev-1'}});d.events=d.events.concat(ev('reversed','عُكس الإيداع بقيد تصحيح','admin',a.p_payload.reason));}
  d.revision++;return admin.invest_admin_deposit({p_id:d.id});},
 invest_admin_wallets:a=>page(wallets.filter(w=>has(a.p_filters.q,w.user_name,w.user_phone)),a),
 invest_admin_statement:()=>statement,
 invest_admin_adjust:a=>entry(3,'admin_adjust','تصحيح إداري',a.p_amount>0?'in':'out',Math.abs(a.p_amount),250000,250000+a.p_amount),
 invest_admin_transfers:a=>page(transfers.filter(t=>!a.p_filters.direction||t.direction===a.p_filters.direction),a),
 invest_admin_positions:a=>page(positions.filter(p=>(!a.p_filters.model||p.model===a.p_filters.model)&&(!a.p_filters.status||a.p_filters.status===p.status||(a.p_filters.status==='open'&&['held','active'].includes(p.status)))),a),
 invest_admin_position:a=>Object.assign({},positions.find(p=>p.id===a.p_id),{links:[{id:'l-1',order_no:120,qty:2,status:'settled',at:T},{id:'l-2',order_no:122,qty:1,status:'reserved',at:T}],
  settlements:[{at:T,day:'2026-12-02',pieces:2,principal:200000,profit:20000,reference:'NC-SET-3'}],events:[{at:T,kind:'confirmed',label:'تأكدت المشاركة',note:null}],can:{cancel:false,close:false}}),
 invest_admin_close_position:a=>admin.invest_admin_position(a),
 invest_admin_campaigns:a=>page(campaigns.filter(c=>!a.p_filters.status||c.status===a.p_filters.status),a),
 invest_admin_campaign:a=>campaigns.find(c=>c.id===a.p_id),
 invest_admin_campaign_save:a=>{let c=campaigns.find(c=>c.id===a.p_id);const d=a.p_data,price=d.batch_qty*d.unit_cost/d.shares_total;
  if(!c){c=campaign(a.p_id,5,d.title,'draft');campaigns.unshift(c);}else if(a.p_revision!==c.revision)return stale('تغيّرت الفرصة منذ قراءتها.');
  Object.assign(c,d,{share_price:price,revision:c.revision+1,remaining_shares:d.shares_total});return c;},
 invest_admin_campaign_action:a=>{const c=campaigns.find(c=>c.id===a.p_id);if(a.p_revision!==c.revision)return stale('تغيّرت الفرصة منذ قراءتها.');
  const to={open:['open','الاكتتاب مفتوح'],activate:['active','نشطة'],cancel:['cancelled','أُلغيت'],close:['closed','مقفلة']}[a.p_action];Object.assign(c,{status:to[0],status_label:to[1],revision:c.revision+1,can:{open:false,activate:false,cancel:to[0]==='open',close:false}});return c;},
 invest_admin_baskets:()=>({enabled:settings.baskets_enabled,rows:baskets}),
 invest_admin_basket_save:a=>{const b={id:a.p_id,title:a.p_data.title,note:a.p_data.note,revision:1,status:a.p_data.status,currency:CUR,items:a.p_data.items.map(i=>({product:{id:i.product_id,name:'منتج'},pieces:i.pieces,unit_cost:100000,unit_profit:10000,allowed:true})),principal:0,profit_at_completion:0,available:true,reason:null};baskets.unshift(b);return b;},
 invest_admin_sales:a=>page(sales.filter(s=>(!a.p_filters.attribution||s.attribution===a.p_filters.attribution)&&(!a.p_filters.link_status||s.links.some(l=>l.status===a.p_filters.link_status))),a),
 invest_admin_sale_attribution:a=>{const s=sales.find(s=>s.order_item_id===a.p_item);Object.assign(s,{attribution:a.p_attribution,attribution_version:s.attribution_version+1});return s;},
 invest_admin_coverage:()=>({currency:CUR,rows:coverage}),
 invest_admin_settlements:a=>page(runs,a),
 invest_admin_settlement_preview:a=>preview(a.p_mode),
 invest_admin_run_settlement:a=>{const r=run(4,a.p_mode);if(!runs.some(x=>x.id===r.id))runs.unshift(r);return r;},
 invest_admin_log:a=>page(logRows.filter(e=>!a.p_filters.entity||e.entity===a.p_filters.entity),a),
 invest_admin_product:()=>product,
 invest_admin_save_product_terms:a=>{const t=terms(4,Object.assign({},a.p_data,{effective_team_policy:a.p_data.team_policy==='inherit'?'exclude':a.p_data.team_policy}));product.current=t;product.versions=[t].concat(product.versions);return t;},
};
const tables={captains:[{id:'cap-1',name:'سامي',active:true,warehouse_id:'w-1'},{id:'cap-2',name:'ماهر',active:true,warehouse_id:'w-1'}],warehouses:[{id:'w-1',name:'المستودع الرئيسي'},{id:'w-2',name:'مستودع حلب'}]};
const goods=[{id:'p-1',name:'كريم الورد',category_id:'cat-1',category:'العناية',price:150000,cost:100000,max_order_qty:5,marketer_profit_cap:20000,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:60,reserved:4},sold_30d:7,updated_at:T,created_at:T},
 {id:'p-2',name:'زيت الأرغان',category_id:'cat-1',category:'العناية',price:90000,cost:50000,max_order_qty:5,marketer_profit_cap:10000,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:5,reserved:0},sold_30d:2,updated_at:T,created_at:T}];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:tables[table]||[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','in','or','gte','lte','lt','gt','abortSignal','maybeSingle','neq','is','not'])q[k]=()=>q;return q;},
 storage:{from:bucket=>({upload:async(path,file,options)=>{window.invUploads.push({bucket,path,type:file.type,size:file.size,upsert:Boolean(options&&options.upsert)});return {data:{path},error:null};},createSignedUrl:async(file,seconds)=>{window.invSigned.push({bucket,file,seconds});return {data:{signedUrl:new URL(DELIVERY_CONFIG.supabaseUrl).origin+'/storage/v1/object/sign/'+bucket+'/'+file+'?token=signed'},error:null};}})},
 rpc:async(name,args)=>{
  let data=[];
  if(name==='my_access')data=window.invAccess||{role:'full'};
  if(name==='subscription_access')data={schema:1,allowed:true,configured:false};
  if(name==='commerce_admin_data')data={categories:[{id:'cat-1',name:'العناية',active:true,position:0}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],staff:[{id:'s-1',user_id:'u-31',name:'ريم',role:'marketer'},{id:'s-2',user_id:'u-35',name:'لمى',role:'supervisor'}]};
  if(name==='commerce_operations_summary')data={waiting:[],waiting_count:0,reservations:[]};
  if(name==='earnings_admin_overview')data={withdrawals:[],captains:[],settings:{},totals:{},negative:[]};
  if(name==='admin_products')data=goods;
  if(name==='admin_catalogue')data={products:goods,collections:[],tags:[]};
  if(name==='commerce_save_product'){window.invCalls.push({name,args});data=args.p_id;}
  if(name.startsWith('invest_')){
   window.invCalls.push({name,args:JSON.parse(JSON.stringify(args||{}))});
   if(window.invMissing)return {data:null,error:{code:'PGRST202',message:'Could not find the function public.'+name}};
   if(window.invFail[name]){const error=window.invFail[name];delete window.invFail[name];return {data:null,error};}
   const out=admin[name]?admin[name](args||{}):null;
   if(out&&out.error)return {data:null,error:out.error};
   data=JSON.parse(JSON.stringify(out));
  }
  return {data,error:null};
 },channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
// One browser and one page for the whole file; the scenarios run in order and share the fixture's state.
const {test,before,after}=require('node:test');
const root=path.resolve('dist'),shots=process.env.INVEST_SHOTS,errors=[];
let server,browser,page,sheet,body,origin;
const calls=name=>page.evaluate(n=>window.invCalls.filter(c=>c.name===n).map(c=>c.args),name);
const tab=name=>page.locator('.inv-nav').getByRole('tab',{name});
const arrived=locator=>locator.waitFor({timeout:8000}).then(()=>true,()=>false);
// A screenshot waits for the arrival motion to end (endless ones, like a skeleton sheen, are not waited for).
const settled=()=>page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect&&a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>{}));
// An open sheet is captured as the viewport: a full-page capture blends the top layer with the page behind it.
const shot=async name=>{if(shots){await fs.mkdir(shots,{recursive:true});await settled();await page.screenshot({path:path.join(shots,name+'.png'),fullPage:!await sheet.isVisible()});}};
before(async()=>{
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html');res.end(bytes);}catch{res.statusCode=404;res.end('missing');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
 origin='http://127.0.0.1:'+server.address().port;
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 sheet=page.locator('#sheet');body=page.locator('.inv-body');
 await page.goto(origin+'/console#investments');
 await page.locator('.inv-nav').waitFor();
});
after(async()=>{await browser?.close();server?.close();});

test('overview: five separate wallet figures, both money gates stated, and a counter opens its own filtered list',async()=>{
 assert.ok(await arrived(page.locator('.inv-kpi strong bdi').first()),'the overview arrives from the server');
 const figure=async label=>(await page.locator('.inv-kpi',{hasText:label}).locator('strong bdi').innerText()).trim();
 assert.deepEqual([await figure('متاح في المحافظ'),await figure('محجوز لاكتتابات'),await figure('أصل نشط'),await figure('أصل مسترد'),await figure('ربح محقق')],['750,000','100,000','300,000','200,000','20,000']);
 assert.ok(await page.locator('.inv-gates').getByText('القسم مغلق أمام المستثمِرات').isVisible()&&await page.locator('.inv-gates').getByText('صرف التسويات موقوف').isVisible());
 assert.ok(await page.getByText('قرارات مالية مفتوحة').isVisible(),'open decisions are shown as open');
 await shot('01-overview');
 await page.locator('.inv-attention-row',{hasText:'تحويلات شام كاش بانتظار التحقق'}).click();
 assert.ok(await arrived(body.getByText('NC-DEP-31')),'the counter opens the deposits list');
 assert.deepEqual((await calls('invest_admin_deposits')).at(-1),{p_filters:{channel:'shamcash',status:'pending_review',q:''},p_offset:0});
 assert.equal(await body.locator('tbody tr').count(),3);
 assert.equal(await tab('الإيداعات').getAttribute('aria-selected'),'true');
 assert.equal(await body.locator('td b b').count(),0,'names from the server are text, never markup');
 await shot('02-deposits');
 assert.deepEqual(errors,[]);
});

test('settings: a save sends only the changed keys with the revision read; a stale revision shows the server values again',async()=>{
 await tab('الإعدادات').click();
 const form=page.locator('#inv-settings-form'),save=form.getByRole('button',{name:'حفظ الإعدادات'});
 assert.ok(await arrived(form),'the settings form arrives');
 assert.ok(await save.isDisabled(),'nothing to save before a change');
 assert.ok(await form.locator('[name=early_close_enabled]').isDisabled(),'an open decision is locked');
 await form.locator('[name=shamcash_enabled]').check();
 await save.click();
 assert.match(await form.locator('[data-inv-error]').innerText(),/رمز الاستلام واسم الحساب/,'Sham Cash needs a code and a name');
 assert.equal((await calls('invest_admin_settings')).filter(a=>a.p_settings).length,0,'refused before any call');
 await form.locator('[name=shamcash_enabled]').uncheck();
 await form.locator('[name=team_sales_policy][value=count]').check();
 await form.locator('[name=cash_deposit_max]').fill('5000000');
 await shot('10-settings');
 // The draft waits in the page, so another section asks nothing; closing the page would lose it, and warns.
 const warns=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
 assert.equal(await warns(),true,'closing the page with changed settings warns');
 await save.click();
 await page.locator('#toast.visible').waitFor();
 assert.equal(await warns(),false,'and not once they are saved');
 assert.deepEqual((await calls('invest_admin_settings')).at(-1),{p_settings:{team_sales_policy:'count',cash_deposit_max:5000000,revision:4}});
 assert.equal(await form.getAttribute('data-revision'),'5','the form now holds the revision the server returned');
 await page.evaluate(()=>{window.invFail.invest_admin_settings={code:'NC409',message:'تغيّرت الإعدادات منذ قراءتها.'};});
 await form.locator('[name=settlement_enabled]').check();
 await save.click();
 assert.ok(await arrived(form.getByText('حُفظت إعدادات أحدث من جهة أخرى')),'the stale save is explained');
 assert.equal(await form.locator('[name=settlement_enabled]').isChecked(),false,'the server value is shown, not the local edit');
 assert.deepEqual(errors,[]);
});

test('Sham Cash review: snapshot, private proof and duplicate warning, then confirm, need-info and reject with one UUID per intent',async()=>{
 const review=async ref=>{await body.locator('tr',{hasText:ref}).getByRole('button',{name:'مراجعة'}).click();assert.ok(await arrived(sheet.getByText('وجهة التحويل وقت بدء الطلب')),'the review sheet opens for '+ref);};
 const decide=()=>calls('invest_admin_shamcash_decide'),form=sheet.locator('#inv-decide-form');
 await tab('الإيداعات').click();
 await review('NC-DEP-31');
 assert.ok(await sheet.getByText('SC-778812').isVisible(),'the destination saved with the request');
 assert.equal(await sheet.locator('i',{hasText:'رسمي'}).count(),0,'the snapshot is text, never markup');
 assert.ok(await sheet.getByText('المرجع نفسه موجود في طلب آخر').isVisible()&&await sheet.getByText('NC-DEP-12').isVisible(),'the duplicate reference is shown with the other request');
 await sheet.getByRole('button',{name:'عرض إثبات التحويل'}).click();
 await sheet.getByRole('link',{name:'فتح المرفق الآن'}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.invSigned.at(-1)),{bucket:'invest-deposit-proofs',file:'u-31/d-1/proof.jpg',seconds:60},'a private link for one minute');
 await shot('03-shamcash-review');
 await sheet.getByRole('button',{name:'اعتماد',exact:true}).click();
 assert.ok(await sheet.getByText('الصورة وحدها ليست دليلًا على وصول المبلغ').isVisible());
 assert.equal(await form.locator('[name=amount]').inputValue(),'','the verified amount is typed by the reviewer, never prefilled');
 await form.locator('[name=amount]').fill('200000');await form.locator('[name=reference]').fill('TX-90031');
 await form.getByRole('button',{name:'اعتماد الإيداع',exact:true}).click();
 // The second step restates what will be written, and a duplicated reference must be acknowledged first.
 const step=form.locator('.inv-confirm'),go=step.getByRole('button',{name:'نعم، اعتماد الإيداع'});
 assert.ok(await arrived(step),'the approval asks for a confirmation that restates it');
 assert.equal((await decide()).length,0,'nothing is sent before the confirmation');
 assert.ok(await step.getByText('200,000').isVisible()&&await step.getByText('TX-90031').isVisible()&&await step.getByText('0933000031').isVisible(),'amount, reference and person are restated');
 assert.ok(await step.getByText('NC-DEP-12').isVisible()&&await go.isDisabled(),'a duplicated reference locks the final button');
 await step.locator('[data-inv-ack]').check();
 await go.click();
 assert.ok(await arrived(sheet.locator('.inv-receipt')),'a receipt appears after the server confirmed');
 const confirmed=(await decide()).at(-1);
 assert.match(confirmed.p_request,/^[0-9a-f-]{36}$/);
 assert.deepEqual({...confirmed,p_request:''},{p_id:'d-1',p_request:'',p_revision:2,p_action:'confirm',p_amount:200000,p_reference:'TX-90031',p_note:null});
 await shot('04-shamcash-receipt');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 await review('NC-DEP-32');
 await sheet.getByRole('button',{name:'طلب توضيح',exact:true}).click();
 await form.locator('[name=note]').fill('أرسلي رقم العملية كاملاً');
 await form.getByRole('button',{name:'إرسال طلب التوضيح'}).click();
 await sheet.waitFor({state:'hidden'});
 assert.deepEqual({...(await decide()).at(-1),p_request:''},{p_id:'d-2',p_request:'',p_revision:2,p_action:'need_info',p_amount:null,p_reference:null,p_note:'أرسلي رقم العملية كاملاً'});
 await review('NC-DEP-33');
 await sheet.getByRole('button',{name:'رفض',exact:true}).click();
 assert.ok(await sheet.getByText('الرفض لا يردّ أي مبلغ خارج التطبيق').isVisible());
 await form.locator('[name=note]').fill('المرجع غير موجود في الحساب');
 await page.evaluate(()=>{window.invFail.invest_admin_shamcash_decide={message:'TypeError: Failed to fetch'};});
 await form.getByRole('button',{name:'رفض الطلب'}).click();
 assert.ok(await arrived(form.getByText('لم يصل جواب الخادم، فلا يُعرف إن نُفّذ الإجراء')),'a lost reply is stated in Arabic as an unknown outcome, inside the sheet');
 assert.equal(await form.getByText('Failed to fetch').count(),0,'the raw network error is never shown');
 // Choosing another decision does not redraw a form whose answer was lost: its text and its request stay.
 await sheet.getByRole('button',{name:'اعتماد',exact:true}).click();
 assert.equal(await form.locator('[name=note]').inputValue(),'المرجع غير موجود في الحساب','the form with a lost reply is not redrawn');
 await form.getByRole('button',{name:'رفض الطلب'}).click();
 await sheet.waitFor({state:'hidden'});
 const [lost,again]=(await decide()).slice(-2);
 assert.equal(again.p_action,'reject');
 assert.equal(again.p_request,lost.p_request,'the same UUID is repeated after a lost reply');
 assert.deepEqual(errors,[]);
});

test('cash deposits: assign a captain, cancel before handover, and reverse a confirmed deposit with a reason',async()=>{
 const act=async()=>({...(await calls('invest_admin_cash_deposit')).at(-1),p_request:''}),form=sheet.locator('#inv-cash-form');
 await body.getByRole('button',{name:'نقدي عبر الكابتن',exact:true}).click();
 await body.locator('select[data-inv-filter="deposits:status"]').selectOption('');
 assert.ok(await arrived(body.getByText('NC-DEP-35')),'cash requests of every status are listed');
 await body.locator('tr',{hasText:'NC-DEP-34'}).getByRole('button',{name:'التفاصيل'}).click();
 assert.ok(await arrived(sheet.getByText('الاستلام النقدي')),'the cash request opens');
 await sheet.getByRole('button',{name:'إسناد إلى كابتن آخر',exact:true}).click();
 await form.locator('[name=captain]').selectOption('cap-2');
 await form.getByRole('button',{name:'إسناد الطلب'}).click();
 assert.ok(await arrived(sheet.getByText('أُسند إلى الكابتن ماهر')),'the sheet shows the server state after assigning');
 assert.deepEqual(await act(),{p_id:'d-4',p_request:'',p_revision:1,p_action:'assign',p_payload:{captain_id:'cap-2'}});
 await sheet.getByRole('button',{name:'إلغاء الطلب',exact:true}).click();
 await form.locator('[name=reason]').fill('طلبت صاحبة الطلب الإلغاء');
 await form.getByRole('button',{name:'إلغاء طلب الإيداع'}).click();
 await sheet.waitFor({state:'hidden'});
 assert.deepEqual(await act(),{p_id:'d-4',p_request:'',p_revision:2,p_action:'cancel',p_payload:{reason:'طلبت صاحبة الطلب الإلغاء'}});
 await body.locator('tr',{hasText:'NC-DEP-35'}).getByRole('button',{name:'التفاصيل'}).click();
 assert.ok(await arrived(sheet.getByText('عهدة الكابتن',{exact:true})),'custody before and after are shown');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'عكس الإيداع',exact:true}).click();
 assert.ok(await sheet.getByText('يُرفض العكس إذا كان المتاح في المحفظة أقل من المبلغ').isVisible());
 await form.getByRole('button',{name:'عكس الإيداع',exact:true}).click();
 assert.match(await form.locator('[data-inv-error]').innerText(),/سبب/,'a reason is required');
 await form.locator('[name=reason]').fill('سُجّل المبلغ مرتين');
 await form.getByRole('button',{name:'عكس الإيداع',exact:true}).click();
 const step=form.locator('.inv-confirm');
 assert.ok(await arrived(step.getByText('150,000').first()),'the amount leaving the wallet is restated before the reversal');
 assert.equal((await calls('invest_admin_cash_deposit')).filter(a=>a.p_action==='reverse').length,0,'nothing is sent before the confirmation');
 await shot('05-cash-reverse');
 await step.getByRole('button',{name:'نعم، اعكس الإيداع'}).click();
 assert.ok(await arrived(sheet.locator('.inv-receipt')),'a receipt after the server reversed it');
 assert.deepEqual(await act(),{p_id:'d-5',p_request:'',p_revision:1,p_action:'reverse',p_payload:{reason:'سُجّل المبلغ مرتين'}});
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.deepEqual(errors,[]);
});

test('campaigns: a draft with a live share-price preview is created, then opened and cancelled with the consequences stated',async()=>{
 const form=sheet.locator('#inv-campaign-form'),action=sheet.locator('#inv-campaign-action-form'),close=()=>sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 const last=async()=>({...(await calls('invest_admin_campaign_action')).at(-1),p_request:''});
 await tab('الفرص الجماعية').click();
 assert.ok(await arrived(body.getByText('NC-CMP-4')),'campaigns are listed, drafts included');
 assert.equal(await body.locator('td b b').count(),0,'campaign titles are text, never markup');
 await shot('06-campaigns');
 await page.getByRole('button',{name:'فرصة جديدة'}).click();
 assert.ok(await arrived(form),'the draft editor opens');
 await form.locator('[name=title]').fill('دفعة الصيف');await form.locator('[name=product_id]').selectOption('p-1');
 for(const [name,value] of [['batch_qty','100'],['shares_total','30'],['unit_cost','100000'],['unit_profit','10000'],['min_shares','1'],['max_shares','5'],['closes_at','2026-12-25T10:00']])await form.locator(`[name=${name}]`).fill(value);
 assert.ok(await form.getByText('سعر الحصة لا يخرج بكسر من منزلتين').isVisible(),'an inexact share price is flagged while typing');
 await form.locator('[name=shares_total]').fill('40');
 assert.equal((await form.locator('[data-inv-share-price]').innerText()).trim(),'250,000','live share price');
 await shot('07-campaign-editor');
 await form.getByRole('button',{name:'حفظ المسودة'}).click();
 assert.ok(await arrived(sheet.getByRole('button',{name:'فتح الاكتتاب'})),'the saved draft opens with the actions the server allows');
 const saved=(await calls('invest_admin_campaign_save')).at(-1);
 assert.match(saved.p_id,/^[0-9a-f-]{36}$/);assert.equal(saved.p_revision,0,'revision 0 creates');
 assert.deepEqual(saved.p_data,{title:'دفعة الصيف',note:null,product_id:'p-1',batch_qty:100,shares_total:40,unit_cost:100000,unit_profit:10000,min_shares:1,max_shares:5,opens_at:null,closes_at:'2026-12-25T07:00:00.000Z',warehouse_ids:null});
 await sheet.getByRole('button',{name:'فتح الاكتتاب'}).click();
 assert.ok(await action.getByText('بعد الفتح لا تُعدَّل أرقام الفرصة').isVisible(),'the consequence of opening is stated');
 await action.getByRole('button',{name:'تأكيد فتح الاكتتاب'}).click();
 assert.ok(await arrived(sheet.locator('.inv-sheet-state .badge',{hasText:'الاكتتاب مفتوح'})),'the sheet shows the server state after opening');
 assert.deepEqual(await last(),{p_id:saved.p_id,p_request:'',p_revision:4,p_action:'open',p_payload:{}});
 await sheet.getByRole('button',{name:'إلغاء الفرصة'}).click();
 assert.ok(await action.getByText('يُردّ كل اكتتاب إلى محفظة صاحبته مرة واحدة').isVisible(),'the consequence of cancelling is stated');
 await action.locator('[name=reason]').fill('تأجّل توريد الدفعة');
 await action.getByRole('button',{name:'تأكيد إلغاء الفرصة'}).click();
 await action.getByRole('button',{name:'نعم، إلغاء الفرصة'}).click();
 assert.ok(await arrived(sheet.locator('.inv-sheet-state .badge',{hasText:'أُلغيت'})),'cancelled on the server');
 assert.deepEqual(await last(),{p_id:saved.p_id,p_request:'',p_revision:5,p_action:'cancel',p_payload:{reason:'تأجّل توريد الدفعة'}});
 await close();
 await body.locator('tr',{hasText:'NC-CMP-4'}).getByRole('button',{name:'فتح'}).click();
 assert.ok(await arrived(sheet.getByText('المكتتبات')),'subscribers of an open campaign');
 assert.ok(await sheet.getByRole('button',{name:'تفعيل الدفعة'}).isDisabled(),'activation waits for every share');
 await shot('08-campaign-detail');
 await close();
 assert.deepEqual(errors,[]);
});

test('settlements: the preview writes nothing, a run is locked while payouts are off, then confirmed once with its own UUID',async()=>{
 const runButton=body.getByRole('button',{name:'تشغيل التسوية الآن'}),confirm=sheet.locator('#inv-settle-form');
 await tab('التسويات').click();
 assert.ok(await arrived(body.locator('.inv-preview dl')),'the preview arrives');
 assert.deepEqual((await calls('invest_admin_settlement_preview')).at(-1),{p_mode:'closed_days'});
 assert.ok(await body.getByText('صرف التسويات موقوف من الإعدادات').isVisible(),'the switched-off state is stated');
 assert.ok(await runButton.isDisabled(),'no run while payouts are off');
 assert.ok(await arrived(body.getByText('NC-SET-3')),'earlier runs are listed');
 await body.getByRole('button',{name:'حتى هذه اللحظة',exact:true}).click();
 assert.ok(await arrived(body.locator('.inv-preview dd',{hasText:'700,000'})),'the preview follows the chosen range');
 await shot('09-settlements');
 await tab('الإعدادات').click();
 await page.locator('#inv-settings-form [name=settlement_enabled]').check();
 await page.locator('#inv-settings-form').getByRole('button',{name:'حفظ الإعدادات'}).click();
 await page.locator('#toast.visible').waitFor();
 await tab('التسويات').click();
 await runButton.click();
 assert.ok(await arrived(confirm),'running asks for a confirmation first');
 assert.equal((await calls('invest_admin_run_settlement')).length,0,'nothing was run before the confirmation');
 assert.ok(await confirm.locator('dd',{hasText:'700,000'}).isVisible()&&await confirm.locator('dd',{hasText:'70,000'}).first().isVisible(),'principal and profit are shown separately');
 await confirm.getByRole('button',{name:'تأكيد التشغيل'}).click();
 assert.ok(await arrived(sheet.locator('.inv-receipt')),'a receipt with the run the server wrote');
 const sent=(await calls('invest_admin_run_settlement')).at(-1);
 assert.equal(sent.p_mode,'now');assert.match(sent.p_request,/^[0-9a-f-]{36}$/);
 assert.ok(await sheet.getByText('NC-SET-4').isVisible());
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.ok(await arrived(body.getByText('NC-SET-4')),'the run appears in the runs list');
 assert.deepEqual(errors,[]);
});

test('wallet statement: a correction entry is signed, needs a reason, and the statement is read again from the server',async()=>{
 const adjust=sheet.locator('#inv-adjust-form');
 await tab('المحافظ والكشوف').click();
 assert.ok(await arrived(body.getByText('0933000031')),'wallets are listed');
 assert.deepEqual((await body.locator('thead th').allInnerTexts()).slice(1,6),['متاح','محجوز','أصل نشط','أصل مسترد','ربح محقق'],'five separate figures');
 await shot('11-wallets');
 await body.locator('tr',{hasText:'0933000031'}).getByRole('button',{name:'الكشف'}).click();
 assert.ok(await arrived(sheet.getByText('تحويل من الرصيد المالي')),'the statement opens');
 assert.equal(await sheet.getByRole('link',{name:'اتصال بـ <b>ريم</b>',exact:true}).getAttribute('href'),'tel:+963933000031','her number is one press away');
 const reads=(await calls('invest_admin_statement')).length;
 await sheet.getByRole('button',{name:'قيد تصحيح'}).click();
 await adjust.locator('[name=direction][value=debit]').check();
 await adjust.locator('[name=amount]').fill('25000');
 await adjust.getByRole('button',{name:'تسجيل القيد'}).click();
 assert.match(await adjust.locator('[data-inv-error]').innerText(),/سبب/,'a correction needs a reason');
 await adjust.locator('[name=reason]').fill('تصحيح إدخال مكرر');
 await shot('12-statement-adjust');
 await adjust.getByRole('button',{name:'تسجيل القيد'}).click();
 await adjust.getByRole('button',{name:'نعم، اخصم المبلغ'}).click();
 assert.ok(await arrived(sheet.getByText('سُجّل قيد التصحيح')),'the server wrote the entry');
 const sent=(await calls('invest_admin_adjust')).at(-1);
 assert.match(sent.p_id,/^[0-9a-f-]{36}$/);
 assert.deepEqual({...sent,p_id:''},{p_id:'',p_user:'u-31',p_amount:-25000,p_reason:'تصحيح إدخال مكرر'});
 assert.equal((await calls('invest_admin_statement')).length,reads+1,'the statement is read again');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.deepEqual(errors,[]);
});

test('participation: links and settlements are shown, and early close stays locked until the owner decides',async()=>{
 await tab('المشاركات').click();
 await body.locator('tr',{hasText:'NC-INV-45'}).getByRole('button',{name:'التفاصيل'}).click();
 assert.ok(await arrived(sheet.getByText('الروابط بالمبيعات')),'a participation opens with its links');
 assert.deepEqual((await calls('invest_admin_position')).at(-1),{p_id:'pos-1'});
 assert.ok(await sheet.getByText('NC-SET-3').isVisible(),'its settlements are listed');
 assert.ok(await sheet.getByText('الإقفال المبكر ينتظر قرار المالك').isVisible());
 assert.equal(await sheet.locator('#inv-close-form').count(),0,'no early-close form while the setting is off');
 assert.equal(await sheet.locator('u').count(),0,'product names are text, never markup');
 await shot('13-position');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.deepEqual(errors,[]);
});

test('sales: exclusion reasons are written in plain Arabic, and an item under review gets a new attribution version',async()=>{
 const fix=sheet.locator('#inv-attribution-form');
 await tab('المبيعات والاستبعاد').click();
 await body.locator('tr',{hasText:'#120'}).getByRole('button',{name:'التفاصيل'}).click();
 assert.ok(await arrived(sheet.getByText('البيع من المستثمِرة نفسها، ومبيعاتها مستبعدة دائمًا.')),'self-exclusion is explained');
 assert.ok(await sheet.getByText('البيع من فريقها، وسياسة مشاركتها تستبعد مبيعات الفريق.').isVisible(),'team exclusion is explained');
 assert.equal(await sheet.locator('b b').count(),0,'names are text, never markup');
 assert.equal(await fix.count(),0,'no correction on an item that is not under review');
 await shot('14-sale');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 await body.locator('tr',{hasText:'#121'}).getByRole('button',{name:'مراجعة النسبة'}).click();
 assert.ok(await arrived(fix),'an item under review offers the correction');
 await fix.locator('[name=attribution]').selectOption('seller');
 await fix.locator('[name=seller]').selectOption('u-31');
 await fix.locator('[name=note]').fill('أكدت المشرفة صاحبة البيع');
 await fix.getByRole('button',{name:'حفظ النسبة'}).click();
 await sheet.waitFor({state:'hidden'});
 const sent=(await calls('invest_admin_sale_attribution')).at(-1);
 assert.match(sent.p_request,/^[0-9a-f-]{36}$/);
 assert.deepEqual({...sent,p_request:''},{p_item:'oi-2',p_request:'',p_attribution:'seller',p_seller:'u-31',p_note:'أكدت المشرفة صاحبة البيع'});
 assert.deepEqual(errors,[]);
});

test('baskets: marked as an optional extension that is off, and a basket takes two or three different products in whole pieces',async()=>{
 const form=sheet.locator('#inv-basket-form'),save=form.getByRole('button',{name:'حفظ السلة'});
 await tab('السلال').click();
 assert.ok(await arrived(body.getByText('سلة العناية')),'baskets are listed');
 assert.ok(await body.getByText('ميزة السلال مغلقة الآن').isVisible(),'the extension is stated as off');
 await shot('15-baskets');
 await page.getByRole('button',{name:'سلة جديدة'}).click();
 assert.ok(await arrived(form),'the basket editor opens');
 await form.locator('[name=title]').fill('سلة الشتاء');
 await form.locator('[name=product_1]').selectOption('p-1');await form.locator('[name=pieces_1]').fill('2');
 await save.click();
 assert.match(await form.locator('[data-inv-error]').innerText(),/منتجين/,'one product is not a basket');
 await form.locator('[name=product_2]').selectOption('p-1');await form.locator('[name=pieces_2]').fill('3');
 await save.click();
 assert.match(await form.locator('[data-inv-error]').innerText(),/مختلف/,'the same product twice is refused');
 await form.locator('[name=product_2]').selectOption('p-2');
 await save.click();
 await sheet.waitFor({state:'hidden'});
 const sent=(await calls('invest_admin_basket_save')).at(-1);
 assert.match(sent.p_id,/^[0-9a-f-]{36}$/);assert.equal(sent.p_revision,0);
 assert.deepEqual(sent.p_data,{title:'سلة الشتاء',note:null,status:'preview',items:[{product_id:'p-1',pieces:2},{product_id:'p-2',pieces:3}]});
 assert.ok(await arrived(body.getByText('سلة الشتاء')),'the saved basket appears from the server');
 assert.deepEqual(errors,[]);
});

// Red step (one new test, added before its production code): the studio has no investment tab yet, so this fails.
test('product studio: the investment tab saves a new terms version on its own call, never through the product form',async()=>{
 const panel=page.locator('form.product-studio [data-panel=invest]'),field=k=>panel.locator(`[data-inv-terms="${k}"]`),save=panel.getByRole('button',{name:'حفظ شروط الاستثمار'});
 await tab('التغطية').click();
 await body.locator('tr',{hasText:'كريم'}).getByRole('button',{name:'شروط المنتج'}).click();
 assert.ok(await arrived(panel.getByText('الإصدار الحالي')),'the studio opens on the investment tab with the server terms');
 assert.deepEqual((await calls('invest_admin_product')).at(-1),{p_product:'p-1'});
 assert.equal(await panel.locator('[name]').count(),0,'investment fields never travel with the product form');
 await field('min_pieces').fill('12');
 await save.click();
 assert.match(await panel.locator('[data-inv-error]').innerText(),/الحد الأعلى/,'limits out of order are refused before any call');
 await field('min_pieces').fill('5');await field('unit_profit').fill('12000');await field('team_policy').selectOption('count');
 await shot('17-product-terms');
 await save.click();
 assert.ok(await arrived(panel.getByText('حُفظ الإصدار 4')),'the new version comes back from the server');
 const saves=await calls('invest_admin_save_product_terms');
 assert.equal(saves.length,1);assert.match(saves[0].p_request,/^[0-9a-f-]{36}$/);assert.equal(saves[0].p_product,'p-1');
 assert.deepEqual(saves[0].p_data,{enabled:true,paused:false,unit_cost:100000,unit_profit:12000,min_pieces:5,max_pieces:10,eligible_qty:100,reserve_qty:0,warehouse_ids:null,team_policy:'count',effective_at:null,note:null});
 assert.equal((await calls('commerce_save_product')).length,0,'the product form was not submitted');
 await page.locator('#sheet .sheet-head').getByRole('button',{name:'إغلاق'}).click();
 await sheet.waitFor({state:'hidden'});
 assert.deepEqual(errors,[]);
});
// Red step (one new test, added before its production code): the Sham Cash card has no QR upload yet, so this fails.
test('settings: the Sham Cash QR image goes to the private bucket under a new channel/ name, and its path is saved with the settings',async()=>{
 await tab('الإعدادات').click();
 const form=page.locator('#inv-settings-form'),qr=form.locator('[data-inv-qr]'),file=qr.locator('input[type=file]');
 assert.ok(await arrived(qr),'the QR block is part of the Sham Cash card');
 await file.setInputFiles({name:'note.gif',mimeType:'image/gif',buffer:Buffer.from('GIF89a')});
 assert.match(await form.locator('[data-inv-error]').innerText(),/JPEG أو PNG أو WebP/,'another file type is refused before any upload');
 assert.equal(await page.evaluate(()=>window.invUploads.length),0);
 await file.setInputFiles({name:'qr code.png',mimeType:'image/png',buffer:Buffer.from('89504e470d0a1a0a','hex')});
 assert.ok(await arrived(qr.getByText('تُعتمد عند حفظ الإعدادات')),'the upload is stated as not saved yet');
 const up=await page.evaluate(()=>window.invUploads);
 assert.equal(up.length,1);assert.equal(up[0].bucket,'invest-deposit-proofs');assert.match(up[0].path,/^channel\/shamcash-qr-\d+\.png$/);assert.equal(up[0].upsert,false);
 await form.getByRole('button',{name:'حفظ الإعدادات'}).click();
 await page.waitForFunction(()=>window.invCalls.some(c=>c.name==='invest_admin_settings'&&c.args.p_settings&&'shamcash_qr_path' in c.args.p_settings));
 const sent=(await calls('invest_admin_settings')).at(-1).p_settings;
 assert.equal(sent.shamcash_qr_path,up[0].path,'the saved path is the uploaded object');
 assert.deepEqual(Object.keys(sent).sort(),['revision','shamcash_qr_path']);
 assert.deepEqual(errors,[]);
});
// Red step (one new test, added before its production code): no reference check and no Sham Cash correction yet.
test('Sham Cash: the verified reference is checked before sending, and a confirmed deposit can be corrected with a reason',async()=>{
 const form=sheet.locator('#inv-decide-form'),fix=sheet.locator('#inv-cash-form');
 await tab('الإيداعات').click();
 // Test fix (the run failed here on a locator timeout, not on the behaviour): an earlier scenario left the channel filter on cash, so the Sham Cash row was not listed.
 await body.getByRole('button',{name:'كل القنوات',exact:true}).click();
 await page.locator('[data-inv-filter="deposits:status"]').selectOption('');
 await body.locator('tr',{hasText:'NC-DEP-32'}).locator('.inv-act').getByRole('button').click();
 await sheet.getByRole('button',{name:'اعتماد',exact:true}).click();
 await form.locator('[name=amount]').fill('200000');await form.locator('[name=reference]').fill('TX 90032!');
 await form.getByRole('button',{name:'اعتماد الإيداع',exact:true}).click();
 assert.match(await form.locator('[data-inv-error]').innerText(),/أحرف لاتينية وأرقام/,'other characters are refused before any call');
 const before=(await calls('invest_admin_shamcash_decide')).length;
 await form.locator('[name=reference]').fill('tx-٩٠٠٣٢');
 await form.getByRole('button',{name:'اعتماد الإيداع',exact:true}).click();
 const go=form.locator('.inv-confirm').getByRole('button',{name:'نعم، اعتماد الإيداع'});
 assert.ok(await arrived(go)&&await go.isEnabled(),'with no duplicated reference the confirmation needs no acknowledgement');
 await go.click();
 assert.ok(await arrived(sheet.locator('.inv-receipt')));
 const sent=await calls('invest_admin_shamcash_decide');
 assert.equal(sent.length,before+1);assert.equal(sent.at(-1).p_reference,'tx-90032','Arabic digits are sent as Latin digits');
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 await body.locator('tr',{hasText:'NC-DEP-32'}).locator('.inv-act').getByRole('button').click();
 await sheet.locator('.sheet-footer').getByRole('button',{name:'تصحيح الإيداع',exact:true}).click();
 assert.ok(await fix.getByText('قيد تصحيح واحدًا في المحفظة').isVisible()&&!await fix.getByText('عهدة الكابتن').count(),'a Sham Cash correction touches the wallet only');
 await fix.locator('[name=reason]').fill('اعتُمد على الطلب الخطأ');
 await fix.getByRole('button',{name:'تصحيح الإيداع',exact:true}).click();
 await fix.getByRole('button',{name:'نعم، تصحيح الإيداع'}).click();
 assert.ok(await arrived(sheet.locator('.inv-receipt')));
 assert.deepEqual({...(await calls('invest_admin_cash_deposit')).at(-1),p_request:''},{p_id:'d-2',p_request:'',p_revision:4,p_action:'reverse',p_payload:{reason:'اعتُمد على الطلب الخطأ'}});
 assert.deepEqual(errors,[]);
});
test('phone width (390 px): every destination and the review sheet fit without sideways scroll',async()=>{
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 await page.setViewportSize({width:390,height:844});
 // Anything wider than the screen that is not inside its own scrolling strip counts as sideways scroll.
 const spill=()=>page.evaluate(()=>{const w=document.documentElement.clientWidth,bad=[];
  for(const el of document.querySelectorAll('#main *,#sheet[open] *')){const r=el.getBoundingClientRect();if(!r.width||!r.height||(r.right<=w+1&&r.left>=-1))continue;
   let p=el.parentElement,inside=false;for(;p&&p!==document.body;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)){inside=true;break;}
   if(!inside)bad.push(el.tagName+'.'+el.className);}
  return {wide:document.documentElement.scrollWidth>w,bad:bad.slice(0,5)};});
 for(const [name,file] of [['نظرة عامة','overview'],['الإيداعات','deposits'],['المحافظ والكشوف','wallets'],['المشاركات','positions'],['الفرص الجماعية','campaigns'],['السلال','baskets'],['المبيعات والاستبعاد','sales'],['التغطية','coverage'],['التسويات','settlements'],['الإعدادات','settings'],['السجل','log']]){
  await tab(name).click();
  assert.equal(await tab(name).getAttribute('aria-selected'),'true');
  await page.locator('.inv-body .inv-skeleton').waitFor({state:'detached'});
  assert.deepEqual(await spill(),{wide:false,bad:[]},name+' fits the phone');
  await shot('phone-'+file);
 }
 await tab('الإيداعات').click();
 await body.locator('[data-inv-row]',{hasText:'NC-DEP-31'}).click();
 assert.ok(await arrived(sheet.getByText('وجهة التحويل وقت بدء الطلب')));
 assert.deepEqual(await spill(),{wide:false,bad:[]},'the review sheet fits the phone');
 await shot('phone-deposit-sheet');
 await page.locator('#sheet .sheet-head').getByRole('button',{name:'إغلاق'}).click();
 await sheet.waitFor({state:'hidden'});
 await page.setViewportSize({width:1280,height:900});
 assert.deepEqual(errors,[]);
});
// Characterization test (one test, no production change with it): it pins behaviour the centre already has.
test('log and older server: notes stay text, the entity filter reaches the server, and a missing function shows the not-installed state',async()=>{
 await tab('السجل').click();
 assert.ok(await arrived(body.getByText('<b>ملاحظة</b>')),'a note from the server is shown as text');
 assert.equal(await body.locator('td b b,td span b').count(),0);
 await page.locator('[data-inv-filter="log:entity"]').selectOption('settlement');
 assert.ok(await arrived(body.getByText('NC-SET-3')));
 assert.deepEqual((await calls('invest_admin_log')).at(-1),{p_filters:{entity:'settlement',q:''},p_offset:0});
 assert.equal(await body.locator('tbody tr').count(),1);
 await page.evaluate(()=>{window.invMissing=true;});
 await page.getByRole('button',{name:'تحديث بيانات الاستثمار'}).click();
 assert.ok(await arrived(page.getByText('قسم الاستثمار غير مثبّت على هذا الخادم بعد')),'an older server is stated, with no figures');
 assert.equal(await page.locator('.inv-kpi,.inv-table').count(),0);
 await shot('20-not-installed');
 await page.evaluate(()=>{window.invMissing=false;});
 await page.getByRole('button',{name:'إعادة الفحص'}).click();
 assert.ok(await arrived(page.locator('.inv-nav')),'the centre returns once the server has the section');
 assert.deepEqual(errors,[]);
});

test('sales: why a sale was voided, a team taken as of today, and why a link was released are all shown',async()=>{
 await tab('المبيعات والاستبعاد').click();
 const row=body.locator('tr',{hasText:'#122'});
 assert.ok(await arrived(row.getByText('شُطب تحصيل شركة الشحن')),'the list states why the sale is void');
 assert.ok(await row.getByText('بفريق اليوم لا وقت الطلب').isVisible(),'the list marks a team taken as of today');
 await row.getByRole('button',{name:'التفاصيل'}).click();
 assert.ok(await arrived(sheet.getByText('سبب الإلغاء')),'the sheet names the void reason');
 assert.ok(await sheet.getByText('النسبة المصحّحة اعتمدت الفريق كما هو الآن لا وقت الطلب.').isVisible());
 assert.deepEqual(await sheet.locator('[data-inv-link-reason]').allInnerTexts(),['شُطب تحصيل شركة الشحن قبل التسوية.','<i>سبب جديد</i>'],'a known reason is mapped, an unknown one stays text');
 assert.equal(await sheet.locator('[data-inv-link-reason] i').count(),0);
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.deepEqual(errors,[]);
});

test('money safety: a failed access check is stated, a double press sends once, and a lost reply on a correction entry resends the same UUID',async()=>{
 const adjust=sheet.locator('#inv-adjust-form'),sentAll=()=>calls('invest_admin_adjust');
 await tab('المحافظ والكشوف').click();
 await body.locator('tr',{hasText:'0933000031'}).getByRole('button',{name:'الكشف'}).click();
 await sheet.getByRole('button',{name:'قيد تصحيح'}).click();
 await adjust.locator('[name=amount]').fill('10000');
 await adjust.locator('[name=reason]').fill('فرق تسوية يدوية');
 await adjust.getByRole('button',{name:'تسجيل القيد'}).click();
 const go=adjust.getByRole('button',{name:'نعم، إضافة المبلغ'});
 assert.ok(await arrived(go),'the entry is restated before it is sent');
 const before=(await sentAll()).length;
 // The access check fails: the administrator is told why, nothing is sent and the form can be used again.
 await page.evaluate(()=>{window.invAccess={role:'none'};});
 await go.click();
 assert.ok(await arrived(adjust.locator('[data-inv-error]').getByText('غير مخوّل')),'a failed access check is stated in the form');
 assert.equal((await sentAll()).length,before,'nothing was sent');
 assert.equal(await go.isEnabled(),true,'the form is released');
 await page.evaluate(()=>{window.invAccess=null;});
 // The reply is lost, and the button is pressed twice in the same tick: one request, and the outcome is stated as unknown.
 await page.evaluate(()=>{window.invFail.invest_admin_adjust={message:'TypeError: Failed to fetch'};});
 await go.evaluate(b=>{b.click();b.click();});
 assert.ok(await arrived(adjust.locator('[data-inv-error]').getByText('القيد لا يظهر في الكشف حتى الآن')),'the statement is read to say whether the entry exists');
 assert.equal((await sentAll()).length,before+1,'a double press sends one request');
 assert.equal(await adjust.locator('[name=amount]').inputValue(),'10000','the form is not redrawn');
 await go.click();
 assert.ok(await arrived(sheet.getByText('سُجّل قيد التصحيح')),'the retry is answered');
 const sent=await sentAll();
 assert.equal(sent.length,before+2);
 assert.equal(sent.at(-1).p_id,sent.at(-2).p_id,'the retry carries the same request UUID');
 assert.deepEqual({...sent.at(-1),p_id:''},{p_id:'',p_user:'u-31',p_amount:10000,p_reason:'فرق تسوية يدوية'});
 await sheet.locator('.sheet-footer').getByRole('button',{name:'إغلاق'}).click();
 assert.deepEqual(errors,[]);
});
