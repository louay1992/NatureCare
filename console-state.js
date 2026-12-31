// What every section starts from: the empty state of its lists, how many rows a page of it holds, and its address. The page
// needs these before the section itself: they are the only part of a section that comes with the first visit
// (console-parts.js), so nothing here draws or takes from a section. What a list asks the server for is here too, so the
// answer is on its way while the files of the section still are.
import {PAGE_SIZES} from './console-pager.js';
import {dayKey} from './console-model.js';

// Orders.
export const ORDER_PAGE=50;
// The last live search (including any phone) must not follow another operator on this device.
const filterKey=account=>'naturecare-console-orders-filters:'+account;
export const blankOrderFilters=()=>({search:'',statuses:[],date:'',from:'',to:'',delivered_from:'',delivered_to:'',source:'',province:'',area:'',captain:'',warehouse:'',
 product:'',team:'',supervisor:'',manager:'',deputy:'',marketer:'',min_total:'',max_total:'',note:'',cancelled_by:'',payment_method:'',payment_status:'',delivery_mode:'',channel:'',stale:false,duplicate:false,trusted:false,sort:'newest'});
export function savedOrderFilters(account){if(!account)return null;try{const v=JSON.parse(localStorage.getItem(filterKey(account))||'null');return v&&typeof v==='object'?{...blankOrderFilters(),...v,statuses:Array.isArray(v.statuses)?v.statuses:[]}:null;}catch{return null;}}
export function rememberOrderFilters(f,account){if(!account)return;try{localStorage.setItem(filterKey(account),JSON.stringify(f));}catch{}}
// The page size she chose stays on this browser; the server allows up to 100 rows a page.
const SIZE_STORE='naturecare-console-orders-page-size';
export function savedOrderPageSize(){try{const n=Number(localStorage.getItem(SIZE_STORE));return PAGE_SIZES.includes(n)?n:ORDER_PAGE;}catch{return ORDER_PAGE;}}
export function rememberOrderPageSize(n){try{localStorage.setItem(SIZE_STORE,String(n));}catch{}}
// offset is the page asked for; result.offset the page on screen. paging is the page number still loading after a
// pager press, and failed the page whose fetch broke (pageError), so the table keeps its rows and offers a retry.
export const blankOrders=account=>({filters:savedOrderFilters(account)||blankOrderFilters(),offset:0,pageSize:savedOrderPageSize(),result:null,loading:false,error:'',paging:null,pageError:'',failed:null,popover:null,leaders:null,details:null});
// The filters by their names, the ready ones among them, and what the server is asked for.
export const ORDER_FILTERS={search:'بحث',source:'المصدر',province:'المحافظة',area:'المنطقة',captain:'الكابتن',warehouse:'المستودع',product:'المنتج',team:'الفريق',supervisor:'المشرفة',manager:'مديرة المبيعات',
 deputy:'النائبة',marketer:'المسوّقة',min_total:'المبلغ من',max_total:'المبلغ حتى',note:'الملاحظات',cancelled_by:'الإلغاء',payment_method:'الدفع',payment_status:'حالة الدفع',delivery_mode:'التوصيل',channel:'القناة',delivered_from:'سُلّم من',delivered_to:'سُلّم حتى',date:'التاريخ',stale:'متأخرة',duplicate:'مكررة',trusted:'زبائن دائمون'};
export const QUICK_VIEWS=[['waiting','بلا كابتن',{statuses:['waiting']}],['today','طلبات اليوم',{date:'today'}],['stale','متأخرة',{stale:true}],
 ['pricing','تعديل سعر',{statuses:['pricing']}],['duplicate','طلبات مكررة',{duplicate:true}],['trusted','زبائن دائمون',{trusted:true}],['admin_cancel','ألغتها الإدارة',{statuses:['cancelled'],cancelled_by:'admin'}],['delivered_month','مسلّمة هذا الشهر',{statuses:['delivered'],date:'month'}]];
const shift=(n)=>{const d=new Date();d.setUTCDate(d.getUTCDate()+n);return dayKey(d);};
export function dateRange(f){
 const today=dayKey();
 if(f.date==='today')return [today,today];
 if(f.date==='yesterday'){const y=shift(-1);return [y,y];}
 if(f.date==='week')return [shift(-6),today];
 if(f.date==='month')return [today.slice(0,8)+'01',today];
 if(f.date==='last_month'){const [y,m]=today.split('-').map(Number),py=m===1?y-1:y,pm=m===1?12:m-1,last=new Date(Date.UTC(py,pm,0)).getUTCDate();return [`${py}-${String(pm).padStart(2,'0')}-01`,`${py}-${String(pm).padStart(2,'0')}-${last}`];}
 if(f.date==='custom')return [f.from,f.to];
 return ['',''];
}
// What the server receives: only the filters in use.
export function serverFilters(f){
 const out={},[from,to]=dateRange(f);
 for(const k of ['search','delivered_from','delivered_to','source','province','area','captain','warehouse','product','team','supervisor','manager','deputy','marketer','min_total','max_total','note','cancelled_by','payment_method','payment_status','delivery_mode','channel'])
  if(String(f[k]??'').trim())out[k]=String(f[k]).trim();
 if(f.statuses?.length)out.statuses=[...f.statuses];
 if(from)out.from=from;if(to)out.to=to;
 if(f.stale)out.stale=true;
 if(f.duplicate)out.duplicate=true;
 if(f.trusted)out.trusted=true;
 if(f.sort&&f.sort!=='newest')out.sort=f.sort;
 return out;
}
export function activeFilters(f){
 const keys=Object.keys(ORDER_FILTERS).filter(k=>k==='stale'||k==='duplicate'||k==='trusted'?!!f[k]:k==='date'?!!f.date:String(f[k]??'').trim());
 return keys.filter(k=>!(k==='date'&&f.date==='custom'&&!f.from&&!f.to));
}

// Products, their offers and the cost report.
export const blankOffers=()=>({list:null,loading:false,error:'',saved:null,enter:false});
// The offers tab shows the list or the cost report (offerView); offerSwap times the crossfade between them, so a repaint
// in the middle of it continues where it was instead of starting again.
export const blankCatalogue=()=>({data:null,loading:false,error:'',programme:null,programmeError:false,view:'table',tab:'products',filters:{search:'',status:'',category:'',collection:'',issue:'',tag:'',rank:'',offerStatus:'',offerSearch:'',availability:''},selected:[],folded:[],popover:null,rankPulse:false,offers:blankOffers(),offerView:'list',offerSwap:null,report:blankOfferReport(),thresholds:blankThresholds()});
// `shown` describes the answer on screen (its period may differ from the one being read); `enterAt` times the arrival
// movement of a new answer, so it plays once and a repaint in the middle of it carries on instead of restarting.
export const blankOfferReport=()=>({period:'month',from:'',to:'',delivered:false,data:null,shown:null,loading:false,error:'',problem:'',enterAt:0});

// Cart thresholds.
export const blankThresholds=()=>({list:null,loading:false,error:'',saved:null});

// The captains: follow-ups, decisions, rounds, versions.
export const OPS_ROUTES=['followups','decisions','rounds','versions'];
export const OPS_PAGE=50;
export const blankCaptainOps=()=>({
 followups:{filter:'postponed',offset:0,result:null,loading:false,error:''},
 decisions:{status:'open',offset:0,after:[],result:null,loading:false,error:''},
 rounds:{captain:'',offset:0,result:null,loading:false,error:''},
 versions:{filter:'all',result:null,latest:null,loading:false,error:''},
 summary:null,
 // Whether the server can record what a call ended with (admin_followup_result): null until a list of follow-ups says so.
 results:null,
 // Whether it answers a request for a decision with a change of the order (admin_decision_resolve): null until its list, or a
 // request that was opened, says so.
 resolve:null
});

// Payments and expenses the captains declared.
export const REQUESTS_ROUTE='captain-requests';
export const REQUEST_PAGE=50;
export const blankCaptainRequests=()=>({status:'pending',kind:'',method:'',captain:'',q:'',offset:0,result:null,loading:false,error:'',
 pendingBy:null,summary:null,byHand:null,summaryFailed:false,gate:null,confirming:null,rejecting:null,decided:null});

// Delivery incentives.
export const INCENTIVES_ROUTE='incentives';
export const INCENTIVE_PAGE=50;
// «اعتراض مفتوح» came with admin_waiting_work: an older server refuses the whole board for it, so it is offered once known.
export const STATUS_FILTERS=[['','كل الكباتن'],['open','الدورة جارية'],['qualified','بلغوا باقة'],['needs_review','تحتاج مراجعة'],['objections','اعتراض مفتوح'],['ready','بانتظار الكشف'],['review','قيد المراجعة'],['approved','معتمد'],['paid','مدفوع']];
export const blankIncentives=()=>({status:'',province:'',q:'',offset:0,result:null,loading:false,error:'',
 detail:null,group:'affecting',orders:null,step:null,reviewing:null,payId:null,notice:''});

// Their tier plans.
export const INCENTIVE_SETTINGS_ROUTE='incentive-settings';
export const blankIncentiveSettings=()=>({plan:null,loading:false,error:'',editing:false,draft:null,filter:'',q:'',selected:[],step:null,result:null,notice:''});

// Orders that wait for stock.
export const WAIT_ROUTE='wait-supply';
export const blankWaitSupply=()=>({tab:'shipping',groups:null,loading:false,error:'',settings:null,settingsLoading:false,settingsError:'',
 open:null,qty:{},transfers:{},created:{},creating:null,notice:'',gateWarn:false});

// Transfers between captains.
export const PEER_ROUTES=['peer-stock','peer-cash'];
export const PEER_PAGE=50;
export const peerList=()=>({filters:{status:'all',captain_id:'',province_id:'',currency:'',search:'',from:'',to:''},offset:0,result:null,loading:false,error:''});
export const blankPeerTransfers=()=>({view:'operations',stock:peerList(),cash:peerList(),requests:peerList(),analytics:{...peerList(),filters:{...peerList().filters,kind:'all'}},settings:null,policies:null,summary:{status:'idle',counts:null}});

// Shipping.
export const blankShipping = () => ({tab:'orders', overview:null, fees:null, loading:false, error:'',
  orders:{filters:{company:'', stage:'', cod:'', waiting:'', search:''}, offset:0, result:null},
  settlements:{company:'', rows:null}});

// Warehouses and invoices.
export const STOCK_PAGE_SIZE = 50;
export const blankStock = () => ({
  view:'', warehouse:'', warehouses:null, tab:'inventory', search:'', category:'', availability:'all', sort:'urgent',
  offset:0, movementOffset:0, pageSize:STOCK_PAGE_SIZE, page:null, movements:null, loading:false, error:'', packed:null,
  paging:null, pageError:'', failed:null,
  // days: what the proposed transfer of this warehouse is counted from; plain: the server does not know it (console-stock-days.js).
  days:null, plain:false
});
export function stockQuery(state, offset=state.offset, limit=state.pageSize||STOCK_PAGE_SIZE) {
  return {p_warehouse:state.warehouse,p_search:state.search,p_category:state.category||null,
    p_state:state.availability,p_sort:state.sort==='urgent'?'name':state.sort,p_offset:offset,p_limit:limit};
}
/** A captain's warehouse on a server that says how long its products last. */
export const lasting = (s,w=s.stock.warehouses?.find(x=>x.id===s.stock.warehouse)) => !!w&&!w.main&&w.out!=null&&!s.runout?.missing&&!s.stock.plain;
export const inDays = s => lasting(s)&&s.stock.sort==='urgent'&&['all','short','out','low'].includes(s.stock.availability);
/** What the list on screen is read with: [function, arguments]. What runs out first comes from the server in its order, with its
    days; the other orders, and the states it does not know, are the list as it always was. */
export const stockRead = s => inDays(s)?['admin_stock_runout',{...stockQuery(s.stock),p_sort:'urgent'}]:['admin_inventory_page',stockQuery(s.stock)];
/** A page of that list. What was never stocked here stands after everything else: it is left out, and out of the total. */
export const stockPage = page => page?.counts ? {...page,total:page.total-(page.total===page.counts.all?page.counts.none:0),
  rows:page.rows.filter(r=>r.state!=='none').map(r=>({...r,qty:Number(r.available)+Number(r.reserved)}))} : page;
/** The warehouse whose proposed transfer stands on this page, or ''. */
export const fillTarget = s => {const w=s.stock.warehouses?.find(x=>x.id===(s.stock.warehouse||(s.stock.view==='runout'?s.runout.warehouse:'')));return lasting(s,w)?w.id:'';};
// «ينفد قريبًا». open: the products whose warehouses are unfolded; missing: the server said it has no such function.
export const RUNOUT_STATES=['short','out','low','none','ok','all'];
export const RUNOUT_SIZE=50;
export const blankRunout=()=>({state:'short',warehouse:'',category:'',search:'',sort:'urgent',offset:0,page:null,open:new Set(),missing:false,loading:false,error:'',paging:null,pageError:'',failed:null});
export const runoutQuery=r=>({p_warehouse:r.warehouse||null,p_search:r.search,p_category:r.category||null,p_state:r.state,p_sort:r.sort,p_offset:r.offset,p_limit:RUNOUT_SIZE});
/** Whether this server has the page, by what it already said: no request is made to find out. */
export const hasRunout=s=>!s.runout?.missing&&!!(s.stock?.warehouses?.some(w=>w.out!=null)||s.attention?.items?.some(x=>x.filter?.page==='runout'));
export const blankInvoices = () => ({
  warehouse:'', status:'all', search:'', offset:0, page:null, loading:false, error:'', paging:null, pageError:'', failed:null
});

// Transfers between warehouses.
export const blankTransfers = () => ({warehouse:'',status:'all',offset:0,page:null,loading:false,error:''});

// Teams.
export const TEAM_PAGE=50;
export const blankTeams=()=>({
 filters:{search:'',supervisor:'',manager:'',deputy:'',status:'all'},offset:0,result:null,options:null,loading:false,error:'',
 tab:'live',practice:{query:'',offset:0},memberships:{query:'',offset:0}
});

// People.
export const USER_KINDS=[['captain','كباتن التوصيل'],['marketer','المسوّقات'],['supervisor','المشرفات'],['manager','مديرات المبيعات'],['deputy','نائبات مديرة المبيعات'],['training','حسابات التدريب']];
export const PAGE_SIZE=50;
export const blankUsers=()=>({role:'captain',offset:0,query:'',result:null,loading:false,error:'',training:null,trainingError:'',admins:null,adminQuery:''});

// Availability inquiries.
export const blankInquiries=()=>({list:null,loading:false,error:'',product:'',drafts:{},sending:null,sent:{}});

// Reports of the apps.
export const blankDiagnostics=()=>({
 filters:{days:'30'},offset:0,result:null,details:null,selected:null,
 loading:false,error:'',verificationRequired:false,verifying:false,sequence:0,
});

// Investment.
// `arrive` is a one-shot flag: the list just changed shape (first content, empty, error), so it may animate in once.
const list = (filters = {}) => ({filters, offset: 0, total: 0, rows: [], loaded: false, loading: false, error: '', arrive: false, shape: ''});
export const blankInvest = () => ({
  tab: 'overview', missing: false, loading: false, error: '', enter: '', changed: '', overview: null, settings: null, draft: {}, settingsNotice: '', qr: {},
  deposits: list({channel: '', status: 'open', q: ''}), walletView: 'wallets', wallets: list({q: ''}), transfers: list({direction: '', q: ''}),
  positions: list({model: '', status: '', q: ''}), campaigns: list({status: '', q: ''}), baskets: {...list(), enabled: false},
  sales: list({attribution: '', state: '', link_status: '', q: ''}), coverage: list(),
  settlements: {...list(), mode: 'closed_days', preview: null, previewLoading: false, previewError: ''}, log: list({entity: '', q: ''}),
});

// Supervisors and appointments.
export const LEADERSHIP_ROUTE='leadership';

// Statements.
export const FINANCIAL_STATEMENTS_ROUTE = 'financial-statements';

// Custody.
export const CUSTODY_AUDIT_ROUTE='custody-reconciliation';

// Telecom: the words of its records, which the filter chips say too.
export const services = {syriatel:'رصيد سيريتل',mtn:'رصيد MTN',syriatel_bill:'فاتورة سيرياتيل',mtn_bill:'فاتورة MTN',syriatel_cash:'سيريتل كاش',mtn_cash:'MTN Cash'};
export const statuses = {wait:'معلّقة',accept:'ناجحة',reject:'مرفوضة',refunded:'مستردّة'};
export const waits = {review:'بانتظار التحقق',credit:'بانتظار ردّ الكلفة'};
export const kinds = {charge:'كلفة تحويل',credit:'ردّ الكلفة',payment:'دفعة',payment_reversal:'عكس دفعة'};

// The log of what was done: the names of its kinds, for its filter and the last of them on the home page.
export const AUDIT_KINDS={products:'المنتجات',product_categories:'الأصناف',product_media:'وسائط المنتجات',product_relations:'المنتجات المرتبطة',product_collections:'المجموعات التسويقية',
 product_collection_items:'منتجات المجموعات',product_offers:'العروض',product_offer_gifts:'هدايا العروض',product_availability:'توفّر المنتجات',delivery_provinces:'المحافظات',
 delivery_areas:'المناطق',sales_teams:'الفرق',team_product_margins:'نسب المشرفات',marketer_memberships:'العضويات',order_captain:'إعادة إسناد الطلبات',order_marketer:'تغيير مسوّقة الطلب',
 user_captain:'الكباتن',user_marketer:'المسوّقات',user_supervisor:'المشرفات',user_manager:'مديرات المبيعات',user_deputy:'النائبات',access_recovery:'استعادة الدخول',
 commerce_settings:'إعدادات التجارة',app_brand_logos:'شعارات التطبيقات',marketer_rewards:'عروض متجر النقاط',marketer_club_tiers:'مستويات المسوّقات',
 marketer_programme_settings:'إعدادات النقاط',marketer_point_campaigns:'حملات النقاط',marketer_point_adjustments:'تعديلات النقاط',marketer_goal_vouchers:'القسائم',
 club_admin_operations:'العمليات الإدارية في Plus',marketer_home_cards:'إعلانات الرئيسية',marketer_sales_goals:'الأهداف',goal_settings:'إعدادات أهدافي وتحدّي الفريق'};
export const VERBS={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'حذف'};
export const blankAudit=()=>({filters:{search:'',kind:'',action:'',from:'',to:''},offset:0,result:null,loading:false,error:''});

// What is decided one after another (console-decisions.js), and the section whose right it takes.
export const DECISION_SECTIONS={price:'orders',pickup:'pickups',membership:'teams',team:'teams'};
