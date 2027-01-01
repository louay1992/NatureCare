import {createAppTiming} from './packages/naturecare-ui/src/app-timing.js';
import {KeptLists} from './console-kept.js';
import {blankData} from './console-model.js';
import {forScreens} from './console-webp.js';
import {arabicError,arabicFailure,serviceError,writes} from './console-errors.js';
// The server keeps one invitation for an e-mail, so sending the same one again is safe whatever became of the first.
const UNSURE_INVITE='تعذّر تأكيد إرسال الدعوة، وقد تكون وصلت. إعادة المحاولة لا تنشئ حسابًا ثانيًا.';
// Keep the initial dashboard burst inside one budget, including the independent badges.
// Only known reads are scheduled. Auth, writes, search and interactive decisions never queue behind them.
const DASHBOARD_READS=new Set([
  'commerce_admin_data','commerce_admin_data_sync','commerce_operations_summary','admin_products','admin_products_sync','working_orders',
  'commerce_sales_results','earnings_admin_overview','admin_leadership_summary',
  'admin_attention','admin_waiting_work','admin_notifications','admin_stock_attention','admin_wait_supply_drafts','admin_open_inquiry_count',
  'admin_profitability_report','admin_home_trends','admin_pending_inventory_invoices','admin_decisions','admin_rounds',
  'admin_followups','peer_transfer_attention','admin_captain_payment_requests'
]);
const FIELDS={
  app_brand_logos:'id,app,name,image_url,starts_at,ends_at,published,created_at,launcher_icon',
  marketer_home_cards:'id,name,description,image_url,target_type,target_value,position,published,starts_at,ends_at,team_id,province_id',
  marketer_programme_settings:'id,validity_days,level_days',
  marketer_rewards:'id,name,description,kind,points,cash,product_id,quantity,starts_at,ends_at,active,image_url,category,terms,delivery_method,company_cost,sort_order,badge,archived_at,voucher_kind,voucher_value,voucher_terms',
  marketer_sales_goals:'id,title,reward,team_id,product_id,target,starts_at,ends_at,active,reward_id,metric,collection_id,minimum_contribution,voucher_kind,voucher_value,voucher_cap,voucher_days,max_winners',
  captains:'id,name,phone,delivery_fee,active,warehouse_id',
  warehouses:'id,name,captain_id,is_main,province_id,governorate,governorates',
  captain_balances:'captain_id,name,delivered_total,fees_total,paid_total,balance,peer_net,wallet_fees_total,invest_deposits_total,shipping_balance',
  captain_payments:'captain_id,amount,note,created_at,kind,scope',
  notifications:'title,body,created_at,kind,peer_transfer_id',
  price_requests:'id,order_id,status,reason,old_total,new_total,created_at'
};
// The console's large lists: the read that brings only what changed (20261224002000), and the whole one.
const LISTS={
  products:['admin_products_sync','admin_products'],
  commerce:['commerce_admin_data_sync','commerce_admin_data'],
  catalogue:['admin_catalogue_sync','admin_catalogue']
};
const isWrite=(name,args)=>writes('/rpc/'+name,{method:'POST',body:JSON.stringify(args??{})});
class ReadPool {
  active=0;
  closed=false;
  waiting=[];
  run(start){
    return new Promise((resolve,reject)=>{
      this.waiting.push({start,resolve,reject});
      this.pump();
    });
  }
  pump(){
    while(this.active<6&&this.waiting.length){
      const {start,resolve,reject}=this.waiting.shift();
      ++this.active;
      Promise.resolve().then(()=>{
        if(this.closed)throw Error('تغيّرت جلسة الإدارة.');
        return start();
      }).then(resolve,reject).finally(()=>{--this.active;this.pump();});
    }
  }
  clear(){
    this.closed=true;
    for(const job of this.waiting.splice(0))job.reject(new Error('تغيّرت جلسة الإدارة.'));
  }
}
// Only display fields survive the request. The fresh response supplies every
// other field, even when the server omits names or versioned design specs.
const DIRECTORIES={warehouses:'admin_inventory_warehouses',coverage:'admin_area_coverage_options',shipping:'admin_shipping_overview',design:'admin_design_studio',plans:'seller_pricing_plans'};
function unpackDirectory(key,doc,prior){
  const invalid=()=>{throw Error('تعذّر تحديث الدليل. يلزم فتح القسم من جديد.');};
  if(key==='plans'){
    if(doc?.unchanged){
      if(!prior||prior.known!==doc.revision)invalid();
      return {data:structuredClone(prior.values),next:prior};
    }
    if(!Number.isSafeInteger(doc?.revision)||doc.percent?.length!==3||doc.amount?.length!==3)invalid();
    return {data:doc,next:{known:doc.revision,values:structuredClone(doc)}};
  }
  if(key==='design'){
    if(!Array.isArray(doc?.campaigns))invalid();
    const known={},values={};
    for(const campaign of doc.campaigns){
      if(!campaign?.id||!Number.isSafeInteger(campaign.serial)||!Array.isArray(campaign.versions))invalid();
      known[campaign.id]=campaign.serial;
      for(const version of campaign.versions){
        const id=campaign.id+'/'+version.revision;
        if(!version.spec&&prior?.known[campaign.id]===campaign.serial)version.spec=structuredClone(prior.values[id]);
        if(!version.spec||typeof version.spec!=='object')invalid();
        values[id]=structuredClone(version.spec);
      }
    }
    return {data:doc,next:{known,values}};
  }
  if(key==='warehouses'&&Array.isArray(doc))return {data:doc};
  const fields=key==='warehouses'?['warehouses']:key==='shipping'?['companies']:['areas','companies'];
  if(!fields.every(field=>Array.isArray(doc?.[field])))invalid();
  if(!doc.names_revision)return {data:doc}; // Older server.
  const values={};
  for(const field of fields){
    for(const row of doc[field]){
      const id=field+'/'+row.id;
      if(prior?.known===doc.names_revision&&!Object.hasOwn(row,'name'))Object.assign(row,prior.values[id]);
      if(!row.id||typeof row.name!=='string')invalid();
      values[id]=key==='warehouses'?{name:row.name,province:row.province,captains:row.captains}
        :key==='shipping'?{name:row.name,tracking_url:row.tracking_url}:{name:row.name};
    }
  }
  return {data:key==='warehouses'?doc.warehouses:doc,next:{known:doc.names_revision,values}};
}
export class ConsoleBackend {
  constructor(client,kept=new KeptLists()){
    this.client=client;this.pool=new ReadPool();this.kept=kept;this.wholeLists=new Set();
    this.timing=createAppTiming('console','web');
    this.timing.bind(client);
  }
  // One backend per console. A new login or a change of grants calls cancelReads before
  // any new reads. No reference or in-flight promise crosses that boundary or reaches disk.
  references=new Map();
  directories=new Map();
  directoryRead(key){
    const read=async()=>{
      const rpc=DIRECTORIES[key],slot=this.directories.get(key)??{};
      this.directories.set(key,slot);
      const turn=slot.turn={},held=slot.value,age=Date.now()-held?.at;
      const prior=age>=0&&age<300000?held:null;
      const current=()=>{
        if(this.directories.get(key)!==slot)throw Object.assign(Error('تغيّرت البيانات. يلزم تحديث القسم.'),{obsolete:true});
      };
      let doc;
      try{doc=await this.rpc(rpc,slot.legacy?{}:{p_known:prior?.known??null});}
      catch(error){
        current();
        if(error?.code!=='PGRST202'||slot.legacy)throw error;
        slot.legacy=true;
        doc=await this.rpc(rpc,{});
      }
      current();
      if(slot.legacy)return doc;
      if(slot.turn===turn)delete slot.value;
      const {data,next}=unpackDirectory(key,doc,prior);
      if(slot.turn===turn&&next&&JSON.stringify(next).length<=500000)slot.value={...next,at:Date.now()};
      return data;
    };
    // Two money or stock views can straddle a settlement or a movement. Each
    // must read its own figures even if the earlier response is still on the way.
    return key==='shipping'||key==='warehouses'?read():this.reference(key,read);
  }
  hasReference(key){
    const held=this.references.get(key),now=Date.now();
    return !!held&&(held.pending||held.until>now&&held.since<=now);
  }
  cancelReads(){this.clearReferences();this.pool.clear();this.pool=new ReadPool();}
  clearReferences(...keys){
    if(!keys.length){this.references.clear();this.directories.clear();}
    else for(const key of keys){this.references.delete(key);this.directories.delete(key);}
  }
  // Only for the explicit, parameter-free reads below. ttl=0 shares work in flight only.
  reference(key,load,ttl=0){
    if(this.hasReference(key))return this.references.get(key).answer;
    const entry={pending:true};
    this.references.set(key,entry);
    const current=()=>{
      if(this.references.get(key)!==entry)throw Object.assign(Error('تغيّرت البيانات. يلزم تحديث القسم.'),{obsolete:true});
    };
    entry.answer=(async()=>{
      try{
        const result=await load();
        current();
        entry.pending=false;
        if(ttl&&JSON.stringify(result).length<=1000000){entry.since=Date.now();entry.until=entry.since+ttl;}
        else this.references.delete(key);
        return result;
      }catch(error){current();this.references.delete(key);throw error;}
    })();
    return entry.answer;
  }
  referenceWrite(name){
    const keys=[];
    if(name==='commerce_save')keys.push('profitability','design','shipping','coverage','warehouses','leaders','live');
    if(/(^|_)(team|leader|supervisor|user|membership|staff|marketer|permissions|referral)(_|$)/.test(name)){
      keys.push('leaders','live','titles','profitability','warehouses');
    }
    if(name==='practice'||name==='owner_save_console_permissions')keys.push('practice');
    if(/(coverage|shipping|captain|warehouse|areas?|province|payment_settings)/.test(name))keys.push('coverage','shipping','warehouses','profitability');
    if(/(product|categor|catalogue|collection|offer|design)/.test(name))keys.push('profitability','design');
    if(/(programme|plus|club|reward|permissions)/.test(name))keys.push('programme');
    if(name==='admin_save_pricing_plan')keys.push('plans');
    if(keys.length){this.clearReferences(...keys);this.invalidated?.(keys);}
  }
  request(name,args){
    const send=()=>this.client.rpc(name,args);
    if(DASHBOARD_READS.has(name))return this.pool.run(send);
    return isWrite(name,args)?this.write(name,send):send();
  }
  // `wrote(name)` hears of every change the server took: the bell and the work that waits are read again after one.
  wrote(){}
  // `refreshed()`: the page is read whole; what is read beside it is read too.
  refreshed(){}
  async write(name,send){
    const pool=this.pool,r=await send();
    if(!r.error&&pool===this.pool){this.referenceWrite(name);this.wrote(name);}
    return r;
  }
  async rpc(name,args){
    const r=await this.request(name,args);if(!r.error)return r.data;
    const write=isWrite(name,args);
    throw arabicFailure(r.error,(write?'تعذّر تنفيذ العملية.':'تعذّرت قراءة البيانات.')+' يمكن إعادة المحاولة.',{write});
  }
  // One of the large lists as the server has it now. While the console keeps lists (a full administrator, console-kept.js)
  // only what changed is downloaded; otherwise, and on a server without the companion, the whole list, as before.
  async list(name){
    const [sync,whole]=LISTS[name],bare=name==='products';
    const answer=await this.kept.read(name,async known=>{
      if(this.wholeLists.has(name))return null;
      const r=await this.request(sync,{p_known:known});
      // A server without the companions, for every list; or 57014: it ran out of time on this one, and the whole read does
      // less work. Until the page is opened again, so the limit is not waited out before each later read.
      if(r.error?.code==='PGRST202'){for(const list of Object.keys(LISTS))this.wholeLists.add(list);return null;}
      if(r.error?.code==='57014'){this.wholeLists.add(name);return null;}
      if(r.error)throw arabicFailure(r.error,'تعذّرت قراءة البيانات. يمكن إعادة المحاولة.');
      return r.data??{};
    },async()=>{const rows=await this.rpc(whole);return bare?{products:rows}:rows;});
    return bare?answer.products:answer;
  }
  commerce(){return this.list('commerce');}
  async read(table,columns=FIELDS[table],key='id'){
    if(!columns)throw Error('لم تُحدّد حقول القراءة.');
    const pool=this.pool,all=[];
    for(let start=0;;start+=1000){
      const r=await pool.run(()=>{
        let q=this.client.from(table).select(columns);
        for(const k of key.split(','))q=q.order(k);
        return q.range(start,start+999);
      });
      if(pool!==this.pool)throw Error('تغيّرت جلسة الإدارة.');
      if(r.error)throw arabicFailure(r.error,'تعذّرت قراءة البيانات. يمكن إعادة المحاولة.');
      all.push(...r.data);
      if(r.data.length<1000)return all;
    }
  }
  recentPayments(){
    return this.pool.run(()=>this.client.from('captain_payments').select(FIELDS.captain_payments).order('created_at',{ascending:false}).limit(100));
  }
  load(){return this.timing.measure('open',()=>this.loadDashboard());}
  async loadDashboard(){
    // Each promise must succeed: partial loads must never appear as zero balances.
    const results=await Promise.all([
      this.commerce(),this.rpc('commerce_operations_summary'),this.list('products'),
      this.rpc('working_orders',{p_history_limit:300}),this.read('captains'),this.read('warehouses'),
      this.read('captain_balances',FIELDS.captain_balances,'captain_id'),
      this.recentPayments(),
      this.pool.run(()=>this.client.from('notifications').select(FIELDS.notifications).eq('audience','admin').order('created_at',{ascending:false}).limit(100)),
      this.rpc('commerce_sales_results'),
      this.pool.run(()=>this.client.from('price_requests').select(FIELDS.price_requests).eq('status','pending').order('created_at')),
      this.rpc('earnings_admin_overview'),
      // The supervisor app's rows on the home page (20261214022000). Counts only, never money: a summary the server cannot
      // give (a database before that migration) hides those rows and nothing else.
      this.rpc('admin_leadership_summary').catch(()=>null)
    ]);
    for(const r of [...results.slice(7,9),results[10]])if(r.error)throw arabicFailure(r.error,'تعذّر تحميل السجلات. يمكن إعادة المحاولة.');
    const [commerce,operations,products,orders,captains,warehouses,balances,payments,notifications,salesResults,priceRequests,earnings,leadership]=results;
    return {...blankData(),...commerce,operations,products,orders,priceRequests:priceRequests.data||[],captains,warehouses,balances,salesResults,payments:payments.data||[],notifications:notifications.data||[],earnings:earnings||blankData().earnings,leadership};
  }
  // The captains' balances and the last 100 payments alone, as load() reads them: a captain's sheet rereads them when it
  // opens, because sections such as «الشحن» refresh only their own data.
  captainBalances(){return this.read('captain_balances',FIELDS.captain_balances,'captain_id');}
  async captainAccounts(){
    const [balances,payments]=await Promise.all([
      this.captainBalances(),
      this.recentPayments()
    ]);
    if(payments.error)throw arabicFailure(payments.error,'تعذّر تحميل الدفعات. يمكن إعادة المحاولة.');
    return {balances,payments:payments.data||[]};
  }
  // The parts of load() an order or money write can change (refreshAfterWrite in console-app.js), read and checked as
  // load() reads them. The catalogue, the team directory, the captains, the warehouses and the notifications stay as the
  // last full load left them; the console reads them all again on the next section change.
  async loadOrderParts(){
    const results=await Promise.all([
      this.rpc('commerce_operations_summary'),this.rpc('working_orders',{p_history_limit:300}),
      this.read('captain_balances',FIELDS.captain_balances,'captain_id'),
      this.recentPayments(),
      this.rpc('commerce_sales_results'),
      this.pool.run(()=>this.client.from('price_requests').select(FIELDS.price_requests).eq('status','pending').order('created_at')),
      this.rpc('earnings_admin_overview'),
      this.rpc('admin_leadership_summary').catch(()=>null)
    ]);
    const [operations,orders,balances,payments,salesResults,priceRequests,earnings,leadership]=results;
    for(const r of [payments,priceRequests])if(r.error)throw arabicFailure(r.error,'تعذّر تحميل السجلات. يمكن إعادة المحاولة.');
    return {operations,orders,priceRequests:priceRequests.data||[],balances,salesResults,payments:payments.data||[],earnings:earnings||blankData().earnings,leadership};
  }
  async inventory(warehouse){
    const rows=[];
    for(let start=0;;start+=1000){
      const {data,error}=await this.client.rpc('warehouse_inventory',{p_warehouse:warehouse}).order('product_id').range(start,start+999);
      if(error)throw arabicFailure(error,'تعذّر تحميل رصيد المستودع. يمكن إعادة المحاولة.');
      rows.push(...data);
      if(data.length<1000)return rows;
    }
  }
  // User management at scale: one page of one kind of user at a time, searched on the server.
  users(role,search,offset,limit=50,sort=null){return this.rpc('admin_user_directory',{p_role:role,p_search:search?.trim()||null,p_limit:limit,p_offset:offset,...(sort?{p_sort:sort}:{})});}
  // Whether the server sorts the lists by their columns (20261231035800_list_sorts.sql, one migration for all of them): asked with one
  // row of a list. A refusal of this account is an answer too, as only a function that is there refuses; no answer throws.
  async listsSort(){
    const {error}=await this.client.rpc('admin_user_directory',{p_role:'captain',p_search:null,p_limit:1,p_offset:0,p_sort:'name_asc'});
    if(!error||['P0001','PT403','42501'].includes(error.code))return true;
    if(error.code==='PGRST202')return false;
    throw error;
  }
  async adminInvites(){
    const records=await this.rpc('owner_admin_invites');
    if(!Array.isArray(records))throw Error('تعذّر قراءة حسابات اللوحة.');
    return records;
  }
  async inviteAdmin(email,name,{mode,permissions}){
    // The new email key makes an old Edge deployment reject the request before email delivery.
    const result=await this.client.functions.invoke('owner-invite-admin',{body:{console_email:email,name,mode,permissions}});
    if(result.error){
      const status=Number(result.error.context?.status);
      // `refused`: the server answered no, in its own words. Without an answer the invitation may have gone.
      throw Object.assign(Error(await serviceError(result.error,UNSURE_INVITE)),{refused:status>=400&&status<500&&![401,408,429].includes(status)});
    }
    const sent=result.data;
    if(sent?.ok!==true||sent.email!==email||sent.mode!==mode||!Array.isArray(sent.permissions)||
       sent.permissions.length!==permissions.length||permissions.some(permission=>!sent.permissions.includes(permission))){
      throw Error(UNSURE_INVITE);
    }
  }
  async saveAdminPermissions(account,{mode,permissions}){
    const result=await this.rpc('owner_save_console_permissions',{
      p_email:account.email,p_mode:mode,p_permissions:permissions,p_previous:account.permissions,
    });
    if(result?.email!==account.email||result.mode!==mode||!Array.isArray(result.permissions)||
      result.permissions.length!==permissions.length||permissions.some(permission=>!result.permissions.includes(permission))){
      throw Error('تعذّر تأكيد حفظ الصلاحيات. يمكن إعادة المحاولة.');
    }
  }
  async loadSection(section){
    const data=await this.rpc('console_section_data',{p_section:section});
    return {...blankData(),...data};
  }
  catalogue(){return this.timing.measure('catalogue',()=>this.list('catalogue'));}
  // The «وصل حديثاً» and «الأكثر طلباً» windows (20261207010000). The server checks the ranges again and answers with
  // what it saved; anything else is reported, never taken as saved.
  async saveRankings(r){
    const saved=await this.rpc('admin_save_catalogue_rankings',{p:{new_days:r.new_days,new_count:r.new_count,popular_days:r.popular_days,popular_count:r.popular_count}});
    if(!saved||saved.new_count!==r.new_count||saved.new_days!==r.new_days||saved.popular_days!==r.popular_days||saved.popular_count!==r.popular_count)
      throw Error('تعذّر تأكيد حفظ إعداد التصنيفات. يمكن إعادة فتح الإعداد والتحقق من القيم.');
    return saved;
  }
  // Time-limited discounts (20261207020000, section 12). The server checks every field with an Arabic message, derives
  // each offer's status and usage, and answers a save or an action with the offer as it now stands.
  async offers(){
    const r=await this.rpc('admin_offers');
    if(!r||!Array.isArray(r.offers))throw Error('تعذّر قراءة العروض. يمكن إعادة المحاولة.');
    // The governorates a clearance can name (20261208120000) ride along on the list.
    return Object.assign(r.offers,{provinces:Array.isArray(r.provinces)?r.provinces:[]});
  }
  // The 24-hour queue in its new order (admin_daily_queue, 20261208110000): the server dates every waiting offer again.
  async dailyQueue(ids){
    const r=await this.rpc('admin_daily_queue',{p_ids:ids});
    if(!r||!Array.isArray(r.offers))throw Error('تعذّر تأكيد ترتيب طابور عرض اليوم. يلزم تحديث القائمة.');
    return Object.assign(r.offers,{provinces:Array.isArray(r.provinces)?r.provinces:[]});
  }
  async saveOffer(id,offer){
    const saved=await this.rpc('admin_save_offer',{p_id:id||null,p:offer});
    if(!saved?.id||!saved.status)throw Error('تعذّر تأكيد حفظ العرض. يلزم تحديث القائمة والتحقق منه.');
    // «يظهر عند كل المسوّقات» (20261216000000) has its own call; it is sent only when it changes.
    if(typeof offer.everywhere==='boolean'&&!!saved.everywhere!==offer.everywhere){
      const r=await this.rpc('admin_offer_everywhere',{p_id:saved.id,p_on:offer.everywhere});
      saved.everywhere=!!r?.everywhere;
    }
    // «يظهر في تطبيق الزبون» (20261217160000), likewise: an offer is shown there unless it says otherwise.
    if(typeof offer.customer_app==='boolean'&&(saved.customer_app!==false)!==offer.customer_app){
      const r=await this.rpc('admin_offer_customer_app',{p_id:saved.id,p_on:offer.customer_app});
      saved.customer_app=r?.customer_app!==false;
    }
    return saved;
  }
  // «عتبات الزبون» (20261217130000): the customer app's own cart thresholds.
  async customerThresholds(){
    const r=await this.rpc('admin_customer_thresholds');
    if(!Array.isArray(r))throw Error('تعذّر قراءة العتبات. يمكن إعادة المحاولة.');
    return r;
  }
  async saveCustomerThreshold(id,p){
    const r=await this.rpc('admin_save_customer_threshold',{p_id:id||null,p});
    if(!r?.id)throw Error('تعذّر تأكيد حفظ العتبة. يلزم تحديث القائمة والتحقق منها.');
    return r;
  }
  async customerThresholdAction(id,action){
    const r=await this.rpc('admin_customer_threshold_action',{p_id:id,p_action:action});
    if(!r?.id)throw Error('تعذّر تأكيد العملية على العتبة. يلزم تحديث القائمة.');
    return r;
  }
  async offerAction(id,action){
    const r=await this.rpc('admin_offer_action',{p_id:id,p_action:action});
    if(!r?.id)throw Error('تعذّر تأكيد العملية على العرض. يلزم تحديث القائمة.');
    return r;
  }
  async offerPreview(offer){
    const r=await this.rpc('admin_offer_preview',{p:offer});
    if(!r||!Array.isArray(r.products))throw Error('تعذّرت قراءة معاينة العرض.');
    if(offer?.kind==='combo'&&!r.combo)throw Error('تعذّرت قراءة معاينة الباقة.');
    return r;
  }
  // The cost of offers and gifts over a period (admin_offer_report, 20261207080000): what the administration gave off its
  // price and in free pieces, by kind and by offer, net of returns. p = {from?, to? (exclusive), delivered_only?}.
  async offerReport(p){
    const r=await this.rpc('admin_offer_report',{p});
    if(!r||typeof r!=='object'||!r.totals||typeof r.totals!=='object'||!Array.isArray(r.kinds)||!Array.isArray(r.offers))
      throw Error('تعذّرت قراءة تقرير تكلفة العروض. يمكن إعادة المحاولة.');
    return r;
  }
  // Product options (docs/product-options.ar.md) and boxes of sachets (docs/packs.ar.md).
  productOptions(id){return this.rpc('admin_product_options',{p_product:id});}
  saveProductOptions(id,options){return this.rpc('admin_save_product_options',{p_product:id,p:options});}
  saveProductPack(sachet,pack){return this.rpc('admin_save_product_pack',{p_sachet:sachet,p:pack});}
  packAction(warehouse,product,action,boxes){return this.rpc('admin_pack_action',{p_warehouse:warehouse,p_product:product,p_action:action,p_boxes:boxes});}
  attention(){return this.rpc('admin_attention');}
  waitingWork(){return this.rpc('admin_waiting_work');}
  notifications(filter,offset,limit){return this.rpc('admin_notifications',{p_filter:filter,p_offset:offset,p_limit:limit});}
  markNotifications(args){return this.rpc('admin_notifications_read',args);}
  // Product availability (docs/product-availability-api.md, 20261213100000). The server decides every label and every
  // quantity; these read its answers and record the console's decisions. Shapes are checked so a partial answer is
  // reported, never drawn as zero.
  async availabilityOverview(){
    const r=await this.rpc('admin_availability_overview');
    if(!r||typeof r!=='object'||Array.isArray(r))throw Error('تعذّرت قراءة توفّر المنتجات.');
    return r;
  }
  async productAvailability(id){
    const r=await this.rpc('admin_product_availability',{p_product:id});
    if(!r?.decision||!r.label||!r.demand)throw Error('تعذّرت قراءة قرار التوفّر. يمكن إعادة المحاولة.');
    return r;
  }
  async productStockScan(id){
    const r=await this.rpc('admin_product_stock_scan',{p_product:id});
    if(!r||!Array.isArray(r.warehouses)||!Array.isArray(r.provinces)||!r.suggestion)throw Error('تعذّر قراءة الرصيد.');
    return r;
  }
  async saveProductAvailability(id,revision,data){
    const r=await this.rpc('admin_save_product_availability',{p_product:id,p_revision:revision,p_data:data});
    if(!r?.decision||Number(r.decision.revision)<=Number(revision))throw Error('تعذّر تأكيد حفظ قرار التوفّر. يمكن إعادة فتح المنتج.');
    return r;
  }
  async custodyExportPage(args){
    const r=await this.client.rpc('admin_custody_export_page',args);
    if(r.error?.code==='PGRST202'||r.data?.use_detail_pages===true)return null;
    if(r.error)throw arabicFailure(r.error,'تعذّر تحميل صفحات التصدير.');
    return r.data;
  }
  async openInquiryCount(){
    const r=await this.request('admin_open_inquiry_count');
    if(r.error?.code==='PGRST202')return (await this.availabilityInquiries('open')).length;
    if(r.error||!Number.isSafeInteger(r.data)||r.data<0)throw Error('تعذّرت قراءة عدد الاستعلامات.');
    return r.data;
  }
  async availabilityInquiries(status='open'){
    const r=await this.rpc('admin_availability_inquiries',{p_status:status});
    if(!Array.isArray(r))throw Error('تعذّرت قراءة استعلامات التوفّر.');
    return r;
  }
  async answerAvailabilityInquiry(ids,kind,text){
    const n=await this.rpc('admin_answer_availability_inquiry',{p_ids:ids,p_kind:kind,p_text:text});
    if(!Number.isInteger(n))throw Error('تعذّر تأكيد إرسال الرد. يلزم تحديث القائمة.');
    return n;
  }
  async waitSupplyDrafts(){
    const r=await this.rpc('admin_wait_supply_drafts');
    if(!Array.isArray(r))throw Error('تعذّرت قراءة طلبات انتظار المنتجات.');
    return r;
  }
  async availabilitySettings(){
    const r=await this.rpc('admin_availability_settings');
    if(!r||!Number.isFinite(Number(r.stock_lead_days))||!Array.isArray(r.provinces))throw Error('تعذّرت قراءة إعدادات الانتظار.');
    return r;
  }
  async saveAvailabilitySettings(data){
    const r=await this.rpc('admin_save_availability_settings',{p_data:data});
    if(!r||Number(r.stock_lead_days)!==data.stock_lead_days||Number(r.stock_transit_hours)!==data.stock_transit_hours||
      Number(r.direct_supply_hours)!==data.direct_supply_hours||r.availability_gate!==data.availability_gate)
      throw Error('تعذّر تأكيد حفظ إعدادات الانتظار. يمكن إعادة فتح الإعدادات والتحقق من القيم.');
    return r;
  }
  // A wait-supply shipping group becomes a real transfer draft (the same call and request id rule as console-transfers.js).
  waitSupplyTransfer(id,request,payload){return this.rpc('stock_transfer_action',{p_id:id,p_request:request,p_revision:0,p_action:'create',p_payload:payload});}
  // Stock holds and supply requests; null on a server without them.
  async stockAttention(){const r=await this.request('admin_stock_attention');if(r.error){if(r.error.code==='PGRST202'||r.status===404)return null;throw arabicFailure(r.error,'تعذّر تحميل التوريد. يمكن إعادة المحاولة.');}return r.data&&typeof r.data==='object'&&!Array.isArray(r.data)&&Array.isArray(r.data.requests)?r.data:null;}
  supplyAction(id,action,note){return this.rpc('admin_supply_request_action',{p_id:id,p_action:action,p_note:note||null});}
  stockHoldSettings(lead,transit){return this.rpc('admin_save_stock_hold_settings',{p_lead_days:lead,p_transit_hours:transit});}
  homeTrends(days=14){return this.rpc('admin_home_trends',{p_days:days});}
  lowStockDraft(warehouse){return this.rpc('admin_low_stock_draft',{p_warehouse:warehouse});}
  pendingCaptainInvoices(offset){return this.rpc('admin_pending_inventory_invoices',{p_offset:offset});}
  audit(filters,offset){return this.rpc('admin_audit',{p_filters:filters,p_limit:50,p_offset:offset});}
  search(q){return this.rpc('admin_search',{p_query:q});}
  async adminAi(body,signal){
    const { data,error }=await this.client.functions.invoke('admin-ai',{body,signal});
    if(error){
      const response=error.context;
      const detail=await response?.json?.().catch(()=>null);
      const code=detail?.code||(response?.status===401?'sign_in':response?.status===403?'forbidden':'unavailable');
      throw Object.assign(new Error('تعذّر استخدام الوكيل'),{code});
    }
    if(body.operation==='settings'||body.operation==='set-model'){
      if(data?.version!==1||typeof data.selected!=='string'||typeof data.configured!=='boolean'||!Array.isArray(data.models)||!Array.isArray(data.by_model)){
        throw new Error('تعذّر التحقق من إعدادات الوكيل');
      }
      return data;
    }
    if(data?.version!==1||typeof data.title!=='string'||typeof data.lead!=='string'||!Array.isArray(data.evidence)||!Array.isArray(data.actions)){
      throw new Error('تعذّر التحقق من رد الوكيل');
    }
    return data;
  }
  orderTrace(id){return this.rpc('admin_order_trace',{p_order:id});}
  productHistory(id){return this.rpc('admin_product_history',{p_product:id});}
  productsBulk(ids,action,value){return this.rpc('admin_products_bulk',{p_ids:ids,p_action:action,p_value:value});}
  // The prices of several products (20261231035600): a review makes the same writes and takes them back. items: {id, was, set}.
  // `request` is made once for a press of «حفظ» and kept for every retry of it.
  productPrices(items,{request=null,preview=true}={}){return this.rpc('admin_product_prices_save',{p_items:items,p_request:request,p_preview:preview});}
  orders(filters,offset,limit=50){return this.rpc('admin_order_directory',{p_filters:filters,p_limit:limit,p_offset:offset});}
  orderFull(id){return this.rpc('admin_order_details',{p_order:id});}
  // The newest 5,000 orders with their items, 500 at a time: one call for all of them outlives the server's 8 seconds.
  // Each page starts from the last order held, so orders that come or go meanwhile neither repeat one nor hide one.
  async orderExport(filters,onPage=()=>{}){
    const file={total:0,truncated:false,orders:[],items:[]};
    for(let last;file.orders.length<5000;last=file.orders.at(-1)){
      const r=await this.request('admin_order_export',{p_filters:filters,p_limit:500,p_after_at:last?.created_at??null,p_after_id:last?.id??null});
      // A server without pages yet (20261224023000) gives the file in one call.
      if(r.error?.code==='PGRST202')return this.rpc('admin_order_export',{p_filters:filters,p_limit:5000});
      if(r.error)throw arabicFailure(r.error,'تعذّر التصدير. يمكن إعادة المحاولة.');
      file.orders.push(...r.data.orders);file.items.push(...r.data.items);
      file.total=r.data.total;file.truncated=r.data.truncated;
      if(!r.data.truncated)break;
      onPage(file.orders.length,file.total);
    }
    return file;
  }
  teams(filters,offset,limit=50){return this.rpc('admin_team_directory',{p_filters:filters,p_limit:limit,p_offset:offset});}
  teamFilters(){
    return this.reference('leaders',async()=>{
      const rows=await this.rpc('admin_team_filters');
      if(!['supervisors','managers','deputies'].every(k=>Array.isArray(rows?.[k])&&rows[k].every(row=>row?.id&&typeof row.name==='string')))throw Error('تعذّرت قراءة أسماء القيادات.');
      return rows;
    },300000);
  }
  programmeAvailable(){
    return this.reference('programme',async()=>{
      try{
        // Presence of the table, not a row count. The settings row can be created on first save.
        const rows=await this.read('marketer_programme_settings','id');
        if(!Array.isArray(rows))throw Error('تعذّر التحقق من إتاحة بلاس.');
        return true;
      }catch(error){
        if(['42P01','PGRST205'].includes(error?.code))return false;
        throw error;
      }
    },60000);
  }
  teamDirectory(source,read){
    return this.reference(source,async()=>{
      const dir=await read();
      if(!Array.isArray(dir?.accounts)||!Array.isArray(dir?.teams))throw Error('تعذّرت قراءة دليل الفرق.');
      return dir;
    },60000);
  }
  teamDetails(id){return this.rpc('admin_team_details',{p_team:id});}
  userDetails(role,id){return this.rpc('admin_user_details',{p_role:role,p_id:id});}
  userUpdate(role,id,data){return this.rpc('admin_user_update',{p_role:role,p_id:id,p_data:data});}
  async changeStaffPhone(user,old,phone){
    const pool=this.pool,result=await this.client.functions.invoke('staff-change-phone',{body:{user_id:user,old,phone}});
    if(result.error){
      throw Error(await serviceError(result.error,'تعذّر تغيير رقم الموبايل. يلزم تحديث بيانات الحساب والتحقق من الرقم.'));
    }
    if(!result.data?.changed)throw Error('تعذّر تأكيد تغيير رقم الموبايل.');
    if(this.pool===pool)this.referenceWrite('staff');
  }
  async captainPassword(captain,password){
    const result=await this.client.functions.invoke('admin-set-password',{body:{captain_id:captain,password}});
    if(result.error){
      throw Error(await serviceError(result.error,'تعذّر حفظ كلمة المرور. يلزم التحقق من الاتصال ثم إعادة المحاولة.'));
    }
    if(!result.data?.ok)throw Error('تعذّر التحقق من حفظ كلمة المرور.');
  }
  async createStaff(request,data){
    const pool=this.pool,result=await this.client.functions.invoke('staff-create',{body:{...data,request}});
    if(result.error){
      throw Error(await serviceError(result.error,'تعذّر إنشاء الحساب. يلزم التحقق من الاتصال ثم إعادة المحاولة.'));
    }
    if(!result.data?.created)throw Error('تعذّر التحقق من إنشاء الحساب.');
    if(this.pool===pool)this.referenceWrite('staff');
  }
  // Administrator-assisted access recovery: the server returns a one-time password once; nothing is stored.
  async recoverAccess(request,user,reason){
    const result=await this.client.functions.invoke('staff-recover-access',{body:{request,user_id:user,reason}});
    if(result.error){
      throw Error(await serviceError(result.error,'تعذّر إكمال الاستعادة. يلزم التحقق من الاتصال ثم إعادة المحاولة.'));
    }
    if(!result.data?.password)throw Error('تعذّر التحقق من الاستعادة.');
    return result.data;
  }
  // Sales-team earnings ledger. The server computes balances; these only record decisions.
  earningsAdjust(id,user,kind,amount,reason){return this.rpc('earnings_admin_adjust',{p_id:id,p_user:user,p_kind:kind,p_amount:amount,p_reason:reason});}
  earningsWithdrawal(id,paid,note){return this.rpc('earnings_admin_withdrawal',{p_id:id,p_paid:paid,p_note:note||null});}
  earningsSettings(data){return this.rpc('earnings_save_settings',{p_data:data});}
  adminDecideOrderEdit(id,accept,note){return this.rpc('admin_decide_order_edit',{p_request:id,p_accept:accept,p_note:note||null});}
  // Captain operations (follow-ups, decision requests, round closings, order edit log). The server decides; these read
  // its lists and record the administration's answers.
  followups(filter,offset=0){return this.rpc('admin_followups',{p_filter:filter,p_offset:offset});}
  // The same `request` goes with every retry of one press: the server writes it once.
  followupResult({id,version},result,request,args){return this.rpc('admin_followup_result',{p_id:id,p_result:result,p_expected_version:version,p_request:request,...args});}
  decisions(status,offset=0){return this.rpc('admin_decisions',{p_status:status,p_offset:offset});}
  // Oldest first, a page after the last row she has; and the answer that also changes the order (20261231090000). The same
  // `request` goes with every retry of one press.
  decisionList(status,after,limit,sort='oldest'){return this.rpc('admin_decisions',{p_status:status,p_sort:sort,p_after:after,p_limit:limit});}
  decisionDetail(id){return this.rpc('admin_decision_detail',{p_id:id});}
  resolveDecision(id,action,data,note,request){return this.rpc('admin_decision_resolve',{p_id:id,p_action:action,p_data:data,p_note:note,p_request:request});}
  // `seen`: the answered_at of the reply this one stands after; without it a second reply is refused (20261231112000). A server
  // from before that knows no such argument and takes the reply as it did.
  async answerDecision(id,answer,close,seen=null){
    const args={p_id:id,p_answer:answer,p_close:!!close};
    if(seen)try{return await this.rpc('admin_answer_decision',{...args,p_seen:seen});}catch(e){if(e.code!=='PGRST202')throw e;}
    return this.rpc('admin_answer_decision',args);
  }
  rounds(captain,status,offset=0){return this.rpc('admin_rounds',{p_captain:captain||null,p_status:status,p_offset:offset});}
  appVersions(captain=null){return this.rpc('admin_captain_app_versions',{p_captain:captain||null});}
  orderRevisions(id){return this.rpc('admin_order_revisions',{p_order:id});}
  earningsAssign(id,captain){return this.rpc('earnings_admin_assign_withdrawal',{p_id:id,p_captain:captain});}
  // The captains with their cash for this pickup, or for all of them (20261231084000).
  pickupCash(request=null){return this.rpc('admin_pickup_cash',{p_request:request});}
  // Filters run on the server. A database without the filtered signature (code PGRST202) still answers the call
  // without arguments; the console then filters what it loaded. Without either, only pending requests are shown.
  async pickups(filters={}){
    const args={p_captain:filters.captain||null,p_province:filters.province||null,p_status:filters.status||null};
    let r=await this.client.rpc('earnings_admin_pickups',args);
    if(r.error?.code==='PGRST202')r=await this.client.rpc('earnings_admin_pickups');
    if(r.error?.code==='PGRST202'){
      const pending=await this.rpc('earnings_admin_overview');
      return {requests:(pending?.withdrawals||[]).map(w=>({...w,status:'pending'})),captains:pending?.captains||[],provinces:[],settings:pending?.settings,history_unavailable:true};
    }
    if(r.error)throw arabicFailure(r.error,'تعذّر تحميل طلبات القبض. يمكن إعادة المحاولة.');
    return r.data;
  }
  earningsStatement(user){return this.rpc('earnings_admin_statement',{p_user:user});}
  save(kind,id,data){return this.rpc('commerce_save',{p_kind:kind,p_id:id||null,p_data:data});}
  saveProduct(id,create,data){
    return this.rpc('commerce_save_product',{p_id:id,p_create:create,p_data:data});
  }
  async uploadMedia(file,options){return (await this.uploadPicture(file,options)).url;}
  // A JPEG or PNG is stored as WebP sized for screens (console-webp.js), which is what every app downloads. Its original
  // goes to originals/ under the same name, so nothing is lost if a larger size is ever needed; no app reads it. It is
  // tried twice, and without it nothing is saved. `asIs` keeps the file as chosen (the app logos).
  async uploadPicture(file,{side,asIs=false,shrink=forScreens}={}){
    const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','video/mp4':'mp4','video/webm':'webm'};
    const extension=extensions[file.type];
    if(!extension || !file.size || file.size>50*1024*1024)throw Error('يلزم اختيار صورة أو فيديو مدعوم بحجم أقصاه 50 ميغابايت.');
    const bucket=this.client.storage.from('catalogue-media');
    const id=crypto.randomUUID(),screen=asIs?null:await shrink(file,side);
    // A new random name per file and no overwrite: the file never changes, so it is cached for a year (E38).
    const put=(path,body,contentType)=>bucket.upload(path,body,{contentType,upsert:false,cacheControl:'31536000'});
    const path=id+'.'+(screen?'webp':extension),mime=screen?'image/webp':file.type;
    const keep=async()=>(await put('originals/'+id+'.'+extension,file,file.type).catch(error=>({error}))).error;
    // The name is new, so «already there» on the second try is this very file: stored, with its answer lost on the way.
    const again=async()=>{const error=await keep();return String(error?.statusCode)==='409'?null:error;};
    const [result,lost]=await Promise.all([put(path,screen?.blob??file,mime),screen&&keep().then(error=>error&&again())]);
    if(result.error)throw Error('تعذّر رفع الملف. '+arabicError(result.error,'يمكن إعادة المحاولة.'));
    if(lost)throw Error('تعذّر حفظ الأصل مع الصورة. يمكن إعادة المحاولة.');
    return {url:bucket.getPublicUrl(path).data.publicUrl,mime,bytes:screen?.blob.size??file.size,width:screen?.width,height:screen?.height};
  }
  assign(order,captain){return this.rpc('assign_order',{p_order:order,p_captain:captain});}
  // Several orders in one step, and the way back (20261231035000, 20261231035200). items: {order_id, captain_id?}; without a
  // captain an order goes to its area's. `request` is made once for a press and kept for every retry of it.
  assignOrders(items,request,reason=null){return this.rpc('admin_orders_assign',{p_items:items,p_request:request,p_reason:reason});}
  postponeOrders(orders,{from,to,reason,note,confirmed},request){return this.rpc('admin_orders_postpone',{p_orders:orders,p_deliver_from:from,p_deliver_to:to,p_request:request,p_reason:reason,p_note:note,p_confirmed:confirmed});}
  statusOrders(orders,status,request,note=null){return this.rpc('admin_orders_status',{p_orders:orders,p_status:status,p_request:request,p_note:note});}
  undoOrders(request){return this.rpc('admin_orders_undo',{p_request:request});}
  // The captains with what each one can take of these orders (20261231035400); without orders, as they are.
  orderCaptains(orders=null){return this.rpc('admin_order_captains',{p_orders:orders});}
  // Administrator-created area orders. The server prices, assigns and checks the quote revision again on submit.
  async quoteAdminOrder(o){
    if(o.mode==='member')return this.rpc('commerce_admin_quote_order',{p_member:o.member,p_province:o.province,p_area:o.area,p_items:o.items});
    return this.rpc('commerce_admin_quote_direct_order',{p_province:o.province,p_area:o.area,p_items:o.items});
  }
  // Who a complete number belongs to, for a new order (20261231034000): her details and her last orders.
  customerByPhone(phone){return this.rpc('admin_customer_by_phone',{p_phone:phone});}
  submitAdminOrder(request,revision,o){
    return this.timing.measure('submit',()=>{
      if(o.mode==='member')return this.rpc('commerce_admin_submit_order',{p_request:request,p_revision:revision,p_member:o.member,p_province:o.province,p_area:o.area,p_customer:o.customer,p_items:o.items});
      return this.rpc('commerce_admin_submit_direct_order',{p_request:request,p_revision:revision,p_province:o.province,p_area:o.area,p_customer:o.customer,p_items:o.items});
    });
  }
  // The prices that wait for a decision now, the oldest first.
  async priceRequests(){
    const {data,error}=await this.pool.run(()=>this.client.from('price_requests').select(FIELDS.price_requests).eq('status','pending').order('created_at'));
    if(error)throw arabicFailure(error,'تعذّر تحميل طلبات تعديل السعر. يمكن إعادة المحاولة.');
    return data||[];
  }
  decidePrice(request,approve,note){return this.rpc('decide_price_request',{p_id:request,p_approve:!!approve,p_note:note?.trim()||null});}
  // One entry point for administrator order actions; the server validates every transition.
  async orderAction(order,kind,param,note,restock=true){
    const n=note?.trim()||null;
    if(kind==='status')return this.rpc('set_order_status',{p_order:order,p_status:param,p_note:n});
    if(kind==='deliver')return this.rpc('deliver_order',{p_order:order,p_note:n});
    if(kind==='cancel')return this.rpc('cancel_order',{p_order:order,p_note:n});
    if(kind==='restore')return this.rpc('restore_order',{p_order:order,p_note:n});
    if(kind==='return')return this.rpc('return_order',{p_order:order,p_restock:!!restock,p_note:n});
    if(kind==='note')return this.rpc('set_order_note',{p_order:order,p_note:n});
    throw Error('إجراء غير معروف');
  }
  personalReturnContext(order){return this.rpc('personal_return_context',{p_order:order});}
  orderReturnContext(order){return this.rpc('order_return_context',{p_order:order});}
  orderReturnPreview(order,items){return this.rpc('order_return_preview',{p_order:order,p_items:items});}
  async orderReturnSubmit(packet){
    const r=await this.request('order_return_submit',packet);
    if(r.error){const e=arabicFailure(r.error,'تعذّر التحقق من المرتجع. يلزم فتح الطلب من جديد والتحقق منه.');e.definite=/^(P0001|22[A-Z0-9]{3}|23[A-Z0-9]{3})$/.test(r.error.code||'')&&!/غير مسموح|حساب الإدارة|جلسة|اشتراك|وصول/.test(e.message);throw e;}
    return r.data;
  }
  async personalReturnSubmit(packet){
    const r=await this.request('personal_return_submit',packet);
    if(r.error){const e=arabicFailure(r.error,'تعذّر التحقق من المرتجع. يلزم فتح الطلب من جديد والتحقق منه.');e.definite=/^(P0001|22[A-Z0-9]{3}|23[A-Z0-9]{3})$/.test(r.error.code||'')&&!/غير مسموح|حساب الإدارة|جلسة|اشتراك|وصول/.test(e.message);throw e;}
    return r.data;
  }
  async orderDetails(id){const [items,events]=await Promise.all([
    this.client.from('order_items').select('id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer').eq('order_id',id),
    this.client.from('order_events').select('status,note,created_at').eq('order_id',id).order('created_at',{ascending:false}).limit(50)
  ]);if(items.error||events.error)throw items.error||events.error;return {items:items.data||[],events:events.data||[]};}
}
