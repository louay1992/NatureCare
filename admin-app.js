/* Endpoints come from app-config.js, shared with Android and the build script. */
const {supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_KEY} = globalThis.DELIVERY_CONFIG;
const authGate = new DeliverySession("sb-admin-auth");
const offline = new DeliveryOffline({role:"admin",storageKey:"sb-admin-auth",blocked:()=>authGate.blocked});
const sb = offline.wrap(supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{storageKey:"sb-admin-auth"}}));
/* حماية من الضغط المتكرر: تجاهل الضغطة الثانية أثناء تنفيذ عملية أو خلال لحظات */
let _lc=0,_le=null;
document.addEventListener("click",e=>{ const b=e.target.closest&&e.target.closest("button"); if(!b || b.id==="bell" || b.closest("#delivery-notifications")) return;
  const now=Date.now();
  if((typeof busy!=="undefined"&&busy>0)||(_le===b&&now-_lc<800&&!b.hasAttribute('data-aw')&&!b.hasAttribute('data-am')&&b.id!=='admin-more-toggle'&&!b.hasAttribute('data-aw-more-destination'))){ e.stopPropagation(); e.preventDefault(); return }
  _le=b; _lc=now },true);

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let CUR = "", ME = "";
const moneyText = n => Number(n || 0).toLocaleString("en-US", {minimumFractionDigits: 0, maximumFractionDigits: 2}) + (CUR ? " " + CUR : "");
const money = n => esc(moneyText(n));
const when = s => { if(!s) return ""; const d=new Date(s), n=new Date(), t=d.toLocaleTimeString("ar-EG",{hour:"numeric",minute:"2-digit"});
  const day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime(), diff=Math.round((day(n)-day(d))/864e5);
  return (diff===0?"اليوم":diff===1?"أمس":d.toLocaleDateString("ar-EG",{day:"numeric",month:"numeric",year:d.getFullYear()===n.getFullYear()?undefined:"numeric"}))+" "+t };
const stLine = o => `<div class="mut" style="margin:2px 0">🕒 ${orderStatus(o)} بتاريخ <b>${when(o.status_at||o.created_at)}</b></div>`;
const noteAt = o => { const e=(D.ev[o.id]||[]).filter(x=>(x.note||"").startsWith("ملاحظة من الإداري")).pop(); return e?e.created_at:o.created_at };
const dt = s => s ? new Date(s).toLocaleString("ar-EG", {dateStyle: "short", timeStyle: "short"}) : "";
const ST = {new: "جديد", assigned: "مُسند", in_delivery: "قيد التوصيل", no_answer: "لم يتم الرد", closed: "مغلق", other: "ملاحظة أخرى", delivered: "مُسلَّم", cancelled: "ملغي", returned: "مُرجَع"};
const orderStatus = o => o.order_source==="marketer_app"&&o.status==="new"?"بانتظار الإسناد":(ST[o.status]||o.status);
const OPEN = ["assigned","in_delivery","no_answer","closed","other"];
const MK = {invoice:"إدخال بضاعة", sale:"بيع", return:"مرتجع", adjust:"تسوية جرد", transfer_in:"نقل وارد", transfer_out:"نقل صادر"};
const IC = {
 home:'<path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
 box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 store:'<path d="M3 21V9l9-6 9 6v12"/><path d="M8 21v-7h8v7"/>',
 wallet:'<path d="M3 7a2 2 0 012-2h13v4"/><path d="M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1"/>',
 users:'<path d="M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>',
 tag:'<path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8z"/><circle cx="7" cy="7" r="1.2"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 bell:'<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>',
 refresh:'<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15"/>',
 logout:'<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
 x:'<path d="M18 6L6 18M6 6l12 12"/>',
 check:'<path d="M20 6L9 17l-5-5"/>', checkc:'<circle cx="12" cy="12" r="10"/><path d="M8 12.5l3 3 5-6"/>',
 xc:'<circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
 lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
 eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
 truck:'<path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="18.5" r="2"/>',
 sparkle:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
 alert:'<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
 cash:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
 trash:'<path d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>',
 undo:'<path d="M3 7v6h6"/><path d="M21 17a9 9 0 00-15-6.7L3 13"/>'
};
const ic = (n, cls="") => `<svg class="i ${cls}" viewBox="0 0 24 24">${IC[n]||""}</svg>`;
let toastT;
function toast(m, kind){ const t=$("toast"); if(!kind&&/^(خطأ|فشل|غير|اكتب|أدخل|اختر|سعر غير|كمية غير|مبلغ غير|كلمة المرور قصيرة|لم تغيّر|أضف)/.test(m)) kind="err";
  t.className=kind||""; t.innerHTML=(kind==="err"?ic("xc"):kind==="ok"?ic("checkc"):kind==="bell"?ic("bell"):"")+`<span>${esc(m)}</span>`; requestAnimationFrame(()=>t.classList.add("on")); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("on"),3400) }
let busy=0, lastSelf=0;
async function timedRead(query,ms=15000,signal){const controller=new AbortController();let timer;try{if(query?.abortSignal)query=query.abortSignal(signal&&AbortSignal.any?AbortSignal.any([signal,controller.signal]):controller.signal);return await Promise.race([Promise.resolve(query),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('انتهت مهلة قراءة البيانات'));},ms);})]);}catch(error){return {data:null,error};}finally{clearTimeout(timer);}}
async function readPages(getQuery,signal){
  const rows=[];
  while(!signal?.aborted){
    const {data,error}=await timedRead(getQuery().range(rows.length,rows.length+499),15000,signal);
    if(error) return {data:null,error};
    if(!Array.isArray(data)) return {data:null,error:new Error("تعذّر تحميل السجل")};
    if(!data.length) return {data:rows,error:null};
    rows.push(...data);
  }
  return {data:null,error:new Error("أُلغيت قراءة البيانات")};
}
async function run(p, ok){ busy++; $("bar").classList.add("on"); lastSelf=Date.now();
  try{ const {error}=await p; if(error){toast("خطأ: "+error.message,"err");return false} if(ok)toast(ok,"ok"); return true }
  catch(e){toast("تعذّر تأكيد العملية. تحقق من الاتصال والبيانات قبل إعادة المحاولة.","err");return false}
  finally{ if(--busy<=0){ busy=0; $("bar").classList.remove("on") } } }

/* ===== نوافذ الحوار (بديل confirm/prompt) ===== */
function dlgShell(inner){ const d=document.createElement("div"); d.className="dlg"; d.innerHTML=`<div>${inner}</div>`; document.body.appendChild(d); return d }
function dismissDialog(d){ globalThis.AdminMotion?.retire(d); d.remove(); globalThis.AdminMotion?.sync(); }
function askc(msg,o={}){
  return new Promise(res=>{
    const col=o.cls==="r"?"#ef4444":"#16a34a";
    const d=dlgShell(`<div class="di" style="--dc:${col}">${ic(o.cls==="r"?"alert":"checkc")}</div><h3>${o.title||"تأكيد"}</h3><div class="bd2">${msg}</div><div class="btns"><button class="b ${o.cls||"g"}" id="dk">${o.ok||"تأكيد"}</button><button class="b o" id="dc">${o.cancel||"إلغاء"}</button></div>`);
    const done=v=>{if(!d.isConnected)return;dismissDialog(d);res(v)}; d.querySelector("#dk").onclick=()=>done(true); d.querySelector("#dc").onclick=()=>done(false); d.onclick=e=>{if(e.target===d)done(false)};
  });
}
function ask3(msg,o){ // true / false / null
  return new Promise(res=>{
    const d=dlgShell(`<div class="di" style="--dc:#0f766e">${ic("box")}</div><h3>${o.title}</h3><div class="bd2">${msg}</div><div class="btns"><button class="b g" id="d1">${o.yes}</button><button class="b r" id="d2">${o.no}</button><button class="b o" id="d3">إلغاء</button></div>`);
    const done=v=>{if(!d.isConnected)return;dismissDialog(d);res(v)}; d.querySelector("#d1").onclick=()=>done(true); d.querySelector("#d2").onclick=()=>done(false); d.querySelector("#d3").onclick=()=>done(null);
  });
}
function askf(title,fields,ok="حفظ",o={}){
  return new Promise(res=>{
    const d=dlgShell(`<h3>${esc(title)}</h3>${o.msg?`<div class="bd2">${o.msg}</div>`:""}<div class="frm">${fields.map((f,i)=>`<div class="f"><label>${f.l}</label>${f.area?`<textarea id="ff${i}" rows="3" placeholder="${esc(f.ph||"")}">${esc(f.v??"")}</textarea>`:`<input id="ff${i}" type="${f.t||"text"}" ${f.t==="number"?'step="0.01" inputmode="decimal"':""} ${f.dir?`dir="${f.dir}"`:""} placeholder="${esc(f.ph||"")}" value="${esc(f.v??"")}">`}</div>`).join("")}</div>
      <div class="btns"><button class="b ${o.cls||""}" id="dk">${ok}</button><button class="b o" id="dc">إلغاء</button></div>`);
    const done=v=>{if(!d.isConnected)return;dismissDialog(d);res(v)};
    d.querySelector("#dk").onclick=()=>done(Object.fromEntries(fields.map((f,i)=>[f.k,d.querySelector("#ff"+i).value])));
    d.querySelector("#dc").onclick=()=>done(null); d.onclick=e=>{if(e.target===d)done(null)};
    const first=d.querySelector("input,textarea"); first&&setTimeout(()=>first.focus(),50);
  });
}

const BASE_GOVS=["دمشق","ريف دمشق","حلب","حمص","حماة","اللاذقية","طرطوس","إدلب","درعا","السويداء","القنيطرة","دير الزور","الرقة","الحسكة"];
let GOVS=[...BASE_GOVS];
const govOptions=(sel,empty)=>`<option value="">${empty}</option>`+[...new Set([...GOVS,...(sel?[sel]:[])])].map(g=>`<option ${g===sel?"selected":""}>${esc(g)}</option>`).join("");
const whCaps=w=>D.captains.filter(c=>c.warehouse_id===w.id);
const whCapNames=w=>{const n=whCaps(w).map(c=>esc(c.name)); return n.length?n.join("، "):""};
const checks=(cls,items,sel)=>`<div class="chk">${items.map(([v,l])=>`<label><input type="checkbox" class="${cls}" value="${esc(v)}" ${sel.includes(v)?"checked":""}> ${esc(l)}</label>`).join("")}</div>`;
const govChecks=sel=>checks("gvc",[...new Set([...GOVS,...sel])].map(g=>[g,g]),sel);
const capChecks=(sel)=>checks("wcc",D.captains.filter(c=>c.active||sel.includes(c.id)).map(c=>{const w=D.warehouses.find(x=>x.id===c.warehouse_id);return [c.id,c.name+(w&&!sel.includes(c.id)?" (حالياً: "+w.name+")":"")]}),sel);
let ACC={role:"none",perms:[]};
const can=p=>ACC.role==="full"||(ACC.perms||[]).includes(p);
let D = {products:[], captains:[], warehouses:[], stock:[], orders:[], balances:[], payments:[], invoices:[], movements:[], admins:[], settings:{}, stats:null, ev:{}};
let tab = "home", orderFilter = "all", orderQuery = "";

function hideSplash(){ $("splash").classList.add("off") }
function showLogin(){ if(globalThis.AdminConsoleWork){AdminConsoleWork.login();return;} notificationCenter.reset(); $("app").style.display="none"; $("login").style.display="flex"; if(sessionStorage.getItem('delivery-admin-account-ready')==='1'){sessionStorage.removeItem('delivery-admin-account-ready');$('admin-account-ready').hidden=false;$('admin-account-ready').textContent='حُفظت كلمة المرور. سجّل دخولك بالبريد وكلمة المرور الجديدة.';} hideSplash() }
function requestAdminEmailReset(){DeliveryAdminEmail.open({auth:sb.auth,email:ME||$('em').value.trim()});}
$('admin-forgot-password').onclick=requestAdminEmailReset;
function offlineLogin(){ME="";ACC={role:"none",perms:[]};D={products:[],captains:[],warehouses:[],stock:[],orders:[],balances:[],payments:[],invoices:[],movements:[],admins:[],settings:{},stats:null,ev:{},marketers:[],mbal:[],mpay:[],prof:{},notifs:[],carriers:[],prs:[],pr:{}};PDATA=null;SDATA=null;CUS={rows:null,q:""};SHIPS=null;CPAYS=[];globalThis.AdminWorkspace?.reset();showLogin();$("main").innerHTML="";$("modal").style.display="none";document.querySelectorAll(".dlg").forEach(d=>d.remove());Promise.resolve(sb.removeAllChannels?.()).catch(()=>{});}
function boot(){ return offline.boot(onlineBoot); }
async function onlineBoot(){
  if(authGate.blocked){ authGate.clearSession(); showLogin(); return }
  const {data:{session}} = await offline.onlineSession(sb.auth);
  if(authGate.blocked){ showLogin(); return }
  if(!session){ await offline.invalidate(); showLogin(); return }
  if(!await offline.subscription.verify())return;
  ME = (session.user.email || "").toLowerCase();
  const {data:acc,error:accessError} = await sb.rpc("my_access");
  if(accessError)throw Object.assign(new Error(accessError.message),{code:offline.networkError({error:accessError})?"NETWORK":"ACCESS_DENIED"});
  if(authGate.blocked){ showLogin(); return }
  if(!acc || acc.role==="none"){ await offline.invalidate(); toast("هذا الحساب ليس إدارياً","err"); await sb.auth.signOut(); showLogin(); return }
  ACC=acc;
  await offline.attach(session,{access:ACC,email:ME});
  $("login").style.display="none"; $("app").style.display="block";
  if(ACC.role==="staff"){
    $("bell").style.display="none";
    if(!visTabs().some(([key])=>key!=="settings")){ toast("لا توجد صلاحيات مفعّلة لهذا الحساب","err"); await sb.auth.signOut(); showLogin(); return }
    if(await loadAll(true)===false)throw Error("core data unavailable"); if(authGate.blocked) return; renderNav(); go(globalThis.AdminConsoleWork?.entry(ACC)||visTabs()[0][0]); if(!globalThis.AdminConsoleWork)appRefresh.restoreView(); hideSplash(); checkUpdate(); return }
  if(await loadAll(true)===false)throw Error("core data unavailable"); if(authGate.blocked) return; renderNav(); go(globalThis.AdminConsoleWork?.entry(ACC)||"home"); if(!globalThis.AdminConsoleWork)appRefresh.restoreView(); hideSplash(); startLive(); initNotifUI(); ensurePush(); checkUpdate(); openPushTarget();
}
async function login(){
  const b=$("lbtn"), em=$("em").value.trim(), pw=$("pw").value; if(!em||!pw) return toast("اكتب البريد وكلمة المرور","err");
  b.disabled=true; b.classList.add("load");
  if(authGate.blocked) authGate.beginLogin();
  const {error} = await sb.auth.signInWithPassword({email:em, password:pw});
  b.disabled=false; b.classList.remove("load");
  if(error) return toast("فشل الدخول: تحقق من البيانات","err");
  authGate.completeLogin();
  $("splash").classList.remove("off"); boot();
}
async function logout(){
  if(authGate.exiting || !await askc("هل تريد الخروج من حسابك؟",{title:"تسجيل الخروج",ok:"نعم، خروج",cls:"r"})) return;
  await authGate.logout({auth:sb.auth,detach:()=>dropPush(),reload:()=>location.reload(),lock:()=>{
    void offline.invalidate();
    ME=""; ACC={role:"none",perms:[]}; showLogin(); $("main").innerHTML="";
    globalThis.AdminWorkspace?.reset(); D={products:[],captains:[],warehouses:[],stock:[],orders:[],balances:[],payments:[],invoices:[],movements:[],admins:[],settings:{},stats:null,ev:{},marketers:[],mbal:[],mpay:[],prof:{},notifs:[],carriers:[],prs:[],pr:{}}; PDATA=null;SDATA=null;CUS={rows:null,q:""};SHIPS=null;CPAYS=[];
    $("modal").style.display="none"; document.querySelectorAll(".dlg").forEach(d=>d.remove());
    $("em").value=""; $("pw").value=""; $("lbtn").disabled=true;
    Promise.resolve(sb.removeAllChannels?.()).catch(()=>{});
  }});
}

let firstLoad=true, ALOAD=0, INITIAL_LOAD_FAILED=false;
async function loadStaff(initial,{signal}={}){
  const seq=++ALOAD,who=ME;
  const [lk,od,st]=await Promise.all([ can("create_orders")?sb.rpc("staff_lookups"):Promise.resolve({data:null}),
    can("view_orders")?sb.rpc("working_orders",{p_history_limit:200}):Promise.resolve({data:[]}),
    sb.from("settings").select("*") ].map(x=>signal&&x.abortSignal?x.abortSignal(signal):x));
  if(signal?.aborted||seq!==ALOAD||who!==ME||authGate.blocked)return false;
  if([lk,od,st].some(x=>x.error)){if(!initial)throw new Error('تعذّر تحميل البيانات');toast('تعذّر تحميل البيانات. حاول مجددًا.','err');return false;}
  [lk,od].forEach(x=>x.error&&toast("خطأ تحميل: "+x.error.message));
  const L=lk.data||{}; D.products=L.products||[]; D.captains=L.captains||[]; D.marketers=L.marketers||[]; D.warehouses=L.warehouses||[]; D.orders=od.data||[];
  D.settings=Object.fromEntries((st.data||[]).map(x=>[x.key,x.value])); CUR=D.settings.currency||"";
  const biz=D.settings.business_name||"إدارة كباتن التوصيل"; $("hn").textContent=biz; document.title=biz;
  await offline.checkpoint(D);return true;
}
async function loadAll(initial,{signal}={}){
  if(ACC.role==="staff") return loadStaff(initial,{signal});
  const seq=++ALOAD,who=ME;
  const q = [
    sb.rpc("admin_products"),
    sb.from("captains").select("*").order("name"),
    sb.from("warehouses").select("*").order("name"),
    readPages(()=>sb.from("stock").select("*").order("warehouse_id").order("product_id"),signal),
    sb.rpc("working_orders",{p_history_limit:300}),
    sb.from("captain_balances").select("*"),
    sb.from("captain_payments").select("*").order("created_at",{ascending:false}).limit(2000),
    sb.from("stock_invoices").select("*, stock_invoice_items(qty, products(name))").order("created_at",{ascending:false}).limit(50),
    sb.from("stock_movements").select("*, products(name)").order("created_at",{ascending:false}).limit(100),
    sb.from("admins").select("email,name,perms").order("email"),
    sb.from("settings").select("*"),
    sb.rpc("dashboard_stats"),
    sb.from("order_events").select("*").order("created_at",{ascending:false}).limit(1000),
    sb.from("price_requests").select("*").order("created_at",{ascending:false}).limit(300),
    sb.from("marketers").select("*").order("name"),
    sb.from("marketer_balances").select("*"),
    sb.from("marketer_payments").select("*").order("created_at",{ascending:false}).limit(2000),
    sb.from("order_profits").select("order_id,marketer_id,capital,profit").limit(2000),
    sb.from("notifications").select("*").order("created_at",{ascending:false}).limit(150),
    sb.from("carriers").select("*").order("name"),
    ...(globalThis.AdminConsoleWork?[readPages(()=>sb.from("delivery_provinces").select("id,name,active").order("id"),signal)]:[]),
  ];
  const r = await Promise.all(q.map(x=>signal&&x.abortSignal?x.abortSignal(signal):x));
  if(signal?.aborted||seq!==ALOAD||who!==ME||authGate.blocked)return false;
  if(r.some(x=>x.error)){if(initial)INITIAL_LOAD_FAILED=true;if(!initial)throw new Error('تعذّر تحميل البيانات');toast('تعذّر تحميل البيانات. حاول مجددًا.','err');return false;}
  r.forEach(x => x.error && toast("خطأ تحميل: "+x.error.message));
  if(r[20])GOVS=r[20].data.length?r[20].data.filter(p=>p.active).map(p=>p.name):[...BASE_GOVS];
  INITIAL_LOAD_FAILED=false; globalThis.AdminWorkspace?.observeOrders(D.orders,r[4].data||[]);
  [D.products,D.captains,D.warehouses,D.stock,D.orders,D.balances,D.payments,D.invoices,D.movements,D.admins] = r.slice(0,10).map(x => x.data || []);
  D.warehouses.sort((a,b)=>(b.is_main?1:0)-(a.is_main?1:0)||a.name.localeCompare(b.name,"ar"));
  D.settings = Object.fromEntries((r[10].data || []).map(x => [x.key, x.value]));
  D.stats = r[11].data || null;
  D.ev = {}; (r[12].data || []).reverse().forEach(e => (D.ev[e.order_id] = D.ev[e.order_id] || []).push(e));
  D.marketers=r[14].data||[]; D.mbal=r[15].data||[]; D.mpay=r[16].data||[]; D.prof={}; (r[17].data||[]).forEach(x=>D.prof[x.order_id]=x);
  D.prs = r[13].data || []; D.pr = {}; D.prs.forEach(x => (D.pr[x.order_id] = D.pr[x.order_id] || []).push(x));
  CUR = D.settings.currency || "";
  const biz = D.settings.business_name || "إدارة كباتن التوصيل";
  $("hn").textContent = biz; document.title = biz;
  D.carriers=r[19].data||[]; D.notifs=r[18].data||[]; try{ detectNotifs() }catch(e){ console.warn(e) }
  await offline.checkpoint(D);return true;
}
const mname = id => (D.marketers.find(m=>m.id===id)||{}).name || "—";
const cname = id => (D.captains.find(c=>c.id===id)||{}).name || "—";
const pname = id => (D.products.find(p=>p.id===id)||{}).name || "—";
const wname = id => (D.warehouses.find(w=>w.id===id)||{}).name || "—";

const TABS = [["home","الرئيسية","home"],["foundation","إدارة NatureCare","sparkle"],["orders","طلبات التوصيل","box"],["ship","طلبات الشحن","box"],["carriers","شركات الشحن","store"],["new","طلب جديد","plus"],["stock","المخزون","store"],["customers","العملاء","users"],["stats","إحصائيات عامة","wallet"],["profit","الربحية","wallet"],["captains","الكباتن والمستحقات","users"],["warehouses","المستودعات","store"],["marketers","المسوّقات","users"],["products","المنتجات","tag"],["subscription","إدارة الاشتراك","wallet"],["settings","الإعدادات","gear"]];
const visTabs=()=>ACC.role==="staff"?TABS.filter(t=>t[0]==="settings"||(t[0]==="new"&&can("create_orders"))||(t[0]==="orders"&&can("view_orders"))):TABS;
const MAIN_TABS=["home","orders","new","ship"];
const pendingPR=()=>(D.prs||[]).filter(x=>x.status==="pending").length;
function renderNav(){
  if(globalThis.AdminConsoleWork){
    document.body.classList.toggle('admin-phone',AdminWorkspace.mobile());
    return AdminConsoleWork.navigation(tab,ACC,ME,offline.ownerId);
  }
  const n=pendingPR(), bdg=k=>k==="home"&&n?`<i class="bd">${n}</i>`:"";
  $("side").innerHTML=visTabs().map(([k,l,i])=>`<button class="${tab===k?"on":""}" onclick="go('${k}')">${ic(i)}<span>${l}</span>${bdg(k)}</button>`).join("");
  if(globalThis.AdminMobile?.navigation())return;
  const m=visTabs().filter(t=>MAIN_TABS.includes(t[0])).sort((x,y)=>MAIN_TABS.indexOf(x[0])-MAIN_TABS.indexOf(y[0])).map(([k,l,i])=>k==="new"
    ?`<button class="fab ${tab===k?"on":""}" onclick="go('new',{origin:AdminMotion.anchor(this)})" aria-label="${l}"><span class="pl">${ic("plus")}</span></button>`
    :`<button class="${tab===k?"on":""}" onclick="go('${k}')">${ic(i)}<span>${l}</span>${bdg(k)}</button>`).join("");
  const moreOpen=AdminWorkspace.isMoreOpen();
  $("bnr").innerHTML=m+`<button type="button" id="admin-more-toggle" aria-controls="admin-more-panel" class="${moreOpen||!MAIN_TABS.includes(tab)?"on":""}" aria-haspopup="dialog" aria-expanded="${moreOpen}" onclick="openMore(AdminMotion.anchor(this))">${ic("menu")}<span>المزيد</span></button>`;
}
function openMore(origin){ return AdminWorkspace.more(origin); }
function go(k,options={}){
  if(k!==tab&&globalThis.AdminFoundation?.needsGuard())return AdminFoundation.guard(()=>go(k,options));
  if(k==="foundation"&&globalThis.AdminConsoleWork&&ACC.role==="full"){location.assign('/console#catalogue');return;}
  if(k==="notifs")return notificationCenter.open();
  if(k==="new"&&offline.denied())return toast(offline.error().error.message,"err");
  if(globalThis.AdminWorkspace?.needsGuard())return AdminWorkspace.confirmLeave(()=>go(k,options));
  if(!visTabs().some(t=>t[0]===k))return;
  if(AdminWorkspace.isMoreOpen())closeStatus({fade:options.fromMore});
  if(k==="settings")SSEC=null;
  if(k==="marketers"){MSV="list";MF={q:"",f:"all",g:""};}
  if(k==="products")PSV="list";
  if(k==="captains"||k==="warehouses")CV="list";
  if(k==="stock")SV={v:"list",wh:null};
  tab=k;
  renderNav();
  if(options.fromMore)document.body.classList.remove("anim");
  else if(!AdminWorkspace.mobile())document.body.classList.add("anim");
  const result=render();
  if(k==="new"&&options.orderMode==="shipping")setNom("shipping");
  scrollTo({top:0,behavior:"instant"});
  AdminWorkspace.afterNavigation(k,options);
  setTimeout(()=>document.body.classList.remove("anim"),700);
  return result;
}
async function refresh(){ return appRefresh.refresh({force:true,reason:'mutation'}); }
async function manualRefresh(){ if(offline.readonly)return offline.retry(); return appRefresh.manual(); }
/* ===== الإشعارات ===== */
let actx;
function beep(){ try{ actx=actx||new (window.AudioContext||window.webkitAudioContext)(); const t=actx.currentTime;
  [[880,0],[1175,.16]].forEach(([f,d])=>{ const o=actx.createOscillator(),g=actx.createGain(); o.connect(g); g.connect(actx.destination); o.type="sine"; o.frequency.value=f;
    g.gain.setValueAtTime(.0001,t+d); g.gain.exponentialRampToValueAtTime(.3,t+d+.02); g.gain.exponentialRampToValueAtTime(.0001,t+d+.3); o.start(t+d); o.stop(t+d+.32) }) }catch(e){} }
async function notify(title, body, tag){
  toast(title+(body?" — "+body:""),"bell"); beep(); try{ navigator.vibrate&&navigator.vibrate([200,100,200]) }catch(e){}
  if(pushClient.native?.expected) return;
  if(document.hidden && "Notification" in window && Notification.permission==="granted"){
    const opt={body,tag,icon:"/icons/admin-192.png",badge:"/icons/admin-192.png",dir:"rtl",lang:"ar",renotify:true,vibrate:[200,100,200],data:{url:"/admin.html"}};
    try{ const reg=await pushClient.registration(); await reg.showNotification(title,opt) }catch(e){ console.warn("notification display",e) } }
}
const NME=()=>ME;
async function openPushTarget(){
  const params=new URLSearchParams(location.search), id=params.get("order"), incoming=params.get("notification")==="1";
  if(!incoming) return;
  params.delete("notification"); params.delete("order"); history.replaceState(null,"",location.pathname+(params.size?"?"+params:"")+location.hash);
  if(!id||!/^[0-9a-f-]{36}$/i.test(id))return notificationCenter.open();
  let o=D.orders.find(x=>x.id===id);
  if(!o){ const {data,error}=await sb.from("orders").select("*, order_items(id, qty, unit_price, list_price, products(name))").eq("id",id).maybeSingle(); if(error||!data){ toast(offline.readonly?"هذا الطلب غير محفوظ على الجهاز. افتحه عند عودة الاتصال.":"هذا الطلب غير متاح لحسابك الحالي","err"); return } o=data; D.orders.push(o) }
  if(o.fulfillment==="shipping") await openShip(id); else openOrder(id);
}
function detectNotifs(){
  const key="nseen_"+NME(); let S; try{ S=JSON.parse(localStorage.getItem(key)||"null") }catch(e){ S=null }
  const ids=(D.notifs||[]).map(n=>n.id);
  if(globalThis.AdminWorkspace?.full()){
    if(S)AdminWorkspace.announce(D.notifs.filter(n=>!S.includes(n.id)&&notificationCenter.unread(n)));
    try{localStorage.setItem(key,JSON.stringify(ids.slice(0,150)))}catch(e){} initNotifUI();return;
  }
  if(S&&!notificationCenter.isOpen){ const fresh=D.notifs.filter(n=>!S.includes(n.id)&&notificationCenter.unread(n)).slice(0,4).reverse();
    fresh.forEach((n,i)=>setTimeout(()=>notify(n.title,String(n.body||"").split("\n").slice(0,2).join(" · "),"n"+n.id),i*900)) }
  try{ localStorage.setItem(key,JSON.stringify(ids.slice(0,150))) }catch(e){}
  initNotifUI();
}
const pushClient=new DeliveryPush({
  scope:"/admin", keyUrl:SUPABASE_URL+DELIVERY_CONFIG.functionsPath+"/send-push", apiKey:SUPABASE_KEY,
  save:args=>sb.rpc("save_admin_push_subscription",args), remove:args=>sb.rpc("remove_push_subscription",args), session:()=>authGate.blocked?Promise.resolve({data:{session:null}}):sb.auth.getSession()
});
globalThis.addEventListener?.("delivery-native-ready",async()=>{ if(!authGate.blocked&&(offline.readonly||navigator.onLine===false)){initNotifUI();return;} if(authGate.blocked){ pushClient.native.unbind().catch(()=>{}); initNotifUI(); return } const {data}=await sb.auth.getSession(); if(data.session && !authGate.blocked) ensurePush(); else pushClient.native.unbind().catch(e=>console.warn("native logout",e)); initNotifUI() });
function notifState(){ return pushClient.permission }
const notificationCenter=new DeliveryNotifications({
  owner:()=>!authGate.blocked&&!offline.subscription.locked&&ACC.role==="full"?NME():"",
  records:()=>D.notifs||[],
  canWrite:()=>!offline.denied(),
  write:ids=>sb.rpc("mark_notifications_read",{p_ids:ids}),
  openOrder:id=>AdminWorkspace.openAnyOrder(id),
  canEnablePush:()=>notifState()!=="na",
  pushEnabled:()=>pushClient.enabled,
  enablePush:()=>bellClick({panel:true}),
  icon:ic,
  escape:esc
});
function initNotifUI(){ notificationCenter.sync(); }
async function bellClick({panel=false}={}){
  const s=notifState();
  if(s==="na"||(s==="denied"&&!pushClient.native?.expected)){
    if(!panel)toast(s==="na"?"المتصفح لا يدعم الإشعارات":"الإشعارات محظورة. فعّلها من إعدادات الموقع/التطبيق","err");
    return false;
  }
  try{
    if(s!=="granted"&&await pushClient.requestPermission()!=="granted"){
      initNotifUI();
      if(!panel)toast("لم يُمنح إذن الإشعارات. فعّله من إعدادات التطبيق ثم حاول مجددًا.","err");
      return false;
    }
    if(!await ensurePush({strict:true}))return false;
    beep();
    if(!panel){ toast("الإشعارات مفعّلة — ستصلك تحديثات الكباتن وطلبات تعديل الأسعار","ok"); render(); }
    return true;
  }catch(e){
    initNotifUI();
    if(!panel){
      toast("تعذّر تفعيل الإشعارات. تحقّق من الاتصال وإذن الإشعارات ثم حاول مجددًا.","err");
    }
    return false;
  }
}

async function ensurePush({strict=false}={}){
  if(offline.denied())return false;
  try{
    if(authGate.blocked){ if(strict) throw new Error("سجّل الدخول أولاً"); return false }
    if(!(!!ME && ACC.role==="full")) { if(strict) throw new Error("سجّل الدخول أولاً"); return false }
    if(strict && pushClient.native?.expected && !pushClient.native.port) throw new Error(pushClient.native.channelError());
    if(pushClient.native?.expected) await pushClient.native.ready();
    if(authGate.blocked){ if(strict) throw new Error("سجّل الدخول أولاً"); return false }
    if(notifState()!=="granted" && !strict) return false;
    await pushClient.subscribe(); return true;
  }catch(e){ if(strict) throw e; console.warn("push",e); return false }
  finally{ initNotifUI(); if(pushClient.enabled){ $("push-banner")?.remove() } }
}
async function dropPush(){ await pushClient.unsubscribe() }
/* كشف التغييرات: طلبات تعديل السعر، حالات الطلبات من الكباتن، ملاحظات الكباتن */
function detectAdmin(){
  if(globalThis.AdminWorkspace?.full())return;
  const key="adm_seen_"+ME; let S; try{ S=JSON.parse(localStorage.getItem(key)||"null") }catch(e){ S=null }
  const cur={o:{},r:D.prs.map(x=>x.id)}; D.orders.forEach(o=>cur.o[o.id]={s:o.status,n:o.captain_note||""});
  if(S){
    const quiet=Date.now()-lastSelf<5000, msgs=[];
    D.prs.filter(x=>x.status==="pending"&&!S.r.includes(x.id)).forEach(x=>{ const o=D.orders.find(z=>z.id===x.order_id)||{};
      msgs.push(["طلب تعديل سعر — "+cname(x.captain_id),"طلب #"+(o.order_no||"")+": "+moneyText(x.old_total)+" ← "+moneyText(x.new_total),"q"+x.id]) });
    D.orders.forEach(o=>{ const b=S.o[o.id]; if(!b||quiet) return;
      if(o.status!==b.s) msgs.push([o.status==="delivered"?"تم تسليم طلب":"تحديث حالة طلب","#"+o.order_no+" — "+cname(o.captain_id)+": "+ST[o.status],"a"+o.id]);
      else if(o.captain_note&&o.captain_note!==b.n) msgs.push(["ملاحظة من "+cname(o.captain_id)+" — طلب #"+o.order_no,o.captain_note,"c"+o.id]) });
    msgs.slice(0,4).forEach((m,i)=>setTimeout(()=>notify(m[0],m[1],m[2]),i*900));
  }
  try{ localStorage.setItem(key,JSON.stringify(cur)) }catch(e){}
}
let rt, deb;
function idle(){ return $("modal").style.display!=="flex"&&!document.querySelector(".dlg")&&!(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) }
async function autoRefresh(){ return appRefresh.refresh({reason:'live'}); }
function startLive(){
  if(rt){Promise.resolve(sb.removeChannel?.(rt)).catch(()=>{});rt=null;}
  const kick=()=>{ clearTimeout(deb); deb=setTimeout(autoRefresh,600) };
  try{ rt=sb.channel("adm-live").on("postgres_changes",{event:"*",schema:"public",table:"orders"},kick)
      .on("postgres_changes",{event:"*",schema:"public",table:"captain_payments"},kick)
      .on("postgres_changes",{event:"*",schema:"public",table:"price_requests"},kick).on("postgres_changes",{event:"INSERT",schema:"public",table:"notifications"},payload=>{globalThis.AdminWorkspace?.realtimeNotification(payload.new);kick();}).subscribe() }catch(e){}
}
function checkUpdate(){ return appRefresh.checkUpdate(); }
function applyUpdate(){ return appRefresh.applyUpdate(true); }


function render(){ if(tab==="foundation"&&ACC.role==="full")return AdminFoundation.enter(); if(globalThis.AdminWorkspace?.dispatch())return; if(ACC.role==="staff") return ({orders:vMyOrders,new:vNew,settings:vSettings})[tab]?.(); return ({home:vHome,stats:vStats,profit:vProfit,customers:vCustomers,subscription:()=>AdminSubscription.render(),settings:vSettings,orders:vOrders,ship:vShip,carriers:vCarriers,new:vNew,stock:vStock,captains:vCaptains,warehouses:vWarehouses,products:vProducts,marketers:vMarketers})[tab]?.() }
const mkOptions=(sel,empty)=>`<option value="">${empty}</option>`+D.marketers.filter(m=>m.active||m.id===sel).map(m=>`<option value="${m.id}" ${m.id===sel?"selected":""}>${esc(m.name)}${m.governorate?" — "+esc(m.governorate):""}</option>`).join("");
const capOptions = (sel,empty) => (empty?`<option value="">${empty}</option>`:"") + D.captains.filter(c=>c.active).map(c=>`<option value="${c.id}" ${c.id===sel?"selected":""}>${esc(c.name)}</option>`).join("");

/* ================= المنتجات ================= */
let PSV="list";
function vProducts(){
  if(globalThis.AdminWorkspace?.full()&&PSV==='list')return AdminWorkspace.products();
  if(PSV==="add"){
    $("main").innerHTML=`<button class="b s o" style="margin-bottom:10px" onclick="PSV='list';vProducts();scrollTo({top:0})">→ رجوع للمنتجات</button>
  <div class="card"><h2>إضافة منتج</h2><p class="mut" style="margin:0 0 8px"><b>رأس مال المسوّقة</b>: ما تدفعه المسوّقة للإدارة، وأي زيادة عليه عند البيع تُضاف لرصيدها.<br><b>رأس مال التاجر</b>: تكلفة المنتج الحقيقية عليك. الفرق بينهما هو ربح الإدارة.</p>
    <div class="row"><input id="pn" placeholder="اسم المنتج"><input id="pp" type="number" min="0" step="0.01" placeholder="رأس مال المسوّقة (ل.س)" aria-label="رأس مال المسوّقة بالليرة السورية"><input id="pc" type="number" min="0" step="0.01" placeholder="رأس مال التاجر (التكلفة)"></div>
    <div class="setf"><label for="pusd">سعر المنتج بالدولار (اختياري)</label><input id="pusd" type="number" min="0" step="0.01" inputmode="decimal"><small>${cataloguePricingHint()}</small></div>
    <button class="b" onclick="addProduct()">إضافة</button></div>`; return }
  $("main").innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2 style="margin:0">المنتجات (${D.products.length})</h2><button class="b s" onclick="PSV='add';vProducts();scrollTo({top:0})">＋ إضافة منتج</button></div>
  ${D.products.length?D.products.map(p=>`<div class="card" style="display:flex;align-items:center;gap:12px;padding:12px 14px;${p.active?"":"opacity:.5"}">
    <div style="flex:1;min-width:0"><b>${esc(p.name)}</b><div class="mut" style="font-size:13px">للمسوّقة: <b>${money(p.price)}</b> · للتاجر: <b>${money(p.cost||0)}</b> · هامش الإدارة: <b class="${Number(p.price)-Number(p.cost||0)>0?"up":"dn"}">${money(Number(p.price)-Number(p.cost||0))}</b>${Number(p.cost||0)===0?' <span style="color:#b45309">⚠ بلا رأس مال تاجر</span>':""}${p.active?"":" · موقوف"}</div>${p.price_usd==null?"":`<small class="mut">سعر المنتج بالدولار <b>${usdProductPrice(p.price_usd)}</b></small>`}</div>
    <button class="b s o" onclick="editProduct('${p.id}')">تعديل</button>
    <button class="b s o" onclick="toggleProduct('${p.id}',${!p.active})">${p.active?"إيقاف":"تفعيل"}</button></div>`).join(""):`<div class="card mut" style="text-align:center">لا توجد منتجات بعد. اضغط "إضافة منتج".</div>`}`;
}
const usdProductPrice = n => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(n));
function cataloguePricingHint(){
  const rate=D.settings.usd_exchange_rate;
  return rate
    ? `سعر الصرف الحالي ${money(rate)} لكل دولار. عند إدخال سعر بالدولار يحسب النظام سعر الليرة تلقائيًا.`
    : "لتسعير المنتج بالدولار، حدّد سعر الصرف من الإعدادات أولًا. يمكنك حفظ سعر بالليرة مباشرة.";
}
async function saveCatalogProduct(id,name,priceInput,costInput,usdInput){
  const usd=usdInput===""?null:Number(usdInput), cost=Number(costInput||0);
  const price=usd===null&&priceInput!==""?Number(priceInput):null;
  if(!name||!Number.isFinite(cost)||cost<0
    ||(usd===null?price===null||!Number.isFinite(price)||price<0:!Number.isFinite(usd)||usd<0))
    return toast("راجع اسم المنتج والأسعار المدخلة","err"), false;
  if(usd!==null&&!D.settings.usd_exchange_rate)
    return toast("حدّد سعر صرف الدولار من الإعدادات أولًا","err"), false;
  return run(sb.rpc("save_catalog_product",{p_id:id,p_name:name,p_price:price,p_cost:cost,p_price_usd:usd}),id?"تم الحفظ":"تمت الإضافة");
}
async function addProduct(){
  if(await saveCatalogProduct(null,$("pn").value.trim(),$("pp").value,$("pc").value,$("pusd").value)){
    PSV="list"; refresh();
  }
}
async function editProduct(id){
  const p=D.products.find(x=>x.id===id);
  if(!p) return;
  const f=await askf("تعديل المنتج",[
    {k:"name",l:"اسم المنتج",v:p.name},
    {k:"price",l:"رأس مال المسوّقة (ل.س)",t:"number",v:p.price},
    {k:"usd",l:"سعر المنتج بالدولار (اختياري)",t:"number",v:p.price_usd},
    {k:"cost",l:"رأس مال التاجر (التكلفة)",t:"number",v:p.cost||0}
  ],"حفظ",{msg:cataloguePricingHint()+" الطلبات المسجّلة تحتفظ بأسعارها."});
  if(f&&await saveCatalogProduct(id,f.name.trim(),f.price,f.cost,f.usd)) refresh();
}
async function toggleProduct(id,v){ if(await run(sb.from("products").update({active:v}).eq("id",id))) refresh() }


/* ================= المسوّقات ================= */
let MSV="list";
function vMarketers(){
  if(globalThis.AdminWorkspace?.full()&&MSV==='list')return AdminWorkspace.people('marketers');
  if(MSV==="add"){
    $("main").innerHTML=`<button class="b s o" style="margin-bottom:10px" onclick="MSV='list';vMarketers();scrollTo({top:0})">→ رجوع للمسوّقات</button>
    <div class="card"><h2>إضافة مسوّقة</h2>
      <div class="row"><input id="mn" placeholder="اسم المسوّقة"><input id="mg" placeholder="المحافظة"><input id="mph" placeholder="رقم الموبايل" dir="ltr" inputmode="tel"></div>
      <button class="b" onclick="addMarketer()">حفظ</button></div>`;
    return;
  }
  vMbal();
}
async function addMarketer(){
  const name=$("mn").value.trim(); if(!name) return toast("أدخل اسم المسوّقة");
  if(await run(sb.from("marketers").insert({name,governorate:$("mg").value.trim()||null,phone:$("mph").value.trim()||null}),"تمت إضافة المسوّقة")){ MSV="list"; refresh() }
}
async function editMarketer(id){
  const m=D.marketers.find(x=>x.id===id);
  const f=await askf("تعديل المسوّقة",[{k:"name",l:"الاسم",v:m.name},{k:"gov",l:"المحافظة",v:m.governorate||""},{k:"phone",l:"الموبايل",v:m.phone||"",dir:"ltr"}]); if(!f) return;
  if(!f.name.trim()) return toast("الاسم مطلوب","err");
  if(await run(sb.from("marketers").update({name:f.name.trim(),governorate:f.gov.trim()||null,phone:f.phone.trim()||null}).eq("id",id),"تم الحفظ")) refresh();
}
async function toggleMarketer(id,v){ if(await run(sb.from("marketers").update({active:v}).eq("id",id))) refresh() }

let MF={q:"",f:"all",g:""};
const mkRows=()=>{
  const q=MF.q.trim().toLowerCase();
  return D.mbal.filter(b=>{
    const m=D.marketers.find(x=>x.id===b.marketer_id)||{};
    if(MF.g&&m.governorate!==MF.g) return false;
    const bal=Number(b.balance), has=Number(b.earned)>0||Number(b.paid)>0||Number(b.delivered_count)>0;
    if(MF.f==="due"&&!(bal>0.004)) return false;
    if(MF.f==="settled"&&!(has&&Math.abs(bal)<0.005)) return false;
    if(MF.f==="pending"&&!(Number(b.pending)!==0)) return false;
    if(MF.f==="none"&&has) return false;
    if(q&&![b.name,m.governorate,m.phone].some(v=>String(v||"").toLowerCase().includes(q))) return false;
    return true;
  });
};
function mbList(){
  const rows=mkRows(), tot=rows.reduce((a,b)=>a+Number(b.balance),0);
  $("mblist").innerHTML=`<div class="mut" style="margin-bottom:8px">${rows.length} مسوّقة · مجموع المتبقي لهن: <b>${money(tot)}</b></div>`+(rows.length?rows.map(b=>{const m=D.marketers.find(x=>x.id===b.marketer_id)||{};return `<div class="card" style="box-shadow:none;border:1px solid var(--line,#e2ecec);margin:0 0 12px;${m.active===false?"opacity:.55":""}">
    <div class="row" style="justify-content:space-between;align-items:center;margin:0 0 6px"><b style="font-size:17px">${esc(b.name)}${m.governorate?` <span class="mut" style="font-weight:400">— ${esc(m.governorate)}</span>`:""}</b><span class="mut">${m.active===false?"موقوفة · ":""}${b.delivered_count} طلب مُسلَّم</span></div>
    ${m.phone?`<div class="mut" dir="ltr" style="text-align:end;margin:-2px 0 6px">${esc(m.phone)}</div>`:""}
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 6px"><div><div class="mut">الأرباح</div><b>${money(b.earned)}</b></div><div><div class="mut">المسدَّد</div><b>${money(b.paid)}</b></div><div><div class="mut">المتبقي لها</div><span class="big ${b.balance<0?"neg":""}">${money(b.balance)}</span></div></div>
    ${Number(b.pending)?`<div class="mut" style="margin-bottom:8px">أرباح بانتظار التسليم: ${money(b.pending)}</div>`:""}
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="b s" onclick="payMarketer('${b.marketer_id}')">تسديد دفعة</button><button class="b s o" onclick="mDetails('${b.marketer_id}')">التفاصيل</button><button class="b s o" onclick="editMarketer('${b.marketer_id}')">تعديل</button><button class="b s o" onclick="toggleMarketer('${b.marketer_id}',${m.active===false})">${m.active===false?"تفعيل":"إيقاف"}</button></div></div>`}).join(""):'<p class="mut">لا توجد نتائج مطابقة</p>');
}
function mbFilter(k,v){ MF[k]=v; if(k==="f") document.querySelectorAll("#mbchips .chip").forEach(c=>c.classList.toggle("on",c.dataset.k===v)); mbList() }
function vMbal(){
  const tot=D.mbal.reduce((a,b)=>({e:a.e+Number(b.earned),p:a.p+Number(b.paid),b:a.b+Number(b.balance)}),{e:0,p:0,b:0});
  const govs=[...new Set(D.marketers.map(m=>m.governorate).filter(Boolean))].sort((x,y)=>x.localeCompare(y,"ar"));
  const chips=[["all","الكل"],["due","لها رصيد"],["settled","مسدَّدة بالكامل"],["pending","أرباح بانتظار التسليم"],["none","بدون نشاط"]];
  $("main").innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin:0 0 8px"><h2 style="margin:0">المسوّقات (${D.marketers.length})</h2>
    <button class="b s" style="flex:0 0 auto" onclick="MSV='add';vMarketers();scrollTo({top:0})">+ إضافة مسوّقة</button></div>
   <div class="mut" style="margin-bottom:10px">مستحقات الكل: <b>${money(tot.b)}</b> · إجمالي الأرباح: ${money(tot.e)} · المسدَّد: ${money(tot.p)}</div>
   <div class="row"><input id="mbq" placeholder="بحث: اسم المسوّقة أو المحافظة أو الموبايل" value="${esc(MF.q)}" oninput="mbFilter('q',this.value)">
    <select onchange="mbFilter('g',this.value)"><option value="">كل المحافظات</option>${govs.map(g=>`<option ${MF.g===g?"selected":""}>${esc(g)}</option>`).join("")}</select></div>
   <div class="chips" id="mbchips">${chips.map(([k,l])=>`<button class="chip ${MF.f===k?"on":""}" data-k="${k}" onclick="mbFilter('f','${k}')">${l}</button>`).join("")}</div>
   <div id="mblist"></div>
   <p class="mut">الربح = سعر البيع − رأس المال، يُحتسب فقط للطلبات <b>المُسلَّمة</b>. المتبقي = الأرباح − الدفعات المسدَّدة لها.</p></div>`;
  mbList();
}
async function payMarketer(id){
  const m=D.marketers.find(x=>x.id===id), b=D.mbal.find(x=>x.marketer_id===id)||{};
  const f=await askf("تسديد دفعة للمسوّقة "+m.name,[{k:"a",l:"المبلغ (المتبقي لها "+money(b.balance||0)+")",t:"number",ph:"0"},{k:"n",l:"ملاحظة (اختياري)"}],"تسجيل الدفعة"); if(!f) return;
  const amount=parseFloat(f.a); if(isNaN(amount)||amount<=0) return toast("مبلغ غير صحيح","err");
  if(amount>Number(b.balance||0)+0.001 && !await askc("المبلغ أكبر من المتبقي لها ("+money(b.balance||0)+"). هل تريد المتابعة؟",{title:"تأكيد الدفعة",ok:"نعم، سجّل"})) return;
  if(await run(sb.from("marketer_payments").insert({marketer_id:id,amount,note:f.n.trim()||null}),"تم تسجيل الدفعة")) refresh();
}
function mDetails(id){
  if(globalThis.AdminWorkspace?.full())return AdminWorkspace.person('marketers',id,'payments');
  const m=D.marketers.find(x=>x.id===id), b=D.mbal.find(x=>x.marketer_id===id)||{};
  const ords=D.orders.filter(o=>o.marketer_id===id).sort((x,y)=>new Date(y.created_at)-new Date(x.created_at));
  const pays=D.mpay.filter(p=>p.marketer_id===id);
  $("modal").innerHTML=`<div class="sheet" style="max-width:720px"><div class="sh-h"><b>${esc(m.name)}${m.governorate?" — "+esc(m.governorate):""}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   <div class="mut" style="margin-bottom:8px">الأرباح: <b>${money(b.earned||0)}</b> · المسدَّد: <b>${money(b.paid||0)}</b> · المتبقي: <b>${money(b.balance||0)}</b></div>
   <h3 style="margin:8px 0 4px">طلباتها</h3>
   ${ords.length?`<div class="tw"><table><tr><th>#</th><th>الزبون</th><th>الحالة</th><th>رأس المال</th><th>سعر البيع</th><th>الربح</th></tr>
   ${ords.map(o=>{const p=D.prof[o.id]||{};return `<tr><td>${o.order_no}</td><td>${esc(o.customer_name)}</td><td>${orderStatus(o)}</td><td>${money(p.capital||0)}</td><td>${money(o.items_total)}</td><td class="${o.status==="delivered"?"up":"mut"}">${money(p.profit||0)}</td></tr>`}).join("")}</table></div>`:'<p class="mut">لا توجد طلبات</p>'}
   <h3 style="margin:12px 0 4px">الدفعات المسدَّدة (${pays.length})</h3>
   ${pays.length?`<table><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr>${pays.map(p=>`<tr><td>${dt(p.created_at)}</td><td style="font-weight:700">${money(p.amount)}</td><td>${esc(p.note)}</td><td><button class="b s r" onclick="delMPay('${p.id}','${id}')">حذف</button></td></tr>`).join("")}</table>`:'<p class="mut">لا توجد دفعات</p>'}
   <button class="b" style="width:100%;margin-top:12px" onclick="closeStatus();payMarketer('${id}')">＋ تسديد دفعة جديدة</button></div>`;
  $("modal").style.display="flex";
}
async function delMPay(pid,mid){ if(!await askc("سيزيد المتبقي للمسوّقة بقيمتها.",{title:"حذف الدفعة؟",ok:"حذف",cls:"r"})) return;
  if(await run(sb.from("marketer_payments").delete().eq("id",pid),"تم الحذف")){ await loadAll(); render(); mDetails(mid) } }

/* ================= الكباتن والمستودعات ================= */
let CV="list";
const backBtn=(w)=>`<button class="b s o" style="margin-bottom:10px" onclick="CV='list';${w}();scrollTo({top:0})">→ رجوع</button>`;
function vCaptains(){
  if(globalThis.AdminWorkspace?.full()&&CV==='list')return AdminWorkspace.people('captains');
  if(CV==="addc"){
    $("main").innerHTML = backBtn("vCaptains")+`<div class="card"><h2>إضافة كابتن توصيل</h2>
    <div class="row"><input id="cn" placeholder="الاسم"><input id="cph" placeholder="رقم الموبايل (هو اسم المستخدم للدخول)" dir="ltr" inputmode="tel">
      <input id="cf" type="number" min="0" step="0.01" placeholder="أجور التوصيل"></div>
    <div class="row"><input id="cpw" dir="ltr" placeholder="كلمة مرور الدخول (اختياري الآن، 8 أحرف على الأقل)"></div>
    <button class="b" onclick="addCaptain()">حفظ</button>
    <p class="mut">إذا كتبتَ رقم الموبايل وكلمة المرور يصبح الكابتن جاهزاً للدخول فوراً. يمكنك تغيير كلمة المرور لاحقاً من زر «كلمة المرور».</p></div>`;
    return;
  }
  const mode=D.settings.price_mode==="list"?"list":"actual";
  const bal=id=>D.balances.find(b=>b.captain_id===id)||{delivered_count:0,delivered_total:0,paid_total:0,balance:0};
  const totBal=D.captains.reduce((a,c)=>a+Number(bal(c.id).balance||0),0), totPaid=D.captains.reduce((a,c)=>a+Number(bal(c.id).paid_total||0),0), totDel=D.captains.reduce((a,c)=>a+Number(bal(c.id).delivered_total||0),0);
  $("main").innerHTML = `
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin:0 0 10px"><h2 style="margin:0">الكباتن والمستحقات</h2>
    <button class="b s" style="flex:0 0 auto" onclick="CV='addc';vCaptains();scrollTo({top:0})">+ إضافة كابتن</button></div>
    <div class="capsum"><div><small>إجمالي المطلوب</small><b>${money(totDel)}</b></div><div><small>إجمالي المستلَم</small><b>${money(totPaid)}</b></div><div class="rem"><small>المتبقي على الكباتن</small><b class="${totBal<0?"neg":""}">${money(totBal)}</b></div></div></div>
  ${D.captains.length?D.captains.map(c=>{const w=D.warehouses.find(w=>w.id===c.warehouse_id), b=bal(c.id), loginName=captainUsername(c);
    const openN=D.orders.filter(o=>o.captain_id===c.id&&["assigned","in_delivery","no_answer","closed","other"].includes(o.status)).length;
    return `<div class="card capc ${c.active?"":"off"}">
    <div class="caph"><div class="cav">${esc((c.name||"ك").trim().charAt(0))}</div>
      <div style="flex:1;min-width:0"><b style="font-size:17px">${esc(c.name)}</b>${c.active?"":' <span class="tag cancelled">موقوف</span>'}
        <div class="mut" dir="ltr" style="text-align:right;font-size:13px">${esc(c.phone)||"—"}</div></div>
      <div style="text-align:end"><span class="tag ${w?"assigned":"cancelled"}">${w?"🏬 "+esc(w.name):"غير مرتبط بمستودع"}</span>${openN?`<div class="mut" style="font-size:12px;margin-top:4px">${openN} طلب مفتوح</div>`:""}</div></div>
    <div class="capst"><div><small>طلبات مسلَّمة</small><b>${b.delivered_count}</b></div><div><small>المطلوب منه</small><b>${money(b.delivered_total)}</b></div><div><small>المستلَم</small><b>${money(b.paid_total)}</b></div><div class="rem"><small>المتبقي</small><b class="${b.balance<0?"neg":""}">${money(b.balance)}</b></div></div>
    <div class="capb"><button class="b" onclick="addPayment('${c.id}')">💵 استلام دفعة</button><button class="b o" onclick="statement('${c.id}')">📄 كشف حساب</button><button class="b o" onclick="showPayments('${c.id}')">🧾 الدفعات</button><button class="b o" onclick="priceDiffs('${c.id}')">± فروقات الأسعار</button></div>
    <details class="capm"><summary>⚙ إدارة الكابتن</summary>
      <div class="dr"><span class="dl">اسم الدخول</span><span class="dv2" dir="ltr">${esc(loginName)||"—"}</span></div>
      <div class="dr"><span class="dl">أجور التوصيل لكل طلب</span><span class="dv2">${money(c.delivery_fee)}</span></div>
      <div class="capb"><button class="b s o" onclick="editCaptain('${c.id}')">✏️ تعديل البيانات</button><button class="b s o" onclick="setFee('${c.id}')">أجور التوصيل</button><button class="b s" onclick="setCapPw('${c.id}')">🔑 كلمة المرور</button><button class="b s ${c.active?"r":"g"}" onclick="toggleCaptain('${c.id}',${!c.active})">${c.active?"إيقاف":"تفعيل"}</button></div>
    </details></div>`}).join(""):'<div class="card mut" style="text-align:center">لا يوجد كباتن بعد</div>'}
  <p class="mut" style="padding:0 6px">${mode==="list"?"نمط الحساب: الكابتن يسلّمك <b>السعر المثبت</b>؛ الزيادة عن المثبت له والنقص عليه.":"نمط الحساب: الكابتن يسلّمك <b>ما قبضه فعلياً</b>؛ الفرق عن المثبت يظهر في «فروقات الأسعار»."} المتبقي = المطلوب منه − الدفعات المستلمة، وأجور التوصيل تبقى مع الكابتن (يمكن تغيير النمط من الإعدادات).</p>`;
}
async function callSetPw(captain_id,password,email){
  if(offline.denied())throw new Error(offline.error().error.message);
  const {data:{session}}=await sb.auth.getSession();
  const r=await fetch(SUPABASE_URL+DELIVERY_CONFIG.functionsPath+"/admin-set-password",{method:"POST",headers:{"Content-Type":"application/json",apikey:SUPABASE_KEY,Authorization:"Bearer "+(session?.access_token||"")},body:JSON.stringify({captain_id,password,email})});
  const j=await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||"تعذّر تنفيذ الطلب"); return j;
}
async function setCapPw(id){
  const c=D.captains.find(x=>x.id===id);
  if(!c.email) return toast("أضف رقم موبايل الكابتن أولاً من «تعديل»","err");
  const f=await askf("كلمة مرور الكابتن "+c.name,[{k:"p",l:"كلمة المرور الجديدة (8 أحرف على الأقل)",ph:"اكتبها هنا وأعطها للكابتن",dir:"ltr"}],"تعيين",{msg:"اسم المستخدم (رقم الموبايل): <b dir=\"ltr\">"+esc(captainUsername(c))+"</b><br>إذا لم يكن له حساب دخول سيُنشأ الآن."}); if(!f) return;
  const p=f.p.trim(); if(p.length<8) return toast("كلمة المرور قصيرة (8 أحرف على الأقل)","err");
  try{ const j=await run2(callSetPw(id,p)); toast(j.created?"تم إنشاء حساب الدخول وتعيين كلمة المرور":"تم تغيير كلمة المرور","ok") }catch(e){ toast(e.message,"err") }
}
const run2=async p=>{ document.body.classList.add("busy"); try{ return await p } finally{ document.body.classList.remove("busy") } };
let EWID=null;
function vWarehouses(){
  if(globalThis.AdminWorkspace?.full()&&CV==='list')return AdminWorkspace.warehouses();
  if(CV==="editw"){
    const w=D.warehouses.find(x=>x.id===EWID); if(!w){ CV="list"; return vWarehouses() }
    $("main").innerHTML = backBtn("vWarehouses")+`<div class="card"><h2>تعديل المستودع</h2>
    <div class="row"><input id="ewn" value="${esc(w.name)}" placeholder="اسم المستودع"></div>
    <h3 style="margin:10px 0 4px">المحافظات التي يخدمها</h3>${govChecks(w.governorates||[])}
    <h3 style="margin:10px 0 4px">كباتن التوصيل المرتبطون</h3>${capChecks(whCaps(w).map(c=>c.id))}
    ${w.is_main?'<p class="mut">المستودع الرئيسي: تُخصم مبيعات الكباتن المرتبطين به من هنا.</p>':""}
    <button class="b" style="margin-top:12px" onclick="saveWarehouse('${w.id}')">حفظ التعديلات</button></div>`;
    return;
  }
  if(CV==="addw"){
    $("main").innerHTML = backBtn("vWarehouses")+`<div class="card"><h2>إضافة مستودع</h2>
    <div class="row"><input id="wn" placeholder="اسم المستودع (مثال: مستودع حلب)"></div>
    <h3 style="margin:10px 0 4px">المحافظات التي يخدمها</h3>${govChecks([])}
    <h3 style="margin:10px 0 4px">كباتن التوصيل المرتبطون</h3>${capChecks([])}
    <button class="b" onclick="addWarehouse()">حفظ</button></div>`;
    return;
  }
  $("main").innerHTML = `
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin:0 0 8px"><h2 style="margin:0">المستودعات (${D.warehouses.length})</h2>
    <button class="b s" style="flex:0 0 auto" onclick="CV='addw';vWarehouses();scrollTo({top:0})">+ إضافة مستودع</button></div>
  ${D.warehouses.length?`<div class="tw"><table>
   <tr><th>المستودع</th><th>المحافظة</th><th>الكابتن المرتبط</th><th></th></tr>
   ${D.warehouses.map(w=>`<tr><td>${w.is_main?"🏢 ":""}${esc(w.name)}${w.is_main?' <span class="mut">(رئيسي — مصدر البضاعة)</span>':""}</td><td>${(w.governorates||[]).length?esc(w.governorates.join("، ")):'<span class="mut">—</span>'}</td><td>${whCapNames(w)||'<span class="mut">—</span>'}</td><td><button class="b s o" onclick="EWID='${w.id}';CV='editw';vWarehouses();scrollTo({top:0})">تعديل</button></td></tr>`).join("")}
  </table></div>`:'<p class="mut">لا توجد مستودعات بعد</p>'}</div>`;
}
const captainUsername=c=>String(c.email||"").replace(/@captain\.local$/i,"");
const capEmail=(phone,existing)=>{ const number=normPh(phone); return existing||(number?number+"@captain.local":null) };
async function addCaptain(){
  const name=$("cn").value.trim(); if(!name) return toast("أدخل الاسم");
  const rec={name, phone:$("cph").value.trim()||null, email:capEmail($("cph").value), delivery_fee:parseFloat($("cf").value)||0};
  const pw=($("cpw").value||"").trim();
  if(pw&&(pw.length<8||!rec.email)) return toast("كلمة المرور 8 أحرف على الأقل، ويلزم رقم موبايل","err");
  const {data,error}=await sb.from("captains").insert(rec).select("id").single();
  if(error) return toast(error.message,"err");
  if(pw){ try{ await callSetPw(data.id,pw); toast("تمت إضافة الكابتن وتعيين كلمة المرور","ok") }catch(e){ toast("أُضيف الكابتن لكن تعذّر تعيين كلمة المرور: "+e.message,"err") } } else toast("تمت الإضافة","ok");
  CV="list"; refresh();
}
async function editCaptain(id){
  const c=D.captains.find(x=>x.id===id);
  const login=captainUsername(c);
  const f=await askf("تعديل الكابتن",[{k:"name",l:"الاسم",v:c.name},{k:"phone",l:"رقم التواصل",v:c.phone||"",dir:"ltr"},{k:"fee",l:"أجور التوصيل (تؤثر على الطلبات الجديدة فقط)",t:"number",v:c.delivery_fee}],"حفظ",{msg:login?'اسم الدخول الحالي: <b dir="ltr">'+esc(login)+'</b>':''}); if(!f) return;
  const fee=parseFloat(f.fee); if(!f.name.trim()||isNaN(fee)||fee<0) return toast("بيانات غير صحيحة","err");
  if(await run(sb.from("captains").update({name:f.name.trim(),phone:f.phone.trim()||null,email:capEmail(f.phone,c.email),delivery_fee:fee}).eq("id",id),"تم الحفظ")) refresh();
}
async function toggleCaptain(id,v){ if(await run(sb.from("captains").update({active:v}).eq("id",id))) refresh() }
const pickedGovs=()=>[...document.querySelectorAll(".gvc:checked")].map(x=>x.value);
const pickedCaps=()=>[...document.querySelectorAll(".wcc:checked")].map(x=>x.value);
function warehouseWrite(id,name,caps){
  const expected=D.captains.filter(c=>(id&&c.warehouse_id===id)||caps.includes(c.id))
    .map(c=>({id:c.id,warehouse_id:c.warehouse_id||null}));
  return sb.rpc("save_warehouse",{p_id:id,p_name:name,p_governorates:pickedGovs(),p_captains:caps,p_expected:expected});
}
async function addWarehouse(){
  const name=$("wn").value.trim(); if(!name) return toast("أدخل اسم المستودع");
  if(await run(warehouseWrite(null,name,pickedCaps()),"تمت الإضافة")){ CV="list"; refresh() }
}
async function saveWarehouse(id){
  const name=$("ewn").value.trim(), caps=pickedCaps(); if(!name) return toast("أدخل اسم المستودع","err");
  const moved=caps.map(id=>D.captains.find(c=>c.id===id)).filter(c=>c?.warehouse_id&&c.warehouse_id!==id);
  const request=warehouseWrite(id,name,caps);
  if(moved.length&&!await askc("سيُنقل إلى هذا المستودع: <b>"+moved.map(c=>esc(c.name)).join("، ")+"</b> (يُفصلون عن مستودعاتهم الحالية وتُخصم مبيعاتهم من هنا). متابعة؟",{title:"نقل كباتن",ok:"نعم، انقلهم"})) return;
  if(await run(request,"تم حفظ التعديلات")){ CV="list"; refresh() }
}
const whOpts=sel=>D.warehouses.map(w=>`<option value="${w.id}" ${w.id===sel?"selected":""}>${w.is_main?"🏢 ":""}${esc(w.name)}${w.is_main?" (رئيسي)":whCapNames(w)?" — "+whCapNames(w):""}</option>`).join("");
const prodOpts=()=>D.products.filter(p=>p.active).map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("");
const waNum=p=>{ let d=String(p||"").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/\D/g,""); const cc=(D.settings.phone_country||"").replace(/\D/g,""); if(d.startsWith("00")) d=d.slice(2); else if(d.startsWith("0")&&cc) d=cc+d.slice(1); return d };
const waUrl=(o,t)=>"https://wa.me/"+waNum(o.customer_phone)+"?text="+encodeURIComponent(t);
const mapUrl=o=>{try{const u=new URL(o.map_url||(o.customer_address?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(o.customer_address):""));return /^https?:$/.test(u.protocol)?esc(u.href):""}catch(_){return""}};
const waText=o=>`مرحباً ${o.customer_name}، بخصوص طلبك رقم #${o.order_no}${D.settings.business_name?" من "+D.settings.business_name:""}. المبلغ المطلوب: ${moneyText(o.total)}.`;
const num2=x=>Number(Number(x).toFixed(2));
function pickDlg(title,items,o={}){ // items:[{id,label,sub,off}]
  return new Promise(res=>{
    const multi=!!o.multi, sel=new Set(o.sel||[]);
    const d=dlgShell(`<h3>${title}</h3><input class="pksearch" id="pks" placeholder="🔍 ابحث بالاسم..." autocomplete="off"><div class="pk" id="pkl"></div><div class="btns">${multi?'<button class="b" id="pkok">إضافة المحدد</button>':""}<button class="b o" id="pkc">إلغاء</button></div>`);
    const done=v=>{d.remove();res(v)};
    const draw=()=>{ const q=nrm($("pks")?d.querySelector("#pks").value:"");
      const rows=items.filter(i=>!q||nrm(i.label).includes(q));
      d.querySelector("#pkl").innerHTML=rows.map(i=>`<label class="${sel.has(i.id)?"on":""} ${i.off?"dis":""}"><input type="${multi?"checkbox":"radio"}" name="pk" value="${esc(i.id)}" ${sel.has(i.id)?"checked":""} ${i.off?"disabled":""}> <span>${esc(i.label)}</span><span class="sb">${esc(i.sub||"")}</span></label>`).join("")||'<p class="mut" style="text-align:center">لا نتائج</p>';
      d.querySelectorAll("#pkl input").forEach(x=>x.onchange=()=>{ if(multi){ x.checked?sel.add(x.value):sel.delete(x.value); x.parentNode.classList.toggle("on",x.checked) } else done([x.value]) }) };
    d.querySelector("#pks").oninput=draw; draw();
    if(o.none&&!multi){ const b=document.createElement("button"); b.className="b o"; b.textContent=o.none; b.onclick=()=>done([""]); d.querySelector(".btns").prepend(b) }
    if(multi) d.querySelector("#pkok").onclick=()=>done([...sel]);
    d.querySelector("#pkc").onclick=()=>done(null); d.onclick=e=>{if(e.target===d)done(null)};
    setTimeout(()=>d.querySelector("#pks").focus(),60);
  });
}
async function addProductsDlg(id){
  const staff=ACC.role==="staff";
  const have=new Set([...$(id).children].map(r=>r.querySelector("select").value));
  const prods=D.products.filter(p=>p.active&&!have.has(p.id));
  if(!prods.length) return toast("لا توجد منتجات أخرى لإضافتها");
  const st={}; // id -> {on,q,p}
  const r=await new Promise(res=>{
    const d=dlgShell(`<h3>إضافة منتجات للطلب</h3><input class="pksearch" id="pks" placeholder="🔍 ابحث بالاسم..." autocomplete="off"><div class="pk" id="pkl"></div><div class="btns"><button class="b" id="pkok">إضافة المحدد</button><button class="b o" id="pkc">إلغاء</button></div>`);
    d.firstChild.style.maxWidth="440px";
    const done=v=>{d.remove();res(v)};
    const draw=()=>{ const q=nrm(d.querySelector("#pks").value);
      d.querySelector("#pkl").innerHTML=prods.filter(p=>!q||nrm(p.name).includes(q)).map(p=>{const x=st[p.id]||{};
        return `<div class="pkr ${x.on?"on":""}" data-id="${p.id}"><label><input type="checkbox" class="ck" ${x.on?"checked":""}> <span>${esc(p.name)}</span><span class="sb">${staff||p.price===undefined?"":"رأس المال: "+money(p.price)}</span></label>
        <div class="pkd" style="display:flex"><div><small>العدد المطلوب</small><input type="number" class="dq" min="1" step="1" value="${x.q||1}"></div><div><small>سعر البيع</small><input type="number" class="dp" min="0" step="0.01" value="${x.p!==undefined?x.p:(staff||p.price===undefined?"":p.price)}" placeholder="السعر"></div></div></div>`}).join("")||'<p class="mut" style="text-align:center">لا نتائج</p>';
      d.querySelectorAll(".pkr").forEach(row=>{ const pid=row.dataset.id, g=()=>st[pid]=st[pid]||{};
        const mark=on=>{ g().on=on; row.querySelector(".ck").checked=on; row.classList.toggle("on",on) };
        row.querySelector(".ck").onchange=e=>mark(e.target.checked);
        row.querySelector(".dq").oninput=e=>{ g().q=e.target.value; mark(true) }; row.querySelector(".dp").oninput=e=>{ g().p=e.target.value; mark(true) } }) };
    d.querySelector("#pks").oninput=draw; draw();
    d.querySelector("#pkok").onclick=()=>{
      const sel=prods.filter(p=>st[p.id]&&st[p.id].on).map(p=>({id:p.id,q:parseInt(st[p.id].q)||1,p:st[p.id].p}));
      for(const x of sel){ if(x.q<1) return toast("العدد غير صالح");
        if(staff&&(x.p===undefined||x.p===""||isNaN(parseFloat(x.p)))) return toast("اكتب سعر البيع لكل منتج مختار") }
      done(sel) };
    d.querySelector("#pkc").onclick=()=>done(null); d.onclick=e=>{if(e.target===d)done(null)};
    setTimeout(()=>d.querySelector("#pks").focus(),60);
  });
  if(!r||!r.length) return;
  r.forEach(x=>{ addRow(id); const row=$(id).lastChild; row.querySelector("select").value=x.id; rowPick(row.querySelector("select"));
    row.querySelector(".q").value=x.q; const pr=row.querySelector(".pr"); if(pr&&x.p!==undefined&&x.p!==""&&!isNaN(parseFloat(x.p))) pr.value=parseFloat(x.p); });
  upd();
}
async function pickMarketer(){
  const cur=$("omk").value;
  const items=D.marketers.filter(m=>m.active||m.id===cur).map(m=>({id:m.id,label:m.name,sub:m.governorate||""}));
  const r=await pickDlg("اختيار المسوّقة",items,{sel:[cur],none:"بدون مسوّقة"}); if(r) setMk(r[0]);
}
function setMk(id){ const m=D.marketers.find(x=>x.id===id); $("omk").value=m?m.id:""; $("omkb").textContent=m?"👤 "+m.name+(m.governorate?" — "+m.governorate:""):"— اختر المسوّقة (ابحث) —"; upd() }
function itemRows(id,priced){ const pop=id==="orows"||id==="erows"; return `<div class="items" id="${id}" data-priced="${priced?1:0}"></div>`+(pop?`<button class="b s o" onclick="addProductsDlg('${id}')">+ إضافة منتجات للطلب</button>`:`<button class="b s o" onclick="addRow('${id}')">+ منتج</button>`) }
function addRow(id){
  const priced=$(id).dataset.priced==="1";
  const d=document.createElement("div"); d.className="row";
  d.innerHTML=`<select class="p" onchange="rowPick(this)">${D.products.filter(p=>p.active).map(p=>`<option value="${p.id}">${esc(p.name)}${p.price!==undefined?` (${money(p.price)})`:""}</option>`).join("")}</select>
    <input class="q" type="number" min="1" step="1" value="1" style="max-width:90px" placeholder="العدد" oninput="upd()">
    ${priced?`<input class="pr" type="number" min="0" step="0.01" style="max-width:110px" placeholder="السعر" oninput="upd()"><span class="dv" style="flex:0 0 64px;font-weight:700"></span>`:""}
    <button class="b s r" style="flex:0 0 auto" onclick="this.parentNode.remove();upd()">✕</button>`;
  $(id).appendChild(d); rowPick(d.querySelector("select"));
}
function rowPick(sel){ const r=sel.parentNode, pr=r.querySelector(".pr"); if(pr){ const p=D.products.find(x=>x.id===sel.value); pr.value=(p&&p.price!==undefined)?p.price:"" } upd() }
const readRows=id=>[...$(id).children].map(r=>{const pr=r.querySelector(".pr");const up=pr?parseFloat(pr.value):NaN;
  return {item_id:r.dataset.orderItemId||undefined, product_id:r.querySelector("select").value, qty:Number(r.querySelector(".q").value), unit_price:isNaN(up)?undefined:up}}).filter(x=>x.product_id&&Number.isInteger(x.qty)&&x.qty>0);

const orderRequests=new WeakMap();
function orderWrite(kind,details){
  const rows=$("orows");
  const fingerprint=JSON.stringify([kind,details]);
  let request=orderRequests.get(rows);
  if(request?.fingerprint!==fingerprint){
    request={fingerprint,id:crypto.randomUUID()};
    orderRequests.set(rows,request);
  }
  return sb.rpc("submit_order",{p_request_id:request.id,p_kind:kind,p_details:details});
}

function whStats(w){
  const low=Number(D.settings.low_stock||3), rows=D.stock.filter(s=>s.warehouse_id===w.id&&s.qty!==0);
  return {types:rows.filter(s=>s.qty>0).length, units:rows.reduce((a,s)=>a+Math.max(s.qty,0),0), low:rows.filter(s=>s.qty<=low).length};
}
let SV={v:"list",wh:null};
function sv(v,wh){ SV={v,wh:wh||null}; render(); window.scrollTo(0,0) }
function vStock(){ if(globalThis.AdminWorkspace?.full()&&SV.v==='list')return AdminWorkspace.stock(); if(globalThis.AdminWorkspace?.full()&&SV.v==='wh')return AdminWorkspace.warehouse(); ({list:vStockList,wh:vWarehouse,invoice:vInvoice,transfer:vTransfer})[SV.v]() }

function vStockList(){
  $("main").innerHTML = `<div class="row" style="margin-bottom:12px"><button class="b" onclick="sv('invoice')">＋ فاتورة إدخال بضاعة</button><button class="b o" onclick="sv('transfer')">⇄ نقل بين مستودعين</button></div>
  <div class="whgrid">${D.warehouses.map(w=>{const s=whStats(w);return `<div class="whcard" onclick="sv('wh','${w.id}')" style="${w.is_main?"border:2px solid var(--p)":""}">
    <div class="whn">${w.is_main?"🏢":"🏬"} ${esc(w.name)}${w.is_main?' <span class="tag assigned" style="background:var(--p)">رئيسي</span>':""}</div><div class="mut">${w.is_main?"مصدر البضاعة للمستودعات الثانوية"+(whCapNames(w)?" · 👤 "+whCapNames(w)+" (تُخصم مبيعاتهم من هنا)":""):whCapNames(w)?"👤 "+whCapNames(w):"مستودع ثانوي — بدون كابتن"}</div>
    <div class="whs"><div><b>${s.types}</b><span>صنف</span></div><div><b>${s.units}</b><span>قطعة</span></div><div class="${s.low?"neg":""}"><b>${s.low}</b><span>منخفض</span></div></div></div>`}).join("")
    ||'<p class="mut">لا توجد مستودعات. أضفها من تبويب «المستودعات».</p>'}</div>`;
}

function vWarehouse(){
  const w=D.warehouses.find(x=>x.id===SV.wh); if(!w) return sv("list");
  const by=Object.fromEntries(D.stock.filter(s=>s.warehouse_id===w.id).map(s=>[s.product_id,s.qty]));
  const low=Number(D.settings.low_stock||3), st=whStats(w);
  const rows=D.products.filter(p=>p.active||by[p.id]).map(p=>({p,q:by[p.id]||0})).sort((a,b)=>(b.q>0)-(a.q>0)||a.p.name.localeCompare(b.p.name,"ar"));
  const mv=D.movements.filter(m=>m.warehouse_id===w.id), inv=D.invoices.filter(i=>i.warehouse_id===w.id);
  $("main").innerHTML = `<div class="pg"><button class="b s o" onclick="sv('list')">← كل المستودعات</button><h2>${w.is_main?"🏢":"🏬"} ${esc(w.name)}</h2><span class="mut">${w.is_main?"المستودع الرئيسي"+(whCapNames(w)?" · 👤 "+whCapNames(w):""):whCapNames(w)?"👤 "+whCapNames(w):"مستودع ثانوي — بدون كابتن"}</span></div>
  <div class="stats"><div class="stat" style="cursor:default"><div class="mut">أصناف متوفرة</div><div class="big">${st.types}</div></div>
    <div class="stat" style="cursor:default"><div class="mut">إجمالي القطع</div><div class="big">${st.units}</div></div>
    <div class="stat" style="cursor:default"><div class="mut">أصناف منخفضة</div><div class="big ${st.low?"neg":""}">${st.low}</div></div></div>
  <div class="row" style="margin-bottom:12px"><button class="b" onclick="sv('invoice','${w.id}')">＋ فاتورة إدخال لهذا المستودع</button><button class="b o" onclick="sv('transfer','${w.id}')">⇄ نقل من هذا المستودع</button></div>
  <div class="card"><h2>جرد المستودع</h2><div class="tw"><table><tr><th>المنتج</th><th>الكمية</th><th></th></tr>
    ${rows.map(({p,q})=>`<tr style="${p.active?"":"opacity:.5"}"><td>${esc(p.name)}</td><td class="${q<0?"neg":q<=low?"dn":""}" style="font-weight:700">${q}${q<=low&&q>=0?' <span class="mut">منخفض</span>':""}</td>
      <td><button class="b s o" onclick="adjustOne('${w.id}','${p.id}')">تسوية</button></td></tr>`).join("")||'<tr><td colspan="3" class="mut">لا توجد منتجات</td></tr>'}</table></div></div>
  <div class="card"><h2>فواتير هذا المستودع</h2><div class="tw"><table><tr><th>التاريخ</th><th>الأصناف</th><th>ملاحظة</th></tr>
    ${inv.map(i=>`<tr><td>${dt(i.created_at)}</td><td>${i.stock_invoice_items.map(x=>`${esc(x.products?.name)} × ${x.qty}`).join("، ")}</td><td>${esc(i.note)}${i.deducted_from_main?' <span class="mut">(خُصمت من الرئيسي)</span>':""}</td></tr>`).join("")||'<tr><td colspan="3" class="mut">لا توجد فواتير</td></tr>'}</table></div></div>
  <div class="card"><h2>سجل حركة هذا المستودع</h2><div class="tw"><table><tr><th>التاريخ</th><th>المنتج</th><th>الحركة</th><th>الكمية</th><th>ملاحظة</th></tr>
    ${mv.map(m=>`<tr><td>${dt(m.created_at)}</td><td>${esc(m.products?.name)}</td><td>${MK[m.kind]||m.kind}</td><td class="${m.qty<0?"neg":""}" dir="ltr">${m.qty>0?"+":""}${m.qty}</td><td>${esc(m.note)}</td></tr>`).join("")||'<tr><td colspan="5" class="mut">لا توجد حركات</td></tr>'}</table></div></div>`;
}
async function adjustOne(wid,pid){
  const cur=(D.stock.find(s=>s.warehouse_id===wid&&s.product_id===pid)||{}).qty||0;
  const f=await askf("ضبط الجرد — "+pname(pid),[{k:"q",l:"الكمية الفعلية الآن (الحالية "+cur+")",t:"number",v:cur},{k:"note",l:"سبب التسوية (اختياري)"}]); if(!f) return;
  const q=parseInt(f.q); if(isNaN(q)||q<0) return toast("كمية غير صحيحة","err");
  const note=f.note.trim()||null;
  if(await run(sb.rpc("adjust_stock",{p_warehouse:wid,p_product:pid,p_new_qty:q,p_note:note}),"تم ضبط الجرد")){ await loadAll(); render() }
}

function vInvoice(){
  const back=SV.wh?`<button class="b s o" onclick="sv('wh','${SV.wh}')">← ${esc(wname(SV.wh))}</button>`:`<button class="b s o" onclick="sv('list')">← كل المستودعات</button>`;
  const def=SV.wh||(D.warehouses.find(w=>!w.is_main)||D.warehouses[0]||{}).id;
  $("main").innerHTML = `<div class="pg">${back}<h2>فاتورة إدخال بضاعة</h2></div>
  <div class="card"><div class="row"><select id="iw" onchange="invMode()">${whOpts(def)}</select><input id="inote" placeholder="ملاحظة (رقم الفاتورة، المورّد...)"></div>
    <div id="imode" class="dsec"></div>
    ${itemRows("irows")}<br><br><button class="b" onclick="saveInvoice()">حفظ الفاتورة وإضافتها للجرد</button></div>`;
  addRow("irows"); invMode();
}
function invMode(){
  const w=D.warehouses.find(x=>x.id===$("iw").value)||{}, main=D.warehouses.find(x=>x.is_main);
  $("imode").innerHTML = (w.is_main||!main)
    ? `<div class="mut">🏢 بضاعة تدخل المستودع الرئيسي (شراء / بضاعة جديدة) ولا تُخصم من أي مستودع.</div>`
    : `<div class="dh">من أين تخرج هذه البضاعة؟</div>
       <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:8px"><input type="radio" name="imd" value="1" checked style="width:auto;margin-top:4px"><span><b>تُخصم من المستودع الرئيسي</b><br><span class="mut">تنتقل البضاعة من الرئيسي إلى «${esc(w.name)}»</span></span></label>
       <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="imd" value="0" style="width:auto;margin-top:4px"><span><b>لا تُخصم من الرئيسي</b><br><span class="mut">تُضاف فقط إلى «${esc(w.name)}» (بضاعة لم تكن مسجّلة في الرئيسي)</span></span></label>`;
}
async function saveInvoice(){
  const items=readRows("irows"); if(!items.length) return toast("أضف منتجاً");
  const whid=$("iw").value, r=document.querySelector('input[name="imd"]:checked'), ded=!!r&&r.value==="1";
  if(await run(sb.rpc("create_stock_invoice",{p_warehouse:whid,p_note:$("inote").value.trim()||null,p_items:items.map(i=>({product_id:i.product_id,qty:i.qty})),p_deduct_main:ded}),ded?"تمت الفاتورة وخُصمت من المستودع الرئيسي":"تمت إضافة البضاعة للجرد")){ await loadAll(); sv("wh",whid) }
}

function vTransfer(){
  const back=SV.wh?`<button class="b s o" onclick="sv('wh','${SV.wh}')">← ${esc(wname(SV.wh))}</button>`:`<button class="b s o" onclick="sv('list')">← كل المستودعات</button>`;
  $("main").innerHTML = `<div class="pg">${back}<h2>نقل بضاعة بين مستودعين</h2></div>
  <div class="card"><div class="row"><div><label class="mut">من</label><select id="tf">${whOpts(SV.wh)}</select></div><div><label class="mut">إلى</label><select id="tt">${whOpts()}</select></div></div>
    <div class="row"><select id="tp">${prodOpts()}</select><input id="tq" type="number" min="1" step="1" placeholder="الكمية"></div>
    <div class="row"><input id="tn" placeholder="ملاحظة (اختياري)"></div>
    <button class="b" onclick="transferStock()">نقل</button></div>`;
  const tt=$("tt"); if(tt.options.length>1&&tt.value===$("tf").value) tt.selectedIndex=(tt.selectedIndex+1)%tt.options.length;
}
async function transferStock(){
  const q=parseInt($("tq").value); if(isNaN(q)||q<=0) return toast("أدخل الكمية");
  const from=$("tf").value;
  if(await run(sb.rpc("transfer_stock",{p_from:from,p_to:$("tt").value,p_product:$("tp").value,p_qty:q,p_note:$("tn").value.trim()||null}),"تم النقل")){ await loadAll(); sv("wh",from) }
}

/* ================= طلب جديد ================= */
const WA_TPL="الاسم: \nالهاتف: \nالمحافظة: \nالعنوان: \nالموقع: \nالمسوقة: \nملاحظة: ";
const nrm=t=>String(t||"").replace(/[\u064B-\u0652\u0640\u200e\u200f]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/\*/g,"").replace(/\s+/g," ").trim().toLowerCase();
function pickBy(list,name,key="name"){ const n=nrm(name); if(!n) return null;
  let m=list.filter(x=>nrm(x[key])===n); if(m.length===1) return m[0];
  m=list.filter(x=>{const k=nrm(x[key]); return k&&(k.includes(n)||n.includes(k))}); return m.length===1?m[0]:null }
function parseWa(text){
  const F={name:["الاسم","اسم الزبون","الزبون","اسم"],phone:["الهاتف","الموبايل","رقم الموبايل","رقم الهاتف","الرقم","رقم","موبايل","هاتف"],addr:["العنوان","عنوان"],gov:["المحافظة","محافظة","محافظه"],map:["الموقع","رابط الموقع","الخريطه","الخريطة","لوكيشن"],mk:["المسوقه","المسوقة","المسوق","مسوقه","مسوق"],cap:["الكابتن","كابتن","المندوب"],note:["ملاحظه","ملاحظة","ملاحظات"],prods:["المنتجات","المنتج","الطلب","الطلبيه","الطلبية"]};
  const out={name:"",phone:"",gov:"",addr:"",map:"",mk:"",cap:"",note:"",items:[]}; let mode="";
  String(text||"").split(/\r?\n/).forEach(raw=>{
    const line=raw.replace(/[\u200e\u200f*]/g,"").trim(); if(!line) return;
    const m=line.match(/^([^:：]{1,25})[:：]\s*(.*)$/); let key=null;
    if(m){ const k=nrm(m[1]); key=Object.keys(F).find(f=>F[f].some(a=>nrm(a)===k)) }
    if(key){ mode=key; const v=m[2].trim(); if(key==="prods"){ if(v) addP(v) } else out[key]=(out[key]?out[key]+" ":"")+v; return }
    if(mode==="prods") addP(line); else if(mode==="note") out.note+=" "+line; else if(mode==="addr") out.addr+=" "+line;
  });
  function addP(l){ const t=l.replace(/^[-•·▪●\s]+/,"").replace(/^\d+\s*[.)]\s*/,"");
    const m=t.match(/^(.+?)\s*[×xX✕*]\s*(\d+)\s*(?:[=:@]\s*([\d.,]+))?\s*$/)||t.match(/^(.+?)\s*[-–]\s*(\d+)\s*(?:[=:@]\s*([\d.,]+))?\s*$/);
    if(m) out.items.push({name:m[1].trim(),qty:parseInt(nrm(m[2])),price:m[3]?parseFloat(nrm(m[3]).replace(/,/g,"")):undefined});
    else if(t.trim()) out.items.push({name:t.trim(),qty:1}) }
  out.phone=nrm(out.phone).replace(/[^\d+]/g,"");
  if(!out.map){ const u=String(text).match(/https?:\/\/\S+/); if(u) out.map=u[0] }
  out.addr=out.addr.trim(); out.note=out.note.trim(); return out;
}
function fillFromWa(){
  const t=$("wapaste").value; if(!t.trim()) return toast("الصق رسالة الواتساب أولاً");
  const r=parseWa(t), warn=[];
  $("on").value=r.name; $("op").value=r.phone;
  if(r.gov){ const g=GOVS.find(x=>nrm(x)===nrm(r.gov))||GOVS.find(x=>nrm(r.gov).includes(nrm(x))); if(g){ $("og").value=g } else warn.push("محافظة غير معروفة: "+r.gov) } $("oa").value=r.addr; $("om").value=r.map; $("onote").value=r.note;
  if(!r.name) warn.push("لم أجد الاسم"); if(!r.phone) warn.push("لم أجد رقم الهاتف");
  if(r.mk&&$("omk")){ const m=pickBy(D.marketers.filter(x=>x.active!==false),r.mk); if(m) setMk(m.id); else warn.push("المسوقة غير معروفة: "+r.mk) }
  if(r.cap&&$("oc")){ const c=pickBy(D.captains.filter(x=>x.active!==false),r.cap); if(c) $("oc").value=c.id; else warn.push("الكابتن غير معروف: "+r.cap) }
  if($("og").value) autoCap();
  let n=0;
  if(r.items.length){ $("orows").innerHTML=""; const act=D.products.filter(p=>p.active);
    r.items.forEach(i=>{ const p=pickBy(act,i.name); if(!p||!(i.qty>0)){ warn.push("منتج غير معروف: "+i.name); return }
      addRow("orows"); const row=$("orows").lastChild; row.querySelector("select").value=p.id; row.querySelector(".q").value=i.qty;
      row.querySelector(".pr").value=(i.price!==undefined&&!isNaN(i.price))?i.price:p.price; n++ });
    }
  upd();
  $("wares").innerHTML=warn.length?`<div style="color:#b45309;margin-top:8px">⚠ راجع قبل الإنشاء:<br>${warn.map(esc).join("<br>")}</div>`:`<div style="color:#16a34a;margin-top:8px">✓ تمت تعبئة بيانات الزبون. اختر الكابتن والمنتجات ثم اضغط إنشاء الطلب.</div>`;
}
function copyWaTpl(){ copyText(WA_TPL).then(()=>toast("تم نسخ الكلاشة","ok")).catch(()=>{ $("watpl").select(); toast("انسخها يدوياً") }) }
function autoCap(){
  const g=$("og").value, h=$("ohint"); if(!$("oc")||!g){ if(h) h.textContent=""; upd(); return }
  const open=["new","assigned","in_delivery","no_answer","closed","other"];
  const cands=[]; D.warehouses.filter(w=>(w.governorates||[]).includes(g)).forEach(w=>whCaps(w).filter(c=>c.active!==false).forEach(c=>cands.push({c,w})));
  if(cands.length){
    const load=c=>(D.orders||[]).filter(o=>o.captain_id===c.id&&open.includes(o.status)).length;
    cands.sort((a,b)=>load(a.c)-load(b.c)||a.c.name.localeCompare(b.c.name,"ar"));
    const p=cands[0]; $("oc").value=p.c.id;
    if(h) h.innerHTML=`✓ تم اختيار الكابتن تلقائياً: <b>${esc(p.c.name)}</b> (${esc(p.w.name)})`+(cands.length>1?" — "+(ACC.role==="staff"?"":"الأقل طلبات مفتوحة بين ")+cands.length+" كباتن في هذه المحافظة":"");
  } else { $("oc").value=""; if(h) h.textContent="لا يوجد كابتن مرتبط بمستودع في "+g+" — اختر الكابتن يدوياً أو اتركه للإسناد لاحقاً" }
  upd();
}
function vNew(){
  if(globalThis.AdminWorkspace?.newOrder())return;
  NOM="delivery";
  $("main").innerHTML = `<div class="card"><h2>تعبئة من رسالة واتساب</h2>
    <p class="mut" style="margin:0 0 8px">الصق رسالة الطلب بالصيغة المحددة وسيُعبَّأ النموذج تلقائياً.</p>
    <textarea id="wapaste" rows="6" placeholder="الصق هنا رسالة الواتساب" style="width:100%"></textarea>
    <div class="row" style="margin-top:8px"><button class="b" onclick="fillFromWa()">تعبئة الطلب تلقائياً</button><button class="b o" onclick="copyWaTpl()">نسخ الكلاشة المطلوبة</button></div>
    <div id="wares"></div>
    <details style="margin-top:8px"><summary class="mut">عرض الكلاشة</summary><textarea id="watpl" rows="7" readonly style="width:100%;margin-top:6px">${WA_TPL}</textarea></details></div>
   <div class="card"><h2>طلب بيع جديد</h2>
    ${ACC.role!=="staff"?`<div class="seg"><button type="button" id="nm_d" class="on" onclick="setNom('delivery')">🚚 توصيل بكابتن</button><button type="button" id="nm_s" onclick="setNom('shipping')">📦 شحن بشركة</button></div>`:""}
    <div class="row"><label class="mobile-field"><span>اسم الزبون</span><input id="on" placeholder="اسم الزبون" autocomplete="name"></label><label class="mobile-field"><span>رقم الموبايل</span><input id="op" placeholder="رقم موبايل الزبون" dir="ltr" inputmode="tel" autocomplete="tel"></label></div>
    <div class="row"><label class="mobile-field"><span>عنوان التوصيل</span><input id="oa" placeholder="عنوان الزبون (المنطقة / الشارع / أقرب نقطة)" autocomplete="street-address"></label><label class="mobile-field"><span>رابط الخريطة (اختياري)</span><input id="om" placeholder="رابط الموقع على الخرائط (اختياري)" dir="ltr" type="url" inputmode="url"></label></div>
    <div class="row"><textarea id="onote" rows="2" placeholder="ملاحظة خاصة بالطلب"></textarea></div>
    <div class="row"><select id="og" onchange="autoCap()">${govOptions("","— محافظة الطلب —")}</select></div>
    ${(can("pick_captain")||can("pick_marketer"))?`<div class="row">${can("pick_captain")?`<select id="oc" onchange="upd()">${capOptions("","— إسناد لاحقاً —")}</select>`:""}${can("pick_marketer")?`<input type="hidden" id="omk" value=""><button type="button" class="pkbtn" id="omkb" onclick="pickMarketer()">— اختر المسوّقة (ابحث) —</button>`:""}</div><div id="ohint" class="mut" style="margin:2px 0 6px;font-size:13px"></div>`:""}
    ${ACC.role!=="staff"?shipForm():""}
    ${ACC.role==="staff"?`<p class="mut" style="margin:4px 0">اكتب <b>سعر البيع</b> لكل منتج.</p>`:`<p class="mut" style="margin:4px 0">السعر المعبّأ تلقائياً هو رأس المال. اكتب <b>سعر البيع</b> لكل بند؛ الزيادة عن رأس المال تُسجَّل ربحاً للمسوّقة بعد التسليم.</p>`}
    ${itemRows("orows",true)}<br><br>
    <div id="otot" class="mut"></div><br>
    <button class="b mobile-submit" onclick="saveOrder()">إنشاء الطلب</button></div>`;
}
function upd(){ updFor("orows","otot",()=>{ if(NOM==="shipping"&&$("ofee")) return parseFloat($("ofee").value)||0; const c=D.captains.find(c=>c.id===($("oc")||{}).value);return c?Number(c.delivery_fee):0}); if(EO) updFor("erows","etot",()=>Number(EO.delivery_fee)); globalThis.AdminWorkspace?.decorateNew(); }
function updFor(rid,tid,feeFn){
  if(!$(tid)||!$(rid)) return;
  let sub=0,lst=0;
  [...$(rid).children].forEach(r=>{
    const p=D.products.find(x=>x.id===r.querySelector("select").value), q=parseInt(r.querySelector(".q").value)||0;
    const lp=p&&p.price!==undefined?Number(p.price):0, up=parseFloat(r.querySelector(".pr").value), a=isNaN(up)?lp:up, d=a-lp, dv=r.querySelector(".dv");
    sub+=a*q; lst+=lp*q; dv.textContent=d?((d>0?"+":"")+num2(d)):""; dv.className="dv "+(d>0?"up":"dn");
  });
  const fee=feeFn(), v=sub-lst;
  if(ACC.role==="staff"){ $(tid).innerHTML=`المنتجات: <b>${money(sub)}</b> + التوصيل: <b>${money(fee)}</b> = <span class="big">${money(sub+fee)}</span>`; return }
  $(tid).innerHTML=`المنتجات: <b>${money(sub)}</b> + التوصيل: <b>${money(fee)}</b> = <span class="big">${money(sub+fee)}</span>`
    +`<div>رأس المال: ${money(lst)} — ربح المسوّقة: <b class="${v>0?"up":v<0?"dn":""}">${v>0?"+":""}${money(v)}</b></div>`;
}
function vMyOrders(){
  const ST={new:"جديد",assigned:"مُسنَد",in_delivery:"قيد التوصيل",no_answer:"لم يرد",closed:"مغلق",other:"أخرى",delivered:"مسلَّم",cancelled:"ملغى",returned:"مرتجع"};
  $("main").innerHTML=`<h2 style="margin:0 0 12px">طلباتي (${D.orders.length})</h2>`+(D.orders.length?D.orders.map(o=>`<div class="card" style="padding:12px 14px">
    <div style="display:flex;justify-content:space-between;gap:8px"><b>#${o.order_no} — ${esc(o.customer_name)}</b><span class="tag">${orderStatus(o)}</span></div>
    <div class="mut" style="font-size:13px;margin-top:4px">${dt(o.created_at)} · ${esc(o.customer_phone||"")}</div>
    <div style="margin-top:6px">${(o.order_items||[]).map(i=>esc(i.products?.name)+" ×"+i.qty).join("، ")}</div>
    <div style="margin-top:6px">الإجمالي: <b>${money(o.total)}</b></div></div>`).join(""):`<div class="card mut" style="text-align:center">لا توجد طلبات بعد.</div>`);
}
let EO=null;
function openEdit(id){
  const o=D.orders.find(x=>x.id===id); if(!o) return;
  EO=o;
  const locked=o.fulfillment==="shipping"&&o.stock_out;
  $("modal").innerHTML=`<div class="sheet" style="max-width:720px"><div class="sh-h"><b>تعديل الطلب #${o.order_no}</b><button class="x" onclick="closeEdit()">✕</button></div>
   <div class="row"><input id="en" placeholder="اسم الزبون" value="${esc(o.customer_name)}"><input id="ep" placeholder="رقم الموبايل" dir="ltr" value="${esc(o.customer_phone)}"></div>
   <div class="row"><select id="emk">${mkOptions(o.marketer_id||"","— بدون مسوّقة —")}</select><select id="eg">${govOptions(o.governorate||"","— محافظة الطلب —")}</select></div>
   <div class="row"><input id="ea" placeholder="عنوان الزبون" value="${esc(o.customer_address||"")}"><input id="em2" placeholder="رابط الخرائط (اختياري)" dir="ltr" value="${esc(o.map_url||"")}"></div>
   ${locked?'<p class="mut">خرجت البضاعة من المستودع. يمكنك تعديل بيانات الزبون.</p>':`<h3 style="margin:10px 0 4px">بنود الطلب</h3>
   ${itemRows("erows",true)}<br><br><div id="etot" class="mut"></div>
   <p class="mut">تعديل البنود يلغي أي طلب تعديل سعر معلّق، ويصل الكابتن إشعار بالتعديل.</p>`}
   <button class="b" style="width:100%" onclick="saveEdit('${id}')">حفظ التعديلات</button></div>`;
  $("modal").style.display="flex"; OD=null;
  if(!locked) o.order_items.forEach(i=>{
    addRow("erows");
    const row=$("erows").lastChild, select=row.querySelector("select");
    row.dataset.orderItemId=i.id;
    if(![...select.options].some(option=>option.value===i.product_id)){
      const option=document.createElement("option"); option.value=i.product_id;
      option.textContent=i.products?.name||"منتج الطلب"; select.appendChild(option);
    }
    select.value=i.product_id;
    row.querySelector(".q").value=i.qty;
    row.querySelector(".pr").value=i.unit_price;
  });
  upd();
}
function closeEdit(){ EO=null; closeStatus() }
async function saveEdit(id){
  const name=$("en").value.trim(), phone=$("ep").value.trim();
  if(!name||!phone) return toast("اسم الزبون ورقمه مطلوبان");
  const data={p_order:id,p_info:{name,phone,address:$("ea").value.trim(),map_url:$("em2").value.trim(),marketer_id:$("emk").value||"",governorate:$("eg").value||""}};
  if($("erows")){
    const items=readRows("erows");
    if(!items.length||items.length!==$("erows").children.length) return toast("أضف البنود بكميات صحيحة");
    if(items.some(i=>i.unit_price===undefined||!Number.isFinite(i.unit_price)||i.unit_price<0)) return toast("سعر غير صالح");
    const unchanged=items.length===EO.order_items.length&&items.every((i,n)=>{
      const original=EO.order_items[n];
      return i.item_id===original.id&&i.product_id===original.product_id&&i.qty===Number(original.qty)&&i.unit_price===Number(original.unit_price);
    });
    if(!unchanged) data.p_items=items;
  }
  if(await run(sb.rpc("edit_order",data),"تم تعديل الطلب")){ closeEdit(); refresh() }
}
async function saveOrder(){
  if(globalThis.AdminWorkspace?.mobile()&&$('aw-order-form'))return AdminWorkspace.saveNewOrder();
  const name=$("on").value.trim(), phone=$("op").value.trim(), items=readRows("orows");
  if(!name||!phone) return toast("أدخل اسم الزبون ورقم الموبايل");
  if(!items.length||items.length!==$("orows").children.length) return toast("أضف البنود بكميات صحيحة");
  if(items.some(i=>i.unit_price!==undefined&&(!Number.isFinite(i.unit_price)||i.unit_price<0))) return toast("سعر غير صالح");
  if(ACC.role==="staff"&&items.some(i=>i.unit_price===undefined)) return toast("اكتب سعر البيع لكل منتج");
  if(NOM==="shipping"&&ACC.role!=="staff"){
    const car=$("ocar").value; if(!car) return toast("اختر شركة الشحن");
    if(!($("og")||{}).value) return toast("اختر محافظة الطلب (مطلوبة للشحن)");
    const cost=parseFloat($("ocost").value||"0"), fee=parseFloat($("ofee").value||"0");
    if(isNaN(cost)||cost<0||isNaN(fee)||fee<0) return toast("أجور الشحن غير صحيحة","err");
    if(await run(orderWrite("shipping",{p_name:name,p_phone:phone,p_note:$("onote").value.trim()||null,p_items:items,p_address:$("oa").value.trim()||null,p_map:$("om").value.trim()||null,p_marketer:($("omk")||{}).value||null,p_governorate:$("og").value,p_carrier:car,p_waybill:$("owb").value.trim()||null,p_cost:cost,p_fee:fee,p_wh:$("owh").value||null}),"تم إنشاء الشحنة")){ tab="ship"; renderNav(); refresh() }
    return }
  if(await run(orderWrite("delivery",{p_name:name,p_phone:phone,p_note:$("onote").value.trim()||null,p_captain:($("oc")||{}).value||null,p_items:items,p_address:$("oa").value.trim()||null,p_map:$("om").value.trim()||null,p_marketer:($("omk")||{}).value||null,p_governorate:($("og")||{}).value||null}),"تم إنشاء الطلب")){ if(ACC.role==="staff"){ await refresh(); go(can("view_orders")?"orders":"new") } else { tab="orders"; renderNav(); refresh() } }
}

/* ================= الشحن (قدموس / الهرم ...) ================= */
const SHS=[["preparing","قيد التجهيز","#64748b","🧰"],["handed","سُلِّمت للشركة","#2563eb","🏢"],["delivered","سُلِّمت للزبون","#16a34a","✅"],["returned","مرتجعة","#a855f7","↩️"]];
const SHFLOW=["preparing","handed","delivered"];
const NS=k=>({in_transit:"handed",at_branch:"handed",cancelled:"returned"})[k]||k||"preparing";
const shl=k=>SHS.find(x=>x[0]===NS(k))||[k,k,"#94a3b8",""];
const carName=id=>((D.carriers||[]).find(c=>c.id===id)||{}).name||"—";
const trackUrl=o=>{
  const template=D.carriers.find(c=>c.id===o.carrier_id)?.tracking_url;
  if(!template||!o.waybill) return "";
  try{
    const url=new URL(template.replace("{no}",encodeURIComponent(o.waybill)));
    return /^https?:$/.test(url.protocol)?url.href:"";
  }catch(_){ return "" }
};
const shTag=o=>{ const s=shl(o.ship_status); return `<span class="tag" style="background:${s[2]}22;color:${s[2]}">${s[3]} ${s[1]}</span>` };
let NOM="delivery";
function shipForm(){
  const whs=D.warehouses||[];
  return `<div id="shpbox" class="shpbox" style="display:none"><div style="font-weight:800;margin-bottom:6px">📦 بيانات الشحنة</div>
    <div class="row"><select id="ocar"><option value="">— اختر شركة الشحن —</option>${(D.carriers||[]).filter(c=>c.active).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select><label class="pfl"><small>رقم البوليصة (يمكن لاحقاً)</small><input id="owb" dir="ltr"></label></div>
    <div class="row"><label class="pfl"><small>أجور الشحن للشركة</small><input id="ocost" type="number" min="0" step="0.01" placeholder="0"></label><label class="pfl"><small>أجور على الزبون (اختياري)</small><input id="ofee" type="number" min="0" step="0.01" placeholder="0" oninput="upd()"></label></div>
    <div class="row"><select id="owh">${whs.map(w=>`<option value="${w.id}" ${w.is_main?"selected":""}>تخرج البضاعة من: ${esc(w.name)}${w.is_main?" (رئيسي)":""}</option>`).join("")}</select></div>
    <p class="mut" style="margin:4px 0 0;font-size:12.5px">المطلوب تحصيله من الزبون عبر الشركة = المنتجات + أجور الشحن على الزبون. أجور الشحن للشركة تُخصم من ربح الإدارة. تخرج البضاعة من المستودع عند تسليمها للشركة.</p></div>`;
}
function setNom(m){ NOM=m; const s=m==="shipping";
  $("nm_d").classList.toggle("on",!s); $("nm_s").classList.toggle("on",s);
  if($("oc")) $("oc").style.display=s?"none":""; if($("ohint")) $("ohint").style.display=s?"none":"";
  if($("shpbox")) $("shpbox").style.display=s?"block":"none"; upd() }
async function fetchShipOrder(id){
  const {data,error}=await sb.from("orders").select("*, order_items(id, qty, unit_price, list_price, products(name))").eq("id",id).maybeSingle();
  if(error||!data){ toast("تعذّر تحميل الشحنة","err"); return null } return data }
async function openShip(id){
  const [o,ev]=await Promise.all([fetchShipOrder(id), sb.from("shipment_events").select("*").eq("order_id",id).order("created_at",{ascending:false})]);
  if(!o) return;
  const cur=NS(o.ship_status), closed=["delivered","returned","cancelled"].includes(cur), idx=SHFLOW.indexOf(cur);
  const next=!closed&&idx>=0&&idx<SHFLOW.length-1?SHFLOW[idx+1]:null, tu=trackUrl(o);
  const step=(k,i)=>{ const x=shl(k), done=idx>=0&&i<=idx&&cur!=="returned"; return `<div class="stp ${done?"on":""} ${k===cur?"cur":""}"><i>${x[3]}</i><span>${x[1]}</span></div>` };
  const net=Number(o.delivery_fee)-Number(o.shipping_cost);
  $("modal").innerHTML=`<div class="sheet" style="max-width:640px"><div class="sh-h"><b>📦 شحنة #${o.order_no} — ${esc(o.customer_name)}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   ${["returned","cancelled"].includes(cur)?`<div class="shban" style="background:${shl(cur)[2]}22;color:${shl(cur)[2]}">${shl(cur)[3]} ${shl(cur)[1]}</div>`:`<div class="stps">${SHFLOW.map(step).join("")}</div>`}
   <div class="dsec"><div class="dh">تفاصيل الشحنة</div>
    ${drow("الشركة",`<b>${esc(carName(o.carrier_id))}</b>`)}
    ${drow("رقم البوليصة",o.waybill?`<b dir="ltr">${esc(o.waybill)}</b> <button class="b s o" style="padding:2px 8px" onclick="copyText(${esc(JSON.stringify(o.waybill))}).then(()=>toast('تم النسخ','ok')).catch(()=>toast('تعذّر النسخ'))">نسخ</button>`:'<span style="color:#b45309">لم يُدخل بعد — اضغط «تعديل بيانات الشحنة»</span>')}
    ${drow("الزبون",`${esc(o.customer_name)} · <span dir="ltr">${esc(o.customer_phone)}</span>`)}
    ${drow("الوجهة",esc((o.governorate||"")+(o.customer_address?" — "+o.customer_address:"")))}
    ${drow("المطلوب تحصيله (COD)",`<b>${money(o.total)}</b>`)}
    ${drow("أجور الشحن للشركة",money(o.shipping_cost))}
    ${drow("أجور محمَّلة على الزبون",money(o.delivery_fee))}
    ${drow("صافي الشحن",`<b class="${net<0?"dn":"up"}">${money(net)}</b>`)}
    ${drow("المستودع المصدر",esc((D.warehouses.find(w=>w.id===o.ship_warehouse)||{}).name||"—")+(o.stock_out?" · ✓ خرجت البضاعة":""))}
    ${drow("المنتجات",o.order_items.map(i=>esc(i.products?.name)+" ×"+i.qty).join("، "))}</div>
   <div class="capb">${next?`<button class="b" onclick="shipSet('${o.id}','${next}')">${shl(next)[3]} ${shl(next)[1]} ←</button>`:""}
     ${!closed&&cur!=="preparing"?`<button class="b o" onclick="shipSet('${o.id}','returned')">↩️ مرتجعة</button>`:""}
     ${cur==="delivered"?`<button class="b o" onclick="shipSet('${o.id}','returned')">↩️ تسجيل مرتجع</button>`:""}
     ${!closed&&cur==="preparing"?`<button class="b r" onclick="shipSet('${o.id}','cancelled')">❌ إلغاء الشحنة</button>`:""}</div>
   ${!closed?`<details class="capm"><summary>تغيير الحالة يدوياً</summary><div class="capb">${SHFLOW.filter(k=>k!==cur).map(k=>`<button class="b s o" onclick="shipSet('${o.id}','${k}')">${shl(k)[3]} ${shl(k)[1]}</button>`).join("")}</div></details>`:""}
   <div class="capb" style="margin-top:12px">${tu?`<a class="b s g" target="_blank" rel="noopener" style="text-decoration:none" href="${esc(tu)}">🔎 تتبع عند الشركة</a>`:""}<button class="b s o" onclick="shipEdit('${o.id}')">✏️ تعديل بيانات الشحنة</button><button class="b s o" onclick="shipLabel('${o.id}')">🏷 ملصق الشحن</button><a class="b s o" style="text-decoration:none" href="tel:${esc(o.customer_phone)}">📞 الزبون</a><a class="b s o" style="text-decoration:none" target="_blank" rel="noopener" href="${waUrl(o,waText(o))}">واتساب</a></div>
   ${(ev.data||[]).length?`<div class="dsec"><div class="dh">🕒 سجل الشحنة</div>${ev.data.map(e=>`<div class="mut" style="padding:3px 0"><span class="tag" style="background:${shl(e.ship_status)[2]}22;color:${shl(e.ship_status)[2]}">${shl(e.ship_status)[1]}</span> ${dt(e.created_at)}${e.note?" — "+esc(e.note):""}</div>`).join("")}</div>`:""}</div>`;
  $("modal").style.display="flex";
}
async function shipSet(id,st){
  const o=await fetchShipOrder(id); if(!o) return; let restock=false, note=null;
  if(st==="returned"||st==="cancelled"){
    const f=await askf(st==="returned"?"تسجيل شحنة مرتجعة":"إلغاء الشحنة",[{k:"n",l:"سبب أو ملاحظة (اختياري)",area:true}],"متابعة",{cls:"r"}); if(!f) return; note=f.n.trim()||null;
    if(o.stock_out){ const r=await ask3("هل عادت البضاعة فعلاً إلى المستودع؟",{title:"الجرد",yes:"نعم، أعدها للجرد",no:"لا، لا تُعد للجرد"}); if(r===null) return; restock=r }
  } else if(!await askc("تغيير حالة الشحنة #"+o.order_no+" إلى <b>"+shl(st)[1]+"</b>؟"+(st==="delivered"?"<br>سيُسجَّل الطلب مُسلَّماً ويدخل في الأرباح.":"")+(["handed","in_transit","at_branch","delivered"].includes(st)&&!o.stock_out?"<br>ستُخصم البضاعة من المستودع.":""),{title:"تحديث الشحنة",ok:"تأكيد"})) return;
  if(await run(sb.rpc("set_shipment_status_checked",{p_order:id,p_status:st,p_note:note,p_restock:restock,p_expected_status:o.ship_status,p_expected_stock_out:o.stock_out}),"تم تحديث الشحنة")){ await refresh(); openShip(id) }
}
async function shipEdit(id){
  const o=await fetchShipOrder(id); if(!o) return;
  const terminal=["delivered","returned","cancelled"].includes(o.status);
  const dispatchLocked=terminal||o.stock_out;
  $("modal").innerHTML=`<div class="sheet" style="max-width:560px"><div class="sh-h"><b>تعديل شحنة #${o.order_no}</b><button class="x" onclick="openShip('${id}')">${ic("x")}</button></div>
   <div class="row"><select id="sec" ${dispatchLocked?"disabled":""}>${D.carriers.filter(c=>c.active||c.id===o.carrier_id).map(c=>`<option value="${c.id}" ${c.id===o.carrier_id?"selected":""}>${esc(c.name)}</option>`).join("")}</select><input id="sew" value="${esc(o.waybill||"")}" placeholder="رقم البوليصة" dir="ltr"></div>
   <div class="row"><label class="pfl"><small>أجور الشحن للشركة</small><input id="sek" type="number" min="0" step="0.01" value="${o.shipping_cost}" ${terminal?"disabled":""}></label><label class="pfl"><small>أجور محمَّلة على الزبون</small><input id="sef" type="number" min="0" step="0.01" value="${o.delivery_fee}" ${terminal?"disabled":""}></label></div>
   <div class="row"><select id="sewh" ${dispatchLocked?"disabled":""}>${D.warehouses.map(w=>`<option value="${w.id}" ${w.id===o.ship_warehouse?"selected":""}>المستودع: ${esc(w.name)}</option>`).join("")}</select></div>
   <button class="b" style="width:100%" onclick="shipEditSave('${id}')">حفظ</button></div>`;
}
async function shipEditSave(id){
  const cost=parseFloat($("sek").value), fee=parseFloat($("sef").value); if(isNaN(cost)||cost<0||isNaN(fee)||fee<0) return toast("مبلغ غير صحيح","err");
  if(await run(sb.rpc("update_shipment",{p_order:id,p_carrier:$("sec").disabled?null:$("sec").value,p_waybill:$("sew").value.trim()||null,p_cost:$("sek").disabled?null:cost,p_fee:$("sef").disabled?null:fee,p_wh:$("sewh").disabled?null:$("sewh").value}),"تم الحفظ")){ await refresh(); openShip(id) }
}
async function shipLabel(id){
  const w=window.open("","_blank"); if(!w) return toast("اسمح بالنوافذ المنبثقة للطباعة");
  const o=await fetchShipOrder(id); if(!o||authGate.blocked||w.closed){w.close();return;}
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملصق شحنة #${o.order_no}</title><style>@page{size:A6;margin:6mm}body{font-family:Tahoma,Arial,sans-serif;margin:0;color:#000}.l{border:2px solid #000;border-radius:8px;padding:10px}h1{margin:0 0 4px;font-size:20px;text-align:center}.wb{font-size:26px;font-weight:800;text-align:center;letter-spacing:2px;border:2px dashed #000;padding:6px;margin:8px 0}.r{margin:5px 0;font-size:14px}.cod{font-size:22px;font-weight:800;text-align:center;background:#000;color:#fff;padding:6px;border-radius:6px;margin-top:8px}</style></head><body><div class="l">
   <h1>${esc(D.settings.business_name||"")} — ${esc(carName(o.carrier_id))}</h1><div class="wb" dir="ltr">${esc(o.waybill||"— بدون رقم —")}</div>
   <div class="r"><b>المستلم:</b> ${esc(o.customer_name)}</div><div class="r"><b>الهاتف:</b> <span dir="ltr">${esc(o.customer_phone)}</span></div>
   <div class="r"><b>الوجهة:</b> ${esc(o.governorate||"")}${o.customer_address?" — "+esc(o.customer_address):""}</div>
   <div class="r"><b>المحتويات:</b> ${o.order_items.map(i=>esc(i.products?.name)+" ×"+i.qty).join("، ")}</div>
   ${o.note?`<div class="r"><b>ملاحظة:</b> ${esc(o.note)}</div>`:""}<div class="r" style="font-size:12px">طلب #${o.order_no} · ${new Date(o.created_at).toLocaleDateString("ar-EG")}</div>
   <div class="cod">المطلوب تحصيله: ${money(o.total)}</div></div></body></html>`);
  printReport(w);
}
function printReport(w){
  w.document.close();
  setTimeout(()=>{if(!w.closed)w.print();},300);
}
/* ===== تبويب الشحن ===== */
let SHF={st:"open",q:"",car:"",mk:"",gov:"",per:"all"}, SHIPS=null, CPAYS=[], SHLOAD=0;
async function vCarriers(){ return vShip("carriers") }
async function vShip(mode,{quiet=false,signal}={}){
  mode=mode==="carriers"?"carriers":"ship";
  const who=ME;
  if(!quiet){
  $("main").innerHTML=`<div id="shbody"><p class="mut" style="text-align:center">جارٍ تحميل البيانات…</p></div>`;
  if(mode==="ship"&&globalThis.AdminMobile?.enabled()) AdminMobile.shippingLoading();
  }
  const my=++SHLOAD;
  const [o,p,b]=await Promise.all([sb.rpc("working_orders",{p_history_limit:1000}), sb.from("carrier_payments").select("*").order("created_at",{ascending:false}).limit(3000),sb.rpc("carrier_balances")].map(x=>signal&&x.abortSignal?x.abortSignal(signal):x));
  if(signal?.aborted||my!==SHLOAD||tab!==mode||who!==ME||authGate.blocked) return false;
  if(quiet&&(o.error||p.error||b.error))throw new Error('تعذّر تحميل الشحنات');
  if(o.error||p.error||b.error){ if(mode==="carriers"&&globalThis.AdminWorkspace?.full())return AdminWorkspace.loadError("شركات الشحن","carriers"); if(mode==="ship"&&globalThis.AdminMobile?.enabled()) return AdminMobile.shippingError(); $("shbody").innerHTML=`<div class="card" style="color:#b91c1c">${esc((o.error||p.error||b.error).message)}</div>`; return }
  SHIPS=(o.data||[]).filter(x=>x.fulfillment==="shipping"); CPAYS=p.data||[]; D.carrierBalances=b.data||[]; if(quiet&&!appRefresh.safe())return false;
  const y=scrollY; if(mode==="carriers") drawCarriers(); else drawShip(); if(quiet)scrollTo({top:y,behavior:'instant'}); return true;
}
const carBal=cid=>{const row=(D.carrierBalances||[]).find(x=>x.carrier_id===cid)||{};
  return Object.fromEntries(['col','fees','paid','owed','fly','pend','n','dl','rt'].map(k=>[k,Number(row[k]||0)]));};
const shFilt=()=>{ const isOpen=o=>!["delivered","returned","cancelled"].includes(o.ship_status||"preparing"), q=nrm(SHF.q), n=new Date(), d0=new Date(n.getFullYear(),n.getMonth(),n.getDate()).getTime();
  const from=SHF.per==="today"?d0:SHF.per==="week"?d0-6*864e5:SHF.per==="month"?new Date(n.getFullYear(),n.getMonth(),1).getTime():0;
  return (SHIPS||[]).filter(o=>(SHF.st==="all"||(SHF.st==="open"?isOpen(o):NS(o.ship_status)===SHF.st))&&(!SHF.car||o.carrier_id===SHF.car)&&(!SHF.mk||(SHF.mk==="none"?!o.marketer_id:o.marketer_id===SHF.mk))&&(!SHF.gov||o.governorate===SHF.gov)&&(!from||new Date(o.created_at).getTime()>=from)&&(!q||[o.customer_name,o.customer_phone,o.waybill,String(o.order_no),o.governorate,mname(o.marketer_id)].some(v=>nrm(v).includes(q)))) };
function drawCarriers(){
  if(!$("shbody")||!SHIPS) return;
  if(globalThis.AdminWorkspace?.full())return AdminWorkspace.carriers();
  const rows=D.carriers.map(c=>({c,b:carBal(c.id)})), T=rows.reduce((a,x)=>{a.owed+=x.b.owed;a.pend+=x.b.pend;a.col+=x.b.col;a.fees+=x.b.fees;a.paid+=x.b.paid;return a},{owed:0,pend:0,col:0,fees:0,paid:0});
  $("shbody").innerHTML=`<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin:0 0 10px"><h2 style="margin:0">🏢 شركات الشحن</h2><button class="b s" style="flex:0 0 auto" onclick="carEdit()">+ شركة</button></div>
    <div class="capsum"><div class="rem"><small>إجمالي ما لك عند الشركات</small><b class="${T.owed<0?"neg":""}">${money(T.owed)}</b></div><div><small>تحصيل معلّق (شحنات جارية)</small><b>${money(T.pend)}</b></div><div><small>حوّلته الشركات لك</small><b>${money(T.paid)}</b></div></div>
    <p class="mut" style="font-size:12.5px;margin:8px 0 0">«ما لك عند الشركة» = ما حصّلته من الزبائن − أجورها − ما حوّلته لك. «التحصيل المعلّق» مبالغ شحنات ما زالت في الطريق.</p></div>
    ${rows.length?rows.map(({c,b})=>`<div class="card capc ${c.active?"":"off"}"><div class="caph"><div class="cav">📦</div><div style="flex:1;min-width:0"><b style="font-size:17px">${esc(c.name)}</b>${c.active?"":' <span class="tag cancelled">موقوفة</span>'}<div class="mut" style="font-size:12px">${c.phone?'<span dir="ltr">'+esc(c.phone)+'</span> · ':""}${b.n} شحنة · ${b.dl} مُسلَّمة · ${b.rt} مرتجعة · ${b.fly} في الطريق</div></div></div>
     <div class="capst"><div class="rem" style="grid-column:1/-1"><small>المبلغ الذي لك عند ${esc(c.name)}</small><b class="${b.owed<0?"neg":""}" style="font-size:20px">${money(b.owed)}</b></div><div><small>مُحصَّل لدى الشركة</small><b>${money(b.col)}</b></div><div><small>أجورها</small><b>${money(b.fees)}</b></div><div><small>حوّلته لك</small><b>${money(b.paid)}</b></div><div><small>تحصيل معلّق</small><b>${money(b.pend)}</b></div></div>
     <div class="capb"><button class="b s" onclick="carPay('${c.id}')">💵 تسجيل تحويل</button><button class="b s o" onclick="carStatement('${c.id}')">📄 كشف حساب</button><button class="b s o" onclick="carPays('${c.id}')">🧾 التحويلات</button><button class="b s o" onclick="SHF.car='${c.id}';SHF.st='all';go('ship')">📦 شحناتها</button><button class="b s o" onclick="carEdit('${c.id}')">✏️ تعديل</button></div></div>`).join(""):'<div class="card mut" style="text-align:center">لا توجد شركات</div>'}`;
}
function drawShip(){
  if(!$("shbody")||!SHIPS) return;
  if(globalThis.AdminMobile?.enabled()) return AdminMobile.shipping();
  const isOpen=o=>!["delivered","returned","cancelled"].includes(o.ship_status||"preparing");
  const cnt={open:SHIPS.filter(isOpen).length}; SHS.forEach(([k])=>cnt[k]=SHIPS.filter(o=>NS(o.ship_status)===k).length);
  const tot=D.carriers.reduce((a,c)=>{const b=carBal(c.id);a.owed+=b.owed;a.pend+=b.pend;return a},{owed:0,pend:0});
  const stuck=SHIPS.filter(o=>["handed","in_transit","at_branch"].includes(o.ship_status)&&(Date.now()-new Date(o.status_at||o.created_at).getTime())>5*864e5).length;
  $("shbody").innerHTML=`<div class="kpis"><div class="kp"><div class="kpi" style="background:#e0f2fe">🚚</div><small>شحنات جارية</small><b>${cnt.open}</b></div><div class="kp"><div class="kpi" style="background:#fef3c7">⏳</div><small>تحصيل معلّق عند الشركات</small><b>${money(tot.pend)}</b></div><div class="kp"><div class="kpi" style="background:#ccfbf1">📦</div><small>إجمالي الشحنات</small><b>${SHIPS.length}</b></div></div>
   ${stuck?`<div class="card" style="background:#fffbeb;border:1px solid #fcd34d">⚠ <b>${stuck}</b> شحنة عند الشركة منذ أكثر من 5 أيام بلا تحديث — راجعها.</div>`:""}
   <div class="card"><h2 style="margin:0 0 8px">📦 طلبات الشحن (<span id="shcnt"></span>)</h2>
    <input placeholder="بحث: اسم الزبون، الموبايل، رقم البوليصة، رقم الطلب" value="${esc(SHF.q)}" oninput="SHF.q=this.value;drawShipList()" style="width:100%;margin-bottom:8px">
    <div class="chips"><button class="chip ${SHF.st==="open"?"on":""}" onclick="SHF.st='open';drawShip()">جارية (${cnt.open})</button><button class="chip ${SHF.st==="all"?"on":""}" onclick="SHF.st='all';drawShip()">الكل (${SHIPS.length})</button>${SHS.map(([k,l,c,i])=>`<button class="chip ${SHF.st===k?"on":""}" onclick="SHF.st='${k}';drawShip()">${i} ${l} (${cnt[k]})</button>`).join("")}</div>
    <div class="row" style="margin:8px 0 0"><select onchange="SHF.car=this.value;drawShip()"><option value="">كل الشركات</option>${D.carriers.map(c=>`<option value="${c.id}" ${SHF.car===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select>
     <select onchange="SHF.mk=this.value;drawShip()"><option value="">كل المسوّقات</option><option value="none" ${SHF.mk==="none"?"selected":""}>بدون مسوّقة</option>${D.marketers.map(m=>`<option value="${m.id}" ${SHF.mk===m.id?"selected":""}>${esc(m.name)}</option>`).join("")}</select></div>
    <div class="row" style="margin:6px 0 8px"><select onchange="SHF.gov=this.value;drawShip()"><option value="">كل المحافظات</option>${[...new Set(SHIPS.map(o=>o.governorate).filter(Boolean))].map(g=>`<option value="${esc(g)}" ${SHF.gov===g?"selected":""}>${esc(g)}</option>`).join("")}</select>
     <select onchange="SHF.per=this.value;drawShip()">${[["all","كل الأوقات"],["today","اليوم"],["week","آخر 7 أيام"],["month","هذا الشهر"]].map(([k,l])=>`<option value="${k}" ${SHF.per===k?"selected":""}>${l}</option>`).join("")}</select>
     <button class="chip" onclick="SHF={st:'open',q:'',car:'',mk:'',gov:'',per:'all'};drawShip()">إعادة ضبط ✕</button></div>
    <div id="shlist"></div></div>`;
  drawShipList();
}
function drawShipList(){
  if(!$("shlist")||!SHIPS) return;
  if(globalThis.AdminMobile?.enabled()) return AdminMobile.shippingList();
  const isOpen=o=>!["delivered","returned","cancelled"].includes(o.ship_status||"preparing"), list=shFilt();
  if($("shcnt")) $("shcnt").textContent=list.length;
  $("shlist").innerHTML=list.length?list.map(o=>{ const st=shl(o.ship_status), age=Math.floor((Date.now()-new Date(o.status_at||o.created_at).getTime())/864e5), net=Number(o.delivery_fee||0)-Number(o.shipping_cost||0), its=o.order_items||[], late=isOpen(o)&&NS(o.ship_status)==="handed"&&age>=5;
    return `<div class="shc" style="border-inline-start:5px solid ${st[2]}" onclick="openShip('${o.id}')">
    <div class="shc-h"><div class="shc-i" style="background:${st[2]}22" title="${st[1]}">${st[3]}</div><div style="flex:1;min-width:0"><b class="shc-n">${esc(o.customer_name)}</b><div class="mut" style="font-size:12px">طلب #${o.order_no} · ${dt(o.created_at)}</div></div><span class="tag" style="background:${st[2]}22;color:${st[2]};white-space:nowrap">${st[1]}</span></div>
    <div class="shc-g"><div><small>🏢 الشركة</small><b>${esc(carName(o.carrier_id))}</b></div><div><small>🧾 البوليصة</small><b dir="ltr">${esc(o.waybill||"—")}</b></div><div><small>📍 الوجهة</small><b>${esc(o.governorate||"—")}</b></div><div><small>📞 الموبايل</small><b dir="ltr">${esc(o.customer_phone||"—")}</b></div></div>
    <div class="shc-p">${its.map(i=>`<span>${esc(i.products?.name||"—")} ×${i.qty}</span>`).join("")}</div>
    <div class="shc-m"><div><small>المطلوب تحصيله</small><b>${money(o.total)}</b></div><div><small>أجور الشركة</small><b>${money(o.shipping_cost)}</b></div><div><small>صافي الشحن</small><b class="${net<0?"dn":"up"}">${money(net)}</b></div></div>
    <div class="mut" style="font-size:12px;margin-top:6px">${late?'<span style="color:#b45309">⚠ عند الشركة منذ '+age+' يوم</span>':isOpen(o)&&age>=1?"منذ "+age+" يوم في هذه الحالة":"آخر تحديث: "+dt(o.status_at||o.created_at)}${o.marketer_id?" · 👤 "+esc(mname(o.marketer_id)):""}</div></div>`}).join(""):'<p class="mut" style="text-align:center">لا توجد شحنات</p>';
}
async function carEdit(id){
  const c=id?D.carriers.find(x=>x.id===id):null;
  const f=await askf(c?"تعديل الشركة":"شركة شحن جديدة",[{k:"n",l:"اسم الشركة",v:c?.name||""},{k:"p",l:"هاتف الشركة (اختياري)",v:c?.phone||"",dir:"ltr"},{k:"u",l:"رابط التتبع (اختياري) — استخدم {no} مكان رقم البوليصة",v:c?.tracking_url||"",dir:"ltr",ph:"https://example.com/track?no={no}"}],"حفظ"); if(!f) return;
  if(!f.n.trim()) return toast("اسم الشركة مطلوب","err");
  const rec={name:f.n.trim(),phone:f.p.trim()||null,tracking_url:f.u.trim()||null};
  const ok=c?await run(sb.from("carriers").update(rec).eq("id",id),"تم الحفظ"):await run(sb.from("carriers").insert(rec),"تمت الإضافة");
  if(ok){ await loadAll(); tab==="carriers"?vCarriers():vShip() }
}
async function carPay(cid){
  const f=await askf("تسجيل تحويل من "+carName(cid),[{k:"a",l:"المبلغ الذي حوّلته الشركة لك",t:"number"},{k:"n",l:"ملاحظة (اختياري)"}],"تسجيل"); if(!f) return;
  const a=parseFloat(f.a); if(isNaN(a)||a<=0) return toast("مبلغ غير صحيح","err");
  if(await run(sb.rpc("add_carrier_payment",{p_carrier:cid,p_amount:a,p_note:f.n.trim()||null}),"تم تسجيل التحويل")) (tab==="carriers"?vCarriers():vShip());
}
async function carPays(cid){
  const who=ME,{data,error}=await sb.rpc("carrier_statement",{p_carrier:cid});
  if(who!==ME||authGate.blocked)return;
  if(error)return toast("تعذّر تحميل التحويلات: "+error.message);
  const L=data.payments, t=L.reduce((a,x)=>a+Number(x.amount),0);
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>تحويلات ${esc(carName(cid))}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div><div class="mut" style="margin-bottom:8px">العدد: <b>${L.length}</b> · المجموع: <b>${money(t)}</b></div>
   ${L.length?`<table><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr>${L.map(x=>`<tr><td>${dt(x.created_at)}</td><td><b>${money(x.amount)}</b></td><td>${esc(x.note)}</td><td><button class="b s r" onclick="carPayDel('${x.id}','${cid}')">حذف</button></td></tr>`).join("")}</table>`:'<p class="mut">لا توجد تحويلات</p>'}</div>`;
  $("modal").style.display="flex";
}
async function carPayDel(id,cid){ if(!await askc("سيزيد المستحق لك عند الشركة بقيمتها.",{title:"حذف التحويل؟",ok:"حذف",cls:"r"})) return;
  if(await run(sb.from("carrier_payments").delete().eq("id",id),"تم الحذف")){ if(await vShip(tab==="carriers"?"carriers":"ship"))carPays(cid); } }
async function carStatement(cid){
  const c=D.carriers.find(x=>x.id===cid);
  const w=window.open("","_blank"); if(!w) return toast("اسمح بالنوافذ المنبثقة لطباعة الكشف");
  w.document.write('<html lang="ar" dir="rtl"><body>جارٍ تحميل كشف الحساب الكامل…</body></html>');w.document.close();
  const who=ME,{data,error}=await sb.rpc("carrier_statement",{p_carrier:cid});
  if(error||who!==ME||authGate.blocked){w.close();if(error)toast("تعذّر تحميل الكشف: "+error.message);return;}
  if(w.closed)return;
  const L=data.orders,P=data.payments.slice().reverse(),b=data.balance;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب ${esc(c.name)}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin:8px 0 20px}th,td{border:1px solid #ccc;padding:6px;text-align:right;font-size:13px}th{background:#f3f3f3}.t{font-size:17px;font-weight:700;line-height:1.9}</style></head><body>
  <h1>${esc(D.settings.business_name||"")} — كشف حساب شركة الشحن: ${esc(c.name)}</h1><div>التاريخ: ${new Date().toLocaleDateString("ar-EG")}</div>
  <h2>الشحنات المنتهية</h2><table><tr><th>التاريخ</th><th>#</th><th>البوليصة</th><th>الزبون</th><th>الحالة</th><th>المحصَّل (COD)</th><th>أجور الشركة</th></tr>
  ${L.map(o=>`<tr><td>${dt(o.status_at)}</td><td>${o.order_no}</td><td dir="ltr">${esc(o.waybill||"")}</td><td>${esc(o.customer_name)}</td><td>${o.status==="delivered"?"مُسلَّمة":"مرتجعة"}</td><td>${o.status==="delivered"?money(o.total):"—"}</td><td>${money(o.shipping_cost)}</td></tr>`).join("")}</table>
  <h2>التحويلات المستلمة من الشركة</h2><table><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظة</th></tr>${P.map(x=>`<tr><td>${dt(x.created_at)}</td><td>${money(x.amount)}</td><td>${esc(x.note)}</td></tr>`).join("")}</table>
  <div class="t">المحصَّل لدى الشركة: ${money(b.col)} − أجورها: ${money(b.fees)} − ما حوّلته: ${money(b.paid)} = <u>المستحق لك: ${money(b.owed)}</u></div>
  </body></html>`);
  printReport(w);
}
/* ================= الربحية ================= */
let PF={ful:"",from:"",to:"",prod:"",mk:"",cap:"",gov:"",basis:"delivered",sort:"adm",preset:"30"}, PDATA=null, PLOAD=0;
const PPRE=[["today","اليوم"],["7","7 أيام"],["30","30 يوماً"],["month","هذا الشهر"],["lmonth","الشهر الماضي"],["year","هذه السنة"],["all","الكل"]];
const iso=d=>dayK(d);
function setPre(k){ const n=new Date(), t=new Date(n.getFullYear(),n.getMonth(),n.getDate()); PF.preset=k; PF.to=iso(t);
  if(k==="today") PF.from=iso(t); else if(k==="7") PF.from=iso(new Date(t-6*864e5)); else if(k==="30") PF.from=iso(new Date(t-29*864e5));
  else if(k==="month") PF.from=iso(new Date(n.getFullYear(),n.getMonth(),1));
  else if(k==="lmonth"){ PF.from=iso(new Date(n.getFullYear(),n.getMonth()-1,1)); PF.to=iso(new Date(n.getFullYear(),n.getMonth(),0)) }
  else if(k==="year") PF.from=iso(new Date(n.getFullYear(),0,1)); else { PF.from=""; PF.to="" }
  drawProfit() }
async function vProfit({quiet=false,signal}={}){
  quiet=quiet&&!!$("pbody");
  if(!PF.from&&PF.preset==="30") setPre("30");
  if(!quiet)$("main").innerHTML=`<div class="card"><h2 style="margin:0 0 8px">الربحية</h2><div id="pfbar"></div></div><div id="pbody"><p class="mut" style="text-align:center">جارٍ تحميل البيانات…</p></div>`;
  if(!quiet)globalThis.AdminWorkspace?.prepare('الربحية','pbody');
  const my=++PLOAD,who=ME;
  const {data,error}=await readPages(()=>sb.rpc("admin_profit_items")
    .order("created_at",{ascending:false}).order("order_id",{ascending:false}).order("item_id",{ascending:false}),signal);
  if(signal?.aborted||my!==PLOAD||who!==ME||tab!=="profit"||authGate.blocked||!ME) return false;
  if(quiet&&!appRefresh.safe())return false;
  if(error){ if(quiet)throw error; if(globalThis.AdminWorkspace?.full())return AdminWorkspace.loadError('الربحية','profit'); $("pbody").innerHTML=`<div class="card" style="color:#b91c1c">${esc(error.message)}</div>`; return }
  PDATA=data.map(r=>({...r,qty:Number(r.qty),unit_price:Number(r.unit_price),capital:Number(r.capital),cost:Number(r.cost),delivery_fee:Number(r.delivery_fee)})); const y=scrollY;drawProfit();if(quiet)scrollTo({top:y,behavior:"instant"});return true;
}
function pfBar(){
  const opt=(arr,sel,empty)=>`<option value="">${empty}</option>`+arr.map(([v,l])=>`<option value="${esc(v)}" ${sel===v?"selected":""}>${esc(l)}</option>`).join("");
  const govs=[...new Set((PDATA||[]).map(r=>r.governorate).filter(Boolean))];
  $("pfbar").innerHTML=`<div class="chips">${PPRE.map(([k,l])=>`<button class="chip ${PF.preset===k?"on":""}" onclick="setPre('${k}')">${l}</button>`).join("")}</div>
   <div class="row" style="margin:8px 0 0"><label class="pfl"><small>من تاريخ</small><input type="date" value="${PF.from}" onchange="PF.from=this.value;PF.preset='custom';drawProfit()"></label><label class="pfl"><small>إلى تاريخ</small><input type="date" value="${PF.to}" onchange="PF.to=this.value;PF.preset='custom';drawProfit()"></label></div>
   <div class="row" style="margin:6px 0 0"><select onchange="PF.prod=this.value;drawProfit()">${opt(D.products.map(p=>[p.id,p.name]),PF.prod,"كل المنتجات")}</select>
    <select onchange="PF.mk=this.value;drawProfit()"><option value="">كل المسوّقات</option><option value="none" ${PF.mk==="none"?"selected":""}>بدون مسوّقة</option>${D.marketers.map(m=>`<option value="${m.id}" ${PF.mk===m.id?"selected":""}>${esc(m.name)}</option>`).join("")}</select></div>
   <div class="row" style="margin:6px 0 0"><select onchange="PF.cap=this.value;drawProfit()">${opt(D.captains.map(c=>[c.id,c.name]),PF.cap,"كل الكباتن")}</select>
    <select onchange="PF.gov=this.value;drawProfit()">${opt(govs.map(g=>[g,g]),PF.gov,"كل المحافظات")}</select>
    <select onchange="PF.ful=this.value;drawProfit()"><option value="">توصيل وشحن</option><option value="delivery" ${PF.ful==="delivery"?"selected":""}>🚚 توصيل فقط</option><option value="shipping" ${PF.ful==="shipping"?"selected":""}>📦 شحن فقط</option></select>
    <select onchange="PF.basis=this.value;drawProfit()"><option value="delivered" ${PF.basis==="delivered"?"selected":""}>الأرباح المحقَّقة (المسلَّمة)</option><option value="all" ${PF.basis==="all"?"selected":""}>تقديري (يشمل الطلبات المفتوحة)</option></select></div>
   <div style="margin-top:8px"><button class="chip" onclick="PF={ful:'',from:'',to:'',prod:'',mk:'',cap:'',gov:'',basis:'delivered',sort:'adm',preset:'30'};setPre('30')">إعادة ضبط ✕</button> <button class="chip" onclick="pfCsv()">⬇ تصدير Excel/CSV</button></div>`;
}
function pfRows(){
  const f=PF.from?new Date(PF.from+"T00:00:00").getTime():0, t=PF.to?new Date(PF.to+"T23:59:59").getTime():Infinity;
  const open=["new","assigned","in_delivery","no_answer","closed","other"];
  return (PDATA||[]).filter(r=>{
    const isD=r.status==="delivered"; if(PF.basis==="delivered"&&!isD) return false; if(!isD&&!open.includes(r.status)) return false;
    const ts=new Date(isD?(r.delivered_at||r.created_at):r.created_at).getTime(); if(ts<f||ts>t) return false;
    return (!PF.prod||r.product_id===PF.prod)&&(!PF.mk||(PF.mk==="none"?!r.marketer_id:r.marketer_id===PF.mk))&&(!PF.cap||r.captain_id===PF.cap)&&(!PF.gov||r.governorate===PF.gov)&&(!PF.ful||r.fulfillment===PF.ful) });
}
const pv=r=>{ const shp=(r.first_item&&r.fulfillment==="shipping")?(r.delivery_fee-r.shipping_cost):0; return {rev:r.qty*r.unit_price,cst:r.qty*r.cost,adm:r.qty*(r.capital-r.cost)+shp,mkp:r.qty*(r.unit_price-r.capital),shp} };
function pfAgg(rows,keyF,labF){ const m={}; rows.forEach(r=>{ const k=keyF(r); const x=m[k]=m[k]||{k,l:labF(r),q:0,o:new Set(),rev:0,cst:0,adm:0,mkp:0}; const v=pv(r); x.q+=r.qty; x.o.add(r.order_id); x.rev+=v.rev; x.cst+=v.cst; x.adm+=v.adm; x.mkp+=v.mkp }); return Object.values(m).sort((a,b)=>b[PF.sort]-a[PF.sort]) }
const sg2=v=>`<span class="${v>0?"up":v<0?"dn":""}">${v>0?"+":""}${money(v)}</span>`;
function pfTable(title,rows,first){
  if(!rows.length) return "";
  return `<div class="card"><h3 style="margin:0 0 8px">${title}</h3><div class="tw"><table><tr><th>${first}</th><th>طلبات</th><th>قطع</th><th>المبيعات</th><th>التكلفة</th><th>ربح الإدارة</th><th>الهامش</th><th>ربح المسوّقات</th></tr>
  ${rows.map(x=>`<tr><td><b>${x.l}</b></td><td>${x.o.size}</td><td>${x.q}</td><td>${money(x.rev)}</td><td>${money(x.cst)}</td><td><b>${sg2(x.adm)}</b></td><td>${pct(x.adm,x.rev)}%</td><td>${money(x.mkp)}</td></tr>`).join("")}</table></div></div>`;
}
function drawProfit(){
  if(globalThis.AdminWorkspace?.full()&&PDATA&&$('pbody'))return AdminWorkspace.profit();
  if(!PDATA||!$("pbody")) return; pfBar();
  const rows=pfRows(), T=rows.reduce((a,r)=>{const v=pv(r);a.rev+=v.rev;a.cst+=v.cst;a.adm+=v.adm;a.mkp+=v.mkp;return a},{rev:0,cst:0,adm:0,mkp:0});
  const ords=new Set(rows.map(r=>r.order_id)), fee=rows.filter(r=>r.first_item&&r.fulfillment!=="shipping").reduce((a,r)=>a+r.delivery_fee,0), shipRows=rows.filter(r=>r.first_item&&r.fulfillment==="shipping"), shipCost=shipRows.reduce((a,r)=>a+r.shipping_cost,0);
  const ff=PF.from?new Date(PF.from+"T00:00:00").getTime():0, tt=PF.to?new Date(PF.to+"T23:59:59").getTime():Infinity;
  const retRows=(PDATA||[]).filter(r=>r.first_item&&r.fulfillment==="shipping"&&r.status==="returned"&&(!PF.ful||PF.ful==="shipping")&&(!PF.prod||r.product_id===PF.prod)&&(!PF.cap||r.captain_id===PF.cap)&&(!PF.mk||(PF.mk==="none"?!r.marketer_id:r.marketer_id===PF.mk))&&(!PF.gov||r.governorate===PF.gov)&&new Date(r.created_at).getTime()>=ff&&new Date(r.created_at).getTime()<=tt), retLoss=PF.basis==="delivered"?retRows.reduce((a,r)=>a+r.shipping_cost,0):0; T.adm-=retLoss;
  const noCost=D.products.filter(p=>Number(p.cost||0)===0&&p.active);
  const est=PF.basis==="all";
  const kp=(ic2,l,v,c,sub)=>`<div class="kp"><div class="kpi" style="background:${c}">${ic2}</div><small>${l}</small><b>${v}</b>${sub?`<small>${sub}</small>`:""}</div>`;
  // daily
  const dayOf=r=>dayK(r.status==="delivered"?(r.delivered_at||r.created_at):r.created_at), dm={};
  rows.forEach(r=>{const k=dayOf(r),v=pv(r),x=dm[k]=dm[k]||{a:0,m:0}; x.a+=v.adm; x.m+=v.mkp});
  const ks=Object.keys(dm).sort(), mx=Math.max(1,...ks.map(k=>Math.max(dm[k].a,0)+Math.max(dm[k].m,0)));
  const chart=ks.length?`<div class="bars">${ks.map((k,i)=>{const x=dm[k],a=Math.max(x.a,0),m=Math.max(x.m,0);return `<div class="bc" title="${k}\nربح الإدارة ${money(x.a)}\nربح المسوّقات ${money(x.m)}"><div class="bb"><div style="width:100%;height:${(a+m)/mx*100}%;display:flex;flex-direction:column;justify-content:flex-end;min-height:2px"><div style="height:${(a+m)?m/(a+m)*100:0}%;background:#f9a8d4;border-radius:4px 4px 0 0"></div><div style="height:${(a+m)?a/(a+m)*100:0}%;background:#0f766e"></div></div></div>${ks.length<=14||i%Math.ceil(ks.length/10)===0?`<span>${k.slice(8)}/${k.slice(5,7)}</span>`:"<span></span>"}</div>`}).join("")}</div><div class="lg"><span><i style="background:#0f766e"></i>ربح الإدارة</span><span><i style="background:#f9a8d4"></i>ربح المسوّقات</span></div>`:'<p class="mut">لا بيانات ضمن هذا الفلتر</p>';
  // product aggs and orders
  const byP=pfAgg(rows,r=>r.product_id,r=>esc(r.product_name)), byM=pfAgg(rows,r=>r.marketer_id||"-",r=>r.marketer_id?esc(mname(r.marketer_id)):"بدون مسوّقة"),
    byC=pfAgg(rows,r=>r.captain_id||"-",r=>r.captain_id?esc(cname(r.captain_id)):"غير مُسنَد"), byG=pfAgg(rows,r=>r.governorate||"-",r=>esc(r.governorate||"غير محددة"));
  const byMonth=pfAgg(rows,r=>dayOf(r).slice(0,7),r=>dayOf(r).slice(0,7)).sort((a,b)=>a.k<b.k?1:-1);
  const byO={}; rows.forEach(r=>{const x=byO[r.order_id]=byO[r.order_id]||{n:r.order_no,adm:0,rev:0,mk:r.marketer_id,st:r.status}; const v=pv(r); x.adm+=v.adm; x.rev+=v.rev});
  const oa=Object.values(byO).sort((a,b)=>b.adm-a.adm), top=oa.slice(0,5), worst=oa.filter(x=>x.adm<=0).slice(-5);
  const sortBtn=`<div class="chips" style="margin:0 0 10px"><span class="mut">ترتيب الجداول حسب:</span>${[["adm","ربح الإدارة"],["rev","المبيعات"],["mkp","ربح المسوّقات"],["q","القطع"]].map(([k,l])=>`<button class="chip ${PF.sort===k?"on":""}" onclick="PF.sort='${k}';drawProfit()">${l}</button>`).join("")}</div>`;
  $("pbody").innerHTML=`${noCost.length?`<div class="card" style="background:#fffbeb;border:1px solid #fcd34d"><b>⚠ ${noCost.length} منتج بلا «رأس مال التاجر»</b><div class="mut" style="font-size:13px">أدخل تكلفتها من تبويب «المنتجات» ليظهر ربحك بدقة؛ حالياً يُحسب ربحك عليها كامل رأس مال المسوّقة: ${noCost.slice(0,5).map(p=>esc(p.name)).join("، ")}${noCost.length>5?"…":""}</div></div>`:""}
   <div class="kpis">
    ${kp("💎",est?"ربح الإدارة المتوقع":"صافي ربح الإدارة",`<span class="${T.adm<0?"dn":"up"}">${money(T.adm)}</span>`,"#ccfbf1","هامش "+pct(T.adm,T.rev)+"% من المبيعات")}
    ${kp("💰","إجمالي المبيعات",money(T.rev),"#e0f2fe",ords.size+" طلب")}
    ${kp("🏭","تكلفة البضاعة (رأس مال التاجر)",money(T.cst),"#e0e7ff","")}
    ${kp("🛍️","أرباح المسوّقات",money(T.mkp),"#fce7f3","من فروقات البيع")}
    ${kp("🚚","أجور التوصيل (للكباتن)",money(fee),"#ffedd5","ليست من ربحك")}
    ${shipRows.length||retLoss?kp("📦","تكلفة الشحن (مخصومة)",money(shipCost),"#ffedd5",shipRows.length+" شحنة"):""}${retLoss?kp("↩️","خسارة مرتجعات الشحن",`<span class="dn">${money(retLoss)}</span>`,"#fee2e2",retRows.length+" مرتجعة"):""}
    ${kp("📊","متوسط ربح الطلب",money(ords.size?T.adm/ords.size:0),"#dcfce7","للإدارة")}</div>
   <div class="card"><h3 style="margin:0 0 4px">📈 الربح اليومي</h3><div class="mut" style="font-size:12px;margin-bottom:8px">${est?"حسب تاريخ إنشاء الطلب":"حسب تاريخ التسليم"} · ربح الإدارة = رأس مال المسوّقة − رأس مال التاجر · ربح المسوّقة = سعر البيع − رأس مال المسوّقة</div>${chart}</div>
   <div class="card" style="background:#f8fafc"><h3 style="margin:0 0 8px">🧮 كيف يُحسب الربح؟</h3><div class="flow"><div><small>سعر البيع للزبون</small><b>${money(T.rev)}</b></div><i>−</i><div><small>حصة المسوّقات</small><b>${money(T.mkp)}</b></div><i>−</i><div><small>تكلفة البضاعة</small><b>${money(T.cst)}</b></div><i>=</i><div class="rem"><small>صافي ربحك</small><b>${money(T.adm)}</b></div></div></div>
   ${sortBtn}${pfTable("🏆 الربح حسب المنتج",byP,"المنتج")}${pfTable("🛍️ الربح حسب المسوّقة",byM,"المسوّقة")}${pfTable("🚚 الربح حسب الكابتن",byC,"الكابتن")}${pfTable("📍 الربح حسب المحافظة",byG,"المحافظة")}${pfTable("🗓️ الربح الشهري",byMonth,"الشهر")}
   <div class="sgrid">${top.length?`<div class="card"><h3 style="margin:0 0 8px">⭐ أربح الطلبات</h3>${top.map(x=>`<div class="dr"><span class="dl">#${x.n}${x.mk?" · "+esc(mname(x.mk)):""}</span><span class="dv2">${sg2(x.adm)}</span></div>`).join("")}</div>`:""}${worst.length?`<div class="card"><h3 style="margin:0 0 8px">⚠ طلبات بلا ربح أو بخسارة</h3>${worst.map(x=>`<div class="dr"><span class="dl">#${x.n}</span><span class="dv2">${sg2(x.adm)}</span></div>`).join("")}</div>`:""}</div>`;
}
async function pfCsv(){
  const rows=pfRows(); if(!rows.length) return toast("لا بيانات للتصدير");
  const h=["رقم الطلب","الحالة","التاريخ","المنتج","المسوّقة","الكابتن","المحافظة","الكمية","سعر البيع","رأس مال المسوّقة","رأس مال التاجر","المبيعات","التكلفة","ربح الإدارة","ربح المسوّقة"];
  const q=(value)=>{
    const text=String(value??"");
    const safe=typeof value==="string"&&/^[\s\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+@-]/u.test(text)?"'"+text:text;
    return '"'+safe.replace(/"/g,'""')+'"';
  };
  const lines=[h.map(q).join(",")].concat(rows.map(r=>{const v=pv(r);return [r.order_no,ST[r.status]||r.status,dayK(r.status==="delivered"?(r.delivered_at||r.created_at):r.created_at),r.product_name,r.marketer_id?mname(r.marketer_id):"",r.captain_id?cname(r.captain_id):"",r.governorate||"",r.qty,r.unit_price,r.capital,r.cost,v.rev,v.cst,v.adm,v.mkp].map(q).join(",")}));
  try{ await saveCsv("profit-"+dayK(new Date())+".csv", "\ufeff"+lines.join("\n")); toast("تم حفظ الملف","ok") }catch(e){ toast(e.message||"تعذّر حفظ الملف") }
}
/* ================= إحصائيات عامة ================= */
let STP="30", SDATA=null, SLOAD=0;
const SPER=[["today","اليوم"],["7","7 أيام"],["30","30 يوماً"],["month","هذا الشهر"],["all","الكل"]];
const WD=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
const pct=(a,b)=>b?Math.round(a/b*100):0;
const dayK=d=>{const x=new Date(d);return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0")};
async function vStats({quiet=false,signal}={}){
  quiet=quiet&&!!$("sbody");
  if(!quiet)$("main").innerHTML=`<div class="card"><h2 style="margin:0 0 8px">إحصائيات عامة</h2><div class="chips" id="spc"></div><div class="mut" id="sinfo" style="font-size:12px"></div></div><div id="sbody"><p class="mut" style="text-align:center">جارٍ تحميل البيانات…</p></div>`;
  if(!quiet)globalThis.AdminWorkspace?.prepare('إحصائيات عامة','sbody');
  const my=++SLOAD,who=ME;
  const [o,p,st]=await Promise.all([
    readPages(()=>sb.from("orders").select("id,order_no,status,created_at,delivered_at,total,items_total,list_total,delivery_fee,governorate,marketer_id,captain_id,customer_name,customer_phone,order_items(qty,unit_price,list_price,products(name))").order("created_at",{ascending:false}).order("id"),signal),
    readPages(()=>sb.from("order_profits").select("order_id,marketer_id,capital,profit").order("order_id"),signal),
    readPages(()=>sb.from("stock").select("qty,warehouse_id,product_id,products(name)").order("warehouse_id").order("product_id"),signal)]);
  if(signal?.aborted||my!==SLOAD||who!==ME||tab!=="stats"||authGate.blocked||!ME) return false;
  if(quiet&&!appRefresh.safe())return false;
  if(o.error){if(quiet)throw o.error;if(globalThis.AdminWorkspace?.full())return AdminWorkspace.loadError('إحصائيات عامة','stats'); $("sbody").innerHTML=`<div class="card" style="color:#b91c1c">${esc(o.error.message)}</div>`; return }
  const pf={}; (p.data||[]).forEach(x=>pf[x.order_id]=x);
  SDATA={orders:o.data,pf,stock:st.data||[],pfAvailable:!p.error,stockAvailable:!st.error};const y=scrollY; drawStats();if(quiet)scrollTo({top:y,behavior:"instant"});return true;
}
function drawStats(){
  if(globalThis.AdminWorkspace?.full()&&SDATA&&$('sbody'))return AdminWorkspace.stats();
  if(!SDATA||!$("sbody")) return;
  $("spc").innerHTML=SPER.map(([k,l])=>`<button class="chip ${STP===k?"on":""}" onclick="STP='${k}';drawStats()">${l}</button>`).join("");
  const now=new Date(), d0=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  let from=0,len=0; if(STP==="today"){from=d0;len=1} else if(STP==="7"){from=d0-6*864e5;len=7} else if(STP==="30"){from=d0-29*864e5;len=30} else if(STP==="month"){from=new Date(now.getFullYear(),now.getMonth(),1).getTime();len=Math.round((d0-from)/864e5)+1}
  const to=now.getTime(), prevFrom=from?from-(to-from):0;
  const all=SDATA.orders, inP=o=>!from||new Date(o.created_at).getTime()>=from;
  const cur=all.filter(inP), prev=from?all.filter(o=>{const t=new Date(o.created_at).getTime();return t>=prevFrom&&t<from}):[];
  const sum=(arr)=>{ const dl=arr.filter(o=>o.status==="delivered");
    const sales=dl.reduce((a,o)=>a+Number(o.items_total),0), fee=dl.reduce((a,o)=>a+Number(o.delivery_fee),0), mk=dl.reduce((a,o)=>a+Number((SDATA.pf[o.id]||{}).profit||0),0);
    const cap=dl.reduce((a,o)=>a+Number((SDATA.pf[o.id]||{}).capital||o.list_total||0),0);
    const canc=arr.filter(o=>o.status==="cancelled"||o.status==="returned").length;
    return {n:arr.length,dl:dl.length,sales,fee,mk,cap,canc,rate:pct(dl.length,arr.length-arr.filter(o=>o.status==="cancelled").length),avg:dl.length?sales/dl.length:0} };
  const A=sum(cur), B=sum(prev);
  const dlt=(a,b)=>{ if(!from||!b) return ""; const d=Math.round((a-b)/b*100); return `<i class="dl2 ${d>0?"up":d<0?"dn":""}">${d>0?"▲":d<0?"▼":"•"} ${Math.abs(d)}%</i>` };
  const kpi=(ic2,l,v,d,c)=>`<div class="kp"><div class="kpi" style="background:${c}">${ic2}</div><small>${l}</small><b>${v}</b>${d||""}</div>`;
  // trend
  const days=len||Math.min(60,Math.max(14,Math.round((to-new Date(all.length?all[all.length-1].created_at:to).getTime())/864e5)+1));
  const keys=[]; for(let i=days-1;i>=0;i--) keys.push(dayK(d0-i*864e5));
  const byDay={}; keys.forEach(k=>byDay[k]={n:0,d:0}); all.forEach(o=>{const k=dayK(o.created_at); if(byDay[k]){ byDay[k].n++; if(o.status==="delivered") byDay[k].d++ }});
  const mxd=Math.max(1,...keys.map(k=>byDay[k].n));
  const trend=`<div class="bars">${keys.map((k,i)=>{const v=byDay[k];return `<div class="bc" title="${k}: ${v.n} طلب (${v.d} مسلَّم)"><div class="bb"><div class="b1" style="height:${v.n/mxd*100}%"><div class="b2" style="height:${v.n?v.d/v.n*100:0}%"></div></div></div>${keys.length<=14||i%Math.ceil(keys.length/10)===0?`<span>${k.slice(8)}/${k.slice(5,7)}</span>`:"<span></span>"}</div>`}).join("")}</div>
    <div class="lg"><span><i style="background:#99f6e4"></i>كل الطلبات</span><span><i style="background:#0f766e"></i>المسلَّمة</span></div>`;
  // status donut
  const stc={}; cur.forEach(o=>stc[o.status]=(stc[o.status]||0)+1);
  let acc=0; const segs=Object.keys(stc).map(k=>{const a=acc,b=acc+stc[k]/cur.length*100;acc=b;return `${SCOL[k]||"#94a3b8"} ${a}% ${b}%`});
  const donut=cur.length?`<div class="dn2"><div class="ring" style="background:conic-gradient(${segs.join(",")})"><div><b>${cur.length}</b><small>طلب</small></div></div>
    <div class="dlg2">${Object.keys(stc).sort((a,b)=>stc[b]-stc[a]).map(k=>`<div><i style="background:${SCOL[k]||"#94a3b8"}"></i>${ST[k]||k}<b>${stc[k]}</b><small>${pct(stc[k],cur.length)}%</small></div>`).join("")}</div></div>`:'<p class="mut">لا طلبات في هذه الفترة</p>';
  const hb=(rows,color,fmt)=>{ const mx=Math.max(1,...rows.map(r=>r.v)); return rows.length?rows.map(r=>`<div class="hb"><div class="hl"><span>${r.l}</span><b>${fmt?fmt(r.v):r.v}</b></div><div class="ht"><div style="width:${r.v/mx*100}%;background:${color}"></div></div>${r.s?`<small class="mut">${r.s}</small>`:""}</div>`).join(""):'<p class="mut">لا بيانات</p>' };
  const dl=cur.filter(o=>o.status==="delivered");
  // products
  const pr={}; dl.forEach(o=>o.order_items.forEach(i=>{const n=i.products?.name||"—"; const x=pr[n]=pr[n]||{q:0,r:0}; x.q+=i.qty; x.r+=i.qty*Number(i.unit_price)}));
  const topP=Object.entries(pr).sort((a,b)=>b[1].q-a[1].q).slice(0,6).map(([n,x])=>({l:esc(n),v:x.q,s:"إيراد "+money(x.r)}));
  // marketers
  const mkr={}; dl.forEach(o=>{ if(!o.marketer_id) return; const x=mkr[o.marketer_id]=mkr[o.marketer_id]||{n:0,p:0}; x.n++; x.p+=Number((SDATA.pf[o.id]||{}).profit||0) });
  const topM=Object.entries(mkr).sort((a,b)=>b[1].n-a[1].n).slice(0,6).map(([id,x])=>({l:esc(mname(id)),v:x.n,s:"ربحها "+money(x.p)}));
  // captains
  const cpr={}; cur.forEach(o=>{ if(!o.captain_id) return; const x=cpr[o.captain_id]=cpr[o.captain_id]||{t:0,d:0}; x.t++; if(o.status==="delivered") x.d++ });
  const topC=Object.entries(cpr).sort((a,b)=>b[1].d-a[1].d).slice(0,6).map(([id,x])=>({l:esc(cname(id)),v:x.d,s:"من "+x.t+" طلب · نسبة التسليم "+pct(x.d,x.t)+"%"}));
  // governorates
  const gv={}; cur.forEach(o=>{const g=o.governorate||"غير محددة"; gv[g]=(gv[g]||0)+1});
  const topG=Object.entries(gv).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([g,n])=>({l:esc(g),v:n,s:pct(n,cur.length)+"% من الطلبات"}));
  // weekday
  const wd=Array(7).fill(0); cur.forEach(o=>wd[new Date(o.created_at).getDay()]++);
  const mw=Math.max(1,...wd), bestWd=wd.indexOf(Math.max(...wd));
  const wdc=`<div class="bars sm">${wd.map((v,i)=>`<div class="bc"><b style="font-size:11px">${v||""}</b><div class="bb"><div class="b1" style="height:${v/mw*100}%;background:${i===bestWd&&v?"#0f766e":"#99f6e4"}"></div></div><span>${WD[i].replace("ال","")}</span></div>`).join("")}</div>`;
  // customers
  const first={}; all.slice().reverse().forEach(o=>{const k=normPh(o.customer_phone); if(k&&!first[k]) first[k]=o.created_at});
  const custCur={}; cur.forEach(o=>{const k=normPh(o.customer_phone); if(k) (custCur[k]=custCur[k]||{name:o.customer_name,n:0}).n++});
  const ck=Object.keys(custCur), newC=ck.filter(k=>!from||new Date(first[k]).getTime()>=from).length;
  const topCust=Object.entries(custCur).sort((a,b)=>b[1].n-a[1].n).slice(0,5).filter(x=>x[1].n>1).map(([k,x])=>({l:esc(x.name),v:x.n,s:k}));
  // stock
  const low=Number(D.settings.low_stock||3), stk={}; SDATA.stock.forEach(r=>{const n=r.products?.name||"—"; stk[n]=(stk[n]||0)+r.qty});
  const lowL=Object.entries(stk).filter(([n,q])=>q<=low).sort((a,b)=>a[1]-b[1]).slice(0,6), units=Object.values(stk).reduce((a,q)=>a+Math.max(q,0),0);
  const owed=(D.balances||[]).reduce((a,b)=>a+Number(b.balance||0),0);
  const sec=(t,b,w)=>`<div class="card ${w?"sw":""}"><h3 style="margin:0 0 10px">${t}</h3>${b}</div>`;
  $("sinfo").textContent=(from?"من "+new Date(from).toLocaleDateString("ar-EG")+" حتى اليوم · ":"كل الفترة · ")+"المبالغ تخص الطلبات المسلَّمة ضمن الفترة"+(from?" · النسب المئوية مقارنة بالفترة السابقة المماثلة":"");
  $("sbody").innerHTML=`<div class="kpis">
    ${kpi("📦","إجمالي الطلبات",A.n,dlt(A.n,B.n),"#e0f2fe")}${kpi("✅","طلبات مسلَّمة",A.dl,dlt(A.dl,B.dl),"#dcfce7")}${kpi("🎯","نسبة التسليم",A.rate+"%",from?dlt(A.rate,B.rate):"","#fef3c7")}
    ${kpi("💰","إجمالي المبيعات",money(A.sales),dlt(A.sales,B.sales),"#ccfbf1")}${kpi("🏢","حصة الإدارة (رأس المال)",money(A.cap),dlt(A.cap,B.cap),"#e0e7ff")}${kpi("🛍️","أرباح المسوّقات",money(A.mk),dlt(A.mk,B.mk),"#fce7f3")}
    ${kpi("🚚","أجور التوصيل",money(A.fee),dlt(A.fee,B.fee),"#ffedd5")}${kpi("🧮","متوسط قيمة الطلب",money(A.avg),dlt(A.avg,B.avg),"#f1f5f9")}${kpi("↩️","ملغى / مرتجع",A.canc,"","#fee2e2")}</div>
  ${sec("📈 الطلبات يومياً (آخر "+keys.length+" يوماً)",trend,1)}
  <div class="sgrid">${sec("🥧 توزيع الحالات",donut)}${sec("📅 أيام الأسبوع الأكثر نشاطاً",wdc+(cur.length?`<p class="mut" style="margin:6px 0 0">الأنشط: <b>${WD[bestWd]}</b></p>`:""))}</div>
  <div class="sgrid">${sec("🏆 المنتجات الأكثر مبيعاً",hb(topP,"#0f766e",v=>v+" قطعة"))}${sec("🌟 أفضل المسوّقات",hb(topM,"#db2777",v=>v+" طلب"))}</div>
  <div class="sgrid">${sec("🚚 أداء الكباتن",hb(topC,"#2563eb",v=>v+" مسلَّم"))}${sec("📍 الطلبات حسب المحافظة",hb(topG,"#f59e0b",v=>v+" طلب"))}</div>
  <div class="sgrid">${sec("👥 العملاء",`<div class="capsum"><div><small>عملاء الفترة</small><b>${ck.length}</b></div><div><small>عملاء جدد</small><b>${newC}</b></div><div><small>عملاء عائدون</small><b>${ck.length-newC}</b></div></div>${topCust.length?'<h4 style="margin:12px 0 4px">الأكثر تكراراً للطلب</h4>'+hb(topCust,"#7c3aed",v=>v+" طلب"):""}`)}
  ${sec("🏬 المخزون والمستحقات",`<div class="capsum"><div><small>إجمالي القطع بالمخزون</small><b>${units}</b></div><div><small>أصناف منخفضة</small><b class="${lowL.length?"neg":""}">${lowL.length}</b></div><div class="rem"><small>مستحق على الكباتن</small><b>${money(owed)}</b></div></div>${lowL.length?'<h4 style="margin:12px 0 4px">تحتاج تعبئة</h4>'+lowL.map(([n,q])=>`<div class="dr"><span class="dl">${esc(n)}</span><span class="dv2 ${q<=0?"neg":""}">${q} قطعة</span></div>`).join(""):""}`)}</div>`;
}
/* ================= العملاء (أرشيف حسب رقم الموبايل) ================= */
const normPh=p=>{ let d=String(p||"").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/\D/g,"");
  if(!d) return ""; if(d.startsWith("00963")) return "0"+d.slice(5); if(d.startsWith("963")) return "0"+d.slice(3); if(d.length===9&&d[0]==="9") return "0"+d; return d };
let CUS={rows:null,q:""}, CLOAD=0;
async function vCustomers({quiet=false,signal}={}){
  quiet=quiet&&!!$("clist");
  if(!quiet)$("main").innerHTML=`<div class="card"><h2>العملاء</h2><input id="cq" placeholder="بحث: الاسم أو رقم الموبايل أو المسوّقة" value="${esc(CUS.q)}" oninput="CUS.q=this.value;drawCustomers()"><div id="csum" class="mut" style="margin:8px 0"></div></div><div id="clist"><p class="mut" style="text-align:center">جارٍ التحميل…</p></div>`;
  const my=++CLOAD,who=ME;
  const {data,error}=await readPages(()=>sb.from("orders").select("id,order_no,customer_name,customer_phone,marketer_id,status,total,created_at,governorate,order_items(qty,products(name))").order("created_at",{ascending:false}).order("id"),signal);
  if(signal?.aborted||my!==CLOAD||who!==ME||tab!=="customers"||authGate.blocked||!ME) return false;
  if(quiet&&!appRefresh.safe())return false;
  if(error){ if(quiet)throw error; if(globalThis.AdminWorkspace?.full())return AdminWorkspace.loadError('العملاء','customers'); $("clist").innerHTML=`<div class="card" style="color:#b91c1c">${esc(error.message)}</div>`; return }
  const g={};
  data.forEach(o=>{ const k=normPh(o.customer_phone); if(!k) return; (g[k]=g[k]||{phone:k,name:o.customer_name,orders:[]}).orders.push(o) });
  CUS.rows=Object.values(g).map(c=>{ const mk={}; c.orders.forEach(o=>{ const id=o.marketer_id||"-"; mk[id]=(mk[id]||0)+1 });
    return {...c,mk,last:c.orders[0].created_at,done:c.orders.filter(o=>o.status==="delivered"),open:c.orders.filter(o=>!["delivered","cancelled","returned"].includes(o.status)).length} })
    .sort((a,b)=>new Date(b.last)-new Date(a.last));
  const y=scrollY;drawCustomers();if(quiet)scrollTo({top:y,behavior:"instant"});return true;
}
function drawCustomers(){
  if(globalThis.AdminWorkspace?.full()&&CUS.rows&&$('clist'))return AdminWorkspace.customers();
  if(!$("clist")||!CUS.rows) return;
  const q=nrm(CUS.q), qd=normPh(CUS.q);
  const rows=CUS.rows.filter(c=>!q||nrm(c.name).includes(q)||(qd&&c.phone.includes(qd))||Object.keys(c.mk).some(id=>nrm(mname(id)).includes(q)));
  $("csum").textContent=rows.length+" عميل من أصل "+CUS.rows.length;
  $("clist").innerHTML=rows.map(c=>{
    const ids=Object.keys(c.mk).filter(x=>x!=="-"), multi=ids.length>1;
    return `<details class="card cus" style="padding:12px 14px;margin-bottom:10px"><summary style="cursor:pointer;list-style:none">
      <div class="row" style="justify-content:space-between;margin:0;flex-wrap:nowrap"><b>👤 ${esc(c.name)}</b><span class="tag assigned">${c.orders.length} طلب</span></div>
      <div class="mut" dir="ltr" style="text-align:right">${esc(c.phone)}</div>
      <div style="margin-top:6px">${ids.length?ids.map(id=>`<span class="tag" style="background:#ccfbf1;color:#0f766e;margin-left:4px">🛍️ ${esc(mname(id))} · ${c.mk[id]}</span>`).join(""):'<span class="mut">بدون مسوّقة</span>'}${c.mk["-"]&&ids.length?`<span class="tag" style="margin-left:4px">بدون مسوّقة · ${c.mk["-"]}</span>`:""}</div>
      ${multi?`<div style="color:#b45309;font-weight:700;margin-top:6px">⚠ طلب من ${ids.length} مسوّقات مختلفات</div>`:""}
      <div class="mut" style="font-size:13px;margin-top:6px">مسلَّم: <b>${c.done.length}</b> بقيمة <b>${money(c.done.reduce((a,o)=>a+Number(o.total),0))}</b>${c.open?` · مفتوح: <b>${c.open}</b>`:""} · آخر طلب ${dt(c.last)}</div></summary>
      <div style="margin-top:10px;border-top:1px solid #e2e8f0;padding-top:8px"><b>أرشيف الطلبات</b>${c.orders.map(o=>`<div class="cuo" onclick="openOrder('${o.id}')"><div class="row" style="justify-content:space-between;margin:0;flex-wrap:nowrap"><b>#${o.order_no}</b><span class="tag ${o.status}">${orderStatus(o)}</span></div>
        <div class="mut" style="font-size:12px">${dt(o.created_at)}${o.governorate?" · "+esc(o.governorate):""} · 🛍️ ${o.marketer_id?esc(mname(o.marketer_id)):"بدون مسوّقة"}</div>
        <div style="font-size:13px">${(o.order_items||[]).map(i=>esc(i.products?.name)+" ×"+i.qty).join("، ")}</div><div><b>${money(o.total)}</b></div></div>`).join("")}</div></details>`}).join("")||'<div class="card mut" style="text-align:center">لا يوجد عملاء</div>';
}
/* ================= الطلبات ================= */
let orderFul="", orderCap="", orderMk="", orderPer="all", orderGrp="none";
const ORD_STATUS=["new","assigned","in_delivery","no_answer","closed","other","delivered","cancelled","returned"];
const SCOL={new:"#64748b",assigned:"#f59e0b",in_delivery:"#2563eb",no_answer:"#ea580c",closed:"#475569",other:"#0891b2",delivered:"#16a34a",cancelled:"#ef4444",returned:"#a855f7"};
function ordBase(skipStatus, captain=orderCap){
  const q=orderQuery.trim().toLowerCase(), now=new Date(), d0=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const from=orderPer==="today"?d0:orderPer==="week"?d0-6*864e5:orderPer==="month"?new Date(now.getFullYear(),now.getMonth(),1).getTime():0;
  return D.orders.filter(o=>
    (skipStatus||orderFilter==="all"||o.status===orderFilter)&&
    (!captain||(captain==="none"?!o.captain_id:o.captain_id===captain))&&
    o.fulfillment!=="shipping"&&
    (!orderMk||(orderMk==="none"?!o.marketer_id:o.marketer_id===orderMk))&&
    (!from||new Date(o.created_at).getTime()>=from)&&
    (!q||[o.customer_name,o.customer_phone,String(o.order_no),cname(o.captain_id),mname(o.marketer_id)].some(v=>String(v||"").toLowerCase().includes(q))));
}
function vOrders(){
  if(globalThis.AdminMobile?.enabled()) return AdminMobile.orders();
  $("main").innerHTML = `<div class="card"><h2 style="margin:0 0 10px">🚚 طلبات التوصيل</h2>
    <div class="row" style="margin-bottom:8px"><input id="oq" placeholder="بحث: اسم الزبون، الموبايل، رقم الطلب، الكابتن، المسوّقة" value="${esc(orderQuery)}" oninput="orderQuery=this.value;renderOrderList()"></div>
    <div class="chips" id="ochips"></div>
    <div class="row" style="margin-bottom:8px">
      <select onchange="orderCap=this.value;renderOrderList()"><option value="">كل الكباتن</option><option value="none" ${orderCap==="none"?"selected":""}>غير مُسنَد لكابتن</option>${D.captains.map(c=>`<option value="${c.id}" ${orderCap===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select>
      <select onchange="orderMk=this.value;renderOrderList()"><option value="">كل المسوّقات</option><option value="none" ${orderMk==="none"?"selected":""}>بدون مسوّقة</option>${D.marketers.map(m=>`<option value="${m.id}" ${orderMk===m.id?"selected":""}>${esc(m.name)}</option>`).join("")}</select>
      <select onchange="orderPer=this.value;renderOrderList()">${[["all","كل الأوقات"],["today","اليوم"],["week","آخر 7 أيام"],["month","هذا الشهر"]].map(([k,l])=>`<option value="${k}" ${orderPer===k?"selected":""}>${l}</option>`).join("")}</select>
    </div>
    <div class="chips" style="margin:0;align-items:center"><span class="mut">تجميع:</span>${[["none","بدون"],["status","حسب الحالة"],["captain","حسب الكابتن"],["marketer","حسب المسوّقة"],["day","حسب اليوم"]].map(([k,l])=>`<button class="chip ${orderGrp===k?"on":""}" data-g="${k}" onclick="orderGrp='${k}';document.querySelectorAll('[data-g]').forEach(c=>c.classList.toggle('on',c.dataset.g==='${k}'));renderOrderList()">${l}</button>`).join("")}
      <button class="chip" onclick="orderFilter='all';orderCap='';orderMk='';orderPer='all';orderQuery='';orderGrp='none';vOrders()">إعادة ضبط ✕</button></div>
    </div><div id="osum" class="mut" style="margin:0 4px 10px"></div><div id="olist"></div>`;
  renderOrderList();
}
function oc2(o){
  const prq=(D.pr[o.id]||[]).some(x=>x.status==="pending");
  const items=o.order_items.map(i=>`${esc(i.products?.name)} ×${i.qty}`).join("، ");
  return `<div class="card oc s-${o.status}" style="padding:12px 14px;margin-bottom:10px;cursor:pointer" onclick="openOrder('${o.id}')">
    <div class="row" style="justify-content:space-between;align-items:flex-start;margin:0 0 4px;flex-wrap:nowrap"><b>${o.fulfillment==="shipping"?"📦 ":""}#${o.order_no} — ${esc(o.customer_name)}</b><div style="text-align:end;flex:0 0 auto">${o.fulfillment==="shipping"?shTag(o):`<span class="tag ${o.status}">${orderStatus(o)}</span>`}<div class="mut" style="font-size:12px;margin-top:3px">بتاريخ ${when(o.status_at||o.created_at)}</div></div></div>
    <div class="mut" style="font-size:13px">📞 <span dir="ltr">${esc(o.customer_phone||"")}</span>${o.governorate||o.customer_address?" · 📍 "+esc(o.governorate||"")+(o.governorate&&o.customer_address?" — ":"")+esc(o.customer_address||""):""}</div>
    <div style="margin:4px 0">${items}</div>
    <div class="ocinfo">
      ${o.fulfillment==="shipping"?`<div><small>شركة الشحن</small><b>${esc(carName(o.carrier_id))}${o.waybill?" · "+esc(o.waybill):""}</b></div>`:`<div><small>الكابتن</small><b>${o.captain_id?esc(cname(o.captain_id)):'<span style="color:#ea580c">لم يُسنَد</span>'}</b></div>`}
      <div><small>المسوّقة</small><b>${o.marketer_id?esc(mname(o.marketer_id)):"—"}</b></div>
      ${o.marketer_id&&D.prof[o.id]?`<div><small>نسبة المسوّقة</small><b class="${Number(D.prof[o.id].profit)>0?"up":""}">${money(D.prof[o.id].profit||0)}</b></div>`:""}
      <div><small>المنتجات</small><b>${money(o.items_total)}</b></div>
      <div><small>أجور التوصيل</small><b>${money(o.delivery_fee)}</b></div>
      <div><small>المجموع النهائي</small><b style="color:var(--p);font-size:16px">${money(o.total)}</b></div>
    </div>
    <div class="mut" style="font-size:12px;margin-top:4px">${dt(o.created_at)}${o.order_source!=="marketer_app"&&o.marketer_id&&o.status!=="delivered"&&o.status!=="cancelled"&&o.status!=="returned"?" · النسبة تُحتسب بعد التسليم":""}</div>
    ${o.note?`<div class="mut" style="font-size:13px;margin-top:4px">📝 ${esc(o.note)}</div>`:""}
    <div class="ocb" onclick="event.stopPropagation()">
      <button class="b s" onclick="openOrder('${o.id}')">التفاصيل</button>
      ${o.fulfillment==="shipping"?`<button class="b s g" onclick="openShip('${o.id}')">📦 إدارة الشحنة</button>`:""}
      ${o.status==="new"||OPEN.includes(o.status)?`<button class="b s o" onclick="openEdit('${o.id}')">✏️ تعديل</button>`:""}
      <a class="b s o" href="tel:${esc(o.customer_phone||"")}">📞 اتصال</a>
      <a class="b s o" target="_blank" rel="noopener" href="${waUrl(o,waText(o))}">واتساب</a>
      ${mapUrl(o)?`<a class="b s o" target="_blank" rel="noopener" href="${mapUrl(o)}">🗺 الخريطة</a>`:""}
    </div>
    ${prq?`<div style="color:#b45309;font-weight:700;margin-top:6px">📝 بانتظار قرارك: طلب تعديل سعر</div>`:""}
    ${o.captain_note?`<div class="note" style="margin-top:6px">🗒️ ${esc(o.captain_note)}<div class="mut" style="font-size:12px">كُتبت بتاريخ ${when(o.captain_note_at||o.status_at)}</div></div>`:""}
  </div>`;
}
const itemsLine=o=>o.order_items.map(i=>{const d=Number(i.unit_price)-Number(i.list_price);return `${esc(i.products?.name)} × ${i.qty} @ ${money(i.unit_price)}${d?` <span class="${d>0?"up":"dn"}">(${d>0?"+":""}${money(d)} عن المثبت)</span>`:""}`}).join("<br>");
function orderCard(o){
  const evs=D.ev[o.id]||[];
  return `<div class="card oc s-${o.status}">
    <div class="row" style="justify-content:space-between;margin:0"><b>#${o.order_no} — ${esc(o.customer_name)}</b><div style="text-align:end;flex:0 0 auto"><span class="tag ${o.status}">${orderStatus(o)}</span><div class="mut" style="font-size:12px;margin-top:3px">بتاريخ ${when(o.status_at||o.created_at)}</div></div></div>
    
    <div class="mut">📞 <span dir="ltr">${esc(o.customer_phone)}</span> · ${dt(o.created_at)} · الكابتن: ${esc(cname(o.captain_id))}</div>
    ${o.customer_address||o.governorate?`<div>📍 ${o.governorate?esc(o.governorate)+(o.customer_address?" — ":""):""}${esc(o.customer_address||"")}</div>`:""}
    ${o.marketer_id?`<div class="mut">🛍️ المسوّقة: <b>${esc(mname(o.marketer_id))}</b> · ربحها: <b class="up">${money((D.prof[o.id]||{}).profit||0)}</b>${o.status==="delivered"?"":" (بعد التسليم)"}</div>`:""}
    <div>${itemsLine(o)}</div>
    <div class="mut">منتجات ${money(o.items_total)} + توصيل ${money(o.delivery_fee)} = <b>${money(o.total)}</b></div>
    ${Number(o.items_total)!==Number(o.list_total)?`<div class="${o.items_total>o.list_total?"up":"dn"}" style="font-size:13px">فرق عن السعر المثبت (${money(o.list_total)}): <b>${o.items_total>o.list_total?"+":""}${money(o.items_total-o.list_total)}</b></div>`:""}
    ${o.note?`<div class="mut">📝 ${esc(o.note)} <span style="font-size:12px">— بتاريخ ${when(noteAt(o))}</span></div>`:""}
    ${(D.pr[o.id]||[]).filter(x=>x.status==="pending").map(prItem).join("")}
    ${o.captain_note?`<div class="note">🗒️ ${esc(o.captain_note)}<div class="mut" style="font-size:12px">كُتبت بتاريخ ${when(o.captain_note_at||o.status_at)}</div></div>`:""}
    ${evs.length>1?`<details class="tl"><summary>سجل الطلب (${evs.length})</summary>${evs.map(e=>`<div><span class="tag ${e.status}">${ST[e.status]||e.status}</span> ${dt(e.created_at)}${e.note?" — "+esc(e.note):""}</div>`).join("")}</details>`:""}
    ${o.status==="new"||OPEN.includes(o.status)?`<div class="row" style="margin:8px 0 0">
      <select id="as_${o.id}">${capOptions(o.captain_id,"— اختر كابتن —")}</select>
      <button class="b s" style="flex:0 0 auto" onclick="assign('${o.id}')">${o.status==="new"?"إسناد":"تغيير الكابتن"}</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openPrices('${o.id}')">تعديل الأسعار</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openNote('${o.id}')">💬 ملاحظة للكابتن</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openEdit('${o.id}')">✏️ تعديل الطلب</button>
      ${o.status==="new"?`<button class="b s r" style="flex:0 0 auto" onclick="cancelO('${o.id}')">إلغاء</button>`:""}</div>`:""}
    <div class="row" style="margin:8px 0 0"><a class="b s g" style="flex:0 0 auto;text-decoration:none" target="_blank" rel="noopener" href="${waUrl(o,waText(o))}">واتساب الزبون</a>${mapUrl(o)?`<a class="b s o" style="flex:0 0 auto;text-decoration:none" target="_blank" rel="noopener" href="${mapUrl(o)}">🗺 الخريطة</a>`:""}</div>
    ${o.status==="delivered"?`<div class="row" style="margin:8px 0 0"><button class="b s o" style="flex:0 0 auto" onclick="returnO('${o.id}')">إرجاع الطلب</button></div>`:""}
    ${o.status==="cancelled"?`<div class="row" style="margin:8px 0 0"><button class="b s o" style="flex:0 0 auto" onclick="restoreO('${o.id}')">استرجاع الطلب الملغي</button></div>`:""}
  </div>`;
}
function orderActions(o){
  if(o.fulfillment==="shipping") return `<div class="row" style="margin:8px 0 0"><button class="b s g" style="flex:0 0 auto" onclick="closeStatus();openShip('${o.id}')">📦 إدارة الشحنة</button><button class="b s o" style="flex:0 0 auto" onclick="shipLabel('${o.id}')">🏷 ملصق الشحن</button>${o.status==="new"||OPEN.includes(o.status)?`<button class="b s o" style="flex:0 0 auto" onclick="openEdit('${o.id}')">✏️ تعديل الطلب</button>`:""}</div>`;
  return `    ${o.status==="new"||OPEN.includes(o.status)?`<div class="row" style="margin:8px 0 0">
      <select id="as_${o.id}">${capOptions(o.captain_id,"— اختر كابتن —")}</select>
      <button class="b s" style="flex:0 0 auto" onclick="assign('${o.id}')">${o.status==="new"?"إسناد":"تغيير الكابتن"}</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openPrices('${o.id}')">تعديل الأسعار</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openNote('${o.id}')">💬 ملاحظة للكابتن</button>
      <button class="b s o" style="flex:0 0 auto" onclick="openEdit('${o.id}')">✏️ تعديل الطلب</button>
      ${o.status==="new"?`<button class="b s r" style="flex:0 0 auto" onclick="cancelO('${o.id}')">إلغاء</button>`:""}</div>`:""}
    ${o.status==="delivered"?`<div class="row" style="margin:8px 0 0"><button class="b s o" style="flex:0 0 auto" onclick="returnO('${o.id}')">إرجاع الطلب</button></div>`:""}
    ${o.status==="cancelled"?`<div class="row" style="margin:8px 0 0"><button class="b s o" style="flex:0 0 auto" onclick="restoreO('${o.id}')">استرجاع الطلب الملغي</button></div>`:""}`; }
const dsec=(t,body)=>`<div class="dsec"><div class="dh">${t}</div>${body}</div>`;
const drow=(l,v)=>v?`<div class="dr"><span class="dl">${l}</span><span class="dv2">${v}</span></div>`:"";
function orderDetail(o){
  const evs=D.ev[o.id]||[], pf=D.prof[o.id]||{}, diff=Number(o.items_total)-Number(o.list_total);
  const items=o.order_items.map(i=>`<div class="dit"><div class="din">${esc(i.products?.name)}</div><div class="dq">× ${i.qty}</div><div class="dp">${money(i.unit_price)}</div><div class="ds">${money(Number(i.unit_price)*i.qty)}</div></div>`).join("");
  const notes=(o.note?`<div class="dnote"><b>ملاحظة الإداري</b><div>${esc(o.note)}</div><small>بتاريخ ${when(noteAt(o))}</small></div>`:"")
    +(o.captain_note?`<div class="dnote cap"><b>ملاحظة الكابتن</b><div>${esc(o.captain_note)}</div><small>بتاريخ ${when(o.captain_note_at||o.status_at)}</small></div>`:"");
  return `<div class="dhead"><div><div class="dno">طلب #${o.order_no}</div><div class="mut">أُنشئ ${when(o.created_at)}</div></div>
      <div style="text-align:end"><span class="tag ${o.status}">${orderStatus(o)}</span><div class="mut" style="font-size:12px;margin-top:3px">بتاريخ ${when(o.status_at||o.created_at)}</div></div></div>`
  +dsec("👤 الزبون",drow("الاسم",`<b>${esc(o.customer_name)}</b>`)+drow("الموبايل",`<a dir="ltr" href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a>`)+drow("المحافظة",esc(o.governorate||""))+drow("العنوان",esc(o.customer_address||""))
    +`<div class="row" style="margin:8px 0 0"><a class="b s g" style="flex:0 0 auto;text-decoration:none" target="_blank" rel="noopener" href="${waUrl(o,waText(o))}">واتساب الزبون</a>${mapUrl(o)?`<a class="b s o" style="flex:0 0 auto;text-decoration:none" target="_blank" rel="noopener" href="${mapUrl(o)}">🗺 الخريطة</a>`:""}</div>`)
  +(o.fulfillment==="shipping"?dsec("📦 الشحن",drow("الشركة",`<b>${esc(carName(o.carrier_id))}</b>`)+drow("رقم البوليصة",o.waybill?`<b dir="ltr">${esc(o.waybill)}</b>`:'<span class="mut">لم يُدخل بعد</span>')+drow("حالة الشحنة",shTag(o))+drow("أجور الشحن (للشركة)",money(o.shipping_cost))+drow("أجور على الزبون",money(o.delivery_fee))+drow("المطلوب تحصيله (COD)",`<b>${money(o.total)}</b>`)+`<div class="row" style="margin:8px 0 0"><button class="b s g" style="flex:0 0 auto" onclick="closeStatus();openShip('${o.id}')">📦 إدارة الشحنة</button></div>`):dsec("🚚 التوصيل",drow("الكابتن",o.captain_id?esc(cname(o.captain_id)):'<b style="color:#ea580c">لم يُسنَد بعد</b>')+drow("أجور التوصيل",money(o.delivery_fee))))
  +(o.marketer_id?dsec("🛍️ المسوّقة",drow("الاسم",`<b>${esc(mname(o.marketer_id))}</b>`)+drow("رأس المال",money(pf.capital||0))+drow("ربحها",`<b class="up">${money(pf.profit||0)}</b>${o.status==="delivered"?"":' <small class="mut">(تُستحق بعد التسليم)</small>'}`)):"")
  +dsec("📦 المنتجات",`<div class="dit dhd"><div class="din">المنتج</div><div class="dq">الكمية</div><div class="dp">السعر</div><div class="ds">المجموع</div></div>${items}
    <div class="dtot"><div>مجموع المنتجات <b>${money(o.items_total)}</b></div><div>أجور التوصيل <b>${money(o.delivery_fee)}</b></div><div class="g">المطلوب من الزبون <b>${money(o.total)}</b></div>
    ${diff?`<div class="${diff>0?"up":"dn"}">فرق عن السعر المثبت (${money(o.list_total)}): <b>${diff>0?"+":""}${money(diff)}</b></div>`:""}</div>`)
  +((D.pr[o.id]||[]).filter(x=>x.status==="pending").length?dsec("📝 بانتظار قرارك",(D.pr[o.id]||[]).filter(x=>x.status==="pending").map(prItem).join("")):"")
  +(notes?dsec("🗒️ الملاحظات",notes):"")
  +(evs.length>1?dsec("🕒 سجل الطلب",`<details class="tl"><summary>عرض السجل (${evs.length})</summary>${evs.map(e=>`<div><span class="tag ${e.status}">${ST[e.status]||e.status}</span> ${dt(e.created_at)}${e.note?" — "+esc(e.note):""}</div>`).join("")}</details>`):"")
  +dsec("⚙️ الإجراءات",orderActions(o));
}
function renderOrderList(){
  if(globalThis.AdminMobile?.enabled()) return AdminMobile.orderList();
  const base=ordBase(true), cnt={all:base.length}; base.forEach(o=>cnt[o.status]=(cnt[o.status]||0)+1);
  $("ochips").innerHTML=[["all","الكل"],...ORD_STATUS.map(k=>[k,ST[k]])].filter(([k])=>k==="all"||cnt[k]||orderFilter===k).map(([k,l])=>`<button class="chip ${orderFilter===k?"on":""}" onclick="orderFilter='${k}';renderOrderList()">${k==="all"?"":`<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${SCOL[k]};margin-inline-end:6px"></span>`}${l}<b>${cnt[k]||0}</b></button>`).join("");
  const list=ordBase(false), tot=list.reduce((a,o)=>a+Number(o.total),0);
  $("osum").innerHTML=`${list.length} طلب · الإجمالي: <b>${money(tot)}</b>`;
  if(!list.length){ $("olist").innerHTML='<div class="empty"><b>لا توجد طلبات مطابقة</b><span>غيّر الفلاتر أو اضغط «إعادة ضبط»</span></div>'; return }
  if(orderGrp==="none"){ $("olist").innerHTML=list.map(oc2).join(""); return }
  const keyOf={status:o=>o.status,captain:o=>o.captain_id||"-",marketer:o=>o.marketer_id||"-",day:o=>new Date(o.created_at).toLocaleDateString("ar-EG")}[orderGrp];
  const nameOf=k=>orderGrp==="status"?ST[k]:orderGrp==="captain"?(k==="-"?"غير مُسنَد":cname(k)):orderGrp==="marketer"?(k==="-"?"بدون مسوّقة":mname(k)):k;
  const g={}; list.forEach(o=>(g[keyOf(o)]=g[keyOf(o)]||[]).push(o));
  let keys=Object.keys(g); if(orderGrp==="status") keys.sort((x,y)=>ORD_STATUS.indexOf(x)-ORD_STATUS.indexOf(y));
  $("olist").innerHTML=keys.map(k=>{const l=g[k],sum=l.reduce((a,o)=>a+Number(o.total),0);
    return `<div class="row" style="justify-content:space-between;align-items:center;margin:14px 4px 8px"><h3 style="margin:0">${orderGrp==="status"?`<span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${SCOL[k]};margin-inline-end:8px"></span>`:""}${esc(nameOf(k))} <span class="mut">(${l.length})</span></h3><b>${money(sum)}</b></div>`+l.map(oc2).join("")}).join("");
}
async function restoreO(id){ if(D.orders.find(o=>o.id===id)?.order_source==="marketer_app")return toast("إعادة فتح طلب تطبيق المسوّقة تنتظر اعتماد مسار التسوية.","err"); if(!await askc("استرجاع هذا الطلب؟",{ok:"نعم، استرجاع"})) return;
  if(await run(sb.rpc("restore_order",{p_order:id,p_note:null}),"تم استرجاع الطلب")) refresh() }
async function returnO(id){
  if(D.orders.find(o=>o.id===id)?.order_source==="marketer_app")return toast("مرتجعات طلبات تطبيق المسوّقة تنتظر اعتماد قواعد التسوية.","err");
  try{
    const {data:imp}=await sb.rpc("marketer_return_impact",{p_order:id});
    if(imp&&imp.marketer&&Number(imp.profit)>0){
      const short=Number(imp.shortfall)>0.004;
      const ok=await askc(short
        ?`⚠️ <b>رصيد المسوّقة «${esc(imp.name)}» غير كافٍ لاسترجاع نسبتها من هذا الطلب.</b><br>ربحها من الطلب: <b>${money(imp.profit)}</b><br>رصيدها الحالي: <b>${money(imp.balance)}</b><br>النقص: <b>${money(imp.shortfall)}</b><br><br>إذا تابعتَ سيصبح رصيدها <b>${money(imp.after)}</b> (مبلغ مستحق عليها لك).`
        :`سيُخصم ربح المسوّقة «${esc(imp.name)}» من هذا الطلب (${money(imp.profit)}) من رصيدها.<br>رصيدها بعد الإرجاع: <b>${money(imp.after)}</b>`,
        {title:short?"رصيد المسوّقة غير كافٍ":"أثر الإرجاع على المسوّقة",ok:short?"متابعة رغم ذلك":"متابعة",cls:short?"r":""});
      if(!ok) return;
    }
  }catch(e){ console.warn(e) }
  const restock=await ask3("ستُلغى قيمة هذا الطلب من رصيد الكابتن.<br>هل البضاعة سليمة وتعود لمستودع الكابتن؟",{title:"إرجاع الطلب",yes:"سليمة — تعود للجرد",no:"تالفة — لا تعود"}); if(restock===null) return;
  if(await run(sb.rpc("return_order",{p_order:id,p_restock:restock,p_note:null}),"تم إرجاع الطلب")) refresh();
}
async function assign(id){ const c=$("as_"+id).value; if(!c) return toast("اختر كابتن");
  if(await run(sb.rpc("assign_order",{p_order:id,p_captain:c}),"تم الإسناد")) refresh() }
async function deliver(id){ if(!await askc("سيُخصم الجرد وتُسجَّل القيمة على الكابتن.",{title:"تأكيد التسليم",ok:"نعم، تم التسليم"})) return;
  if(await run(sb.rpc("deliver_order",{p_order:id}),"تم التسليم")) refresh() }
async function cancelO(id){ const f=await askf("إلغاء الطلب",[{k:"n",l:"سبب الإلغاء (اختياري)",area:1}],"إلغاء الطلب",{cls:"r"}); if(!f) return;
  if(await run(sb.rpc("cancel_order",{p_order:id,p_note:f.n.trim()||null}),"تم الإلغاء")) refresh() }

/* ================= المستحقات ================= */
function vAccounts(){
  const mode=D.settings.price_mode==="list"?"list":"actual";
  $("main").innerHTML = `<div class="card"><h2>مستحقات الكباتن</h2>${D.balances.length?D.balances.map(b=>{const id=b.captain_id;return `<div class="card" style="box-shadow:none;border:1px solid var(--line,#e2ecec);margin:0 0 12px">
    <div class="row" style="justify-content:space-between;align-items:center;margin:0 0 6px"><b style="font-size:17px">${esc(b.name)}</b><span class="mut">${b.delivered_count} طلب مُسلَّم</span></div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 10px"><div><div class="mut">المطلوب منه</div><b>${money(b.delivered_total)}</b></div><div><div class="mut">المستلَم منه</div><b>${money(b.paid_total)}</b></div><div><div class="mut">المتبقي</div><span class="big ${b.balance<0?"neg":""}">${money(b.balance)}</span></div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="b s" onclick="addPayment('${id}')">استلام دفعة</button><button class="b s o" onclick="statement('${id}')">كشف حساب</button><button class="b s o" onclick="showPayments('${id}')">الدفعات السابقة</button><button class="b s o" onclick="priceDiffs('${id}')">فروقات الأسعار</button><button class="b s o" onclick="setFee('${id}')">أجور التوصيل: ${money((D.captains.find(c=>c.id===id)||{}).delivery_fee||0)}</button></div></div>`}).join(""):'<p class="mut">لا يوجد كباتن بعد</p>'}
  <p class="mut">${mode==="list"?"نمط الحساب الحالي: الكابتن يسلّمك <b>السعر المثبت</b> للمنتجات؛ الزيادة عن المثبت له والنقص عليه.":"نمط الحساب الحالي: الكابتن يسلّمك <b>ما قبضه فعلياً</b> (السعر الفعلي)؛ الفرق عن المثبت للمتابعة فقط."}
  المتبقي = المطلوب منه − الدفعات التي استلمتها. أجور التوصيل تبقى مع الكابتن. (يمكن تغيير النمط من الإعدادات.)</p></div>`;
}
function priceDiffs(cid){
  const vc=v=>`<span class="${v>0?"up":v<0?"dn":""}">${v>0?"+":""}${money(v)}</span>`;
  const ords=D.orders.filter(o=>o.captain_id===cid&&o.status==="delivered"&&Number(o.items_total)!==Number(o.list_total));
  const reason=id=>{const e=(D.ev[id]||[]).filter(x=>(x.note||"").startsWith("تعديل أسعار")).pop();return e?esc(e.note.replace(/^تعديل أسعار:\s*/,"")):'<span class="mut">—</span>'};
  const tot=ords.reduce((a,o)=>a+Number(o.items_total)-Number(o.list_total),0);
  $("modal").innerHTML=`<div class="sheet" style="max-width:720px"><div class="sh-h"><b>فروقات الأسعار — ${esc(cname(cid))}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   <div class="mut" style="margin-bottom:8px">إجمالي الفرق: <b>${vc(tot)}</b> · عدد الطلبات: ${ords.length}</div>
   ${ords.length?`<div class="tw"><table><tr><th>التاريخ</th><th>#</th><th>الزبون</th><th>المثبت</th><th>الفعلي</th><th>الفرق</th><th>السبب</th></tr>
   ${ords.map(o=>`<tr><td>${dt(o.delivered_at)}</td><td>${o.order_no}</td><td>${esc(o.customer_name)}</td><td>${money(o.list_total)}</td><td>${money(o.items_total)}</td><td>${vc(Number(o.items_total)-Number(o.list_total))}</td><td>${reason(o.id)}</td></tr>`).join("")}</table></div>`:'<p class="mut">لا توجد فروقات أسعار لهذا الكابتن</p>'}</div>`;
  $("modal").style.display="flex";
}
async function setFee(cid){
  const c=D.captains.find(x=>x.id===cid);
  const f=await askf("أجور التوصيل — "+c.name,[{k:"fee",l:"أجور التوصيل لكل طلب (تؤثر على الطلبات الجديدة فقط)",t:"number",v:c.delivery_fee}],"حفظ"); if(!f) return;
  const fee=parseFloat(f.fee); if(isNaN(fee)||fee<0) return toast("مبلغ غير صحيح","err");
  if(await run(sb.from("captains").update({delivery_fee:fee}).eq("id",cid),"تم حفظ أجور التوصيل")) refresh();
}
async function addPayment(id){
  const f=await askf("استلام دفعة من "+cname(id),[{k:"a",l:"المبلغ المستلم",t:"number",ph:"0"},{k:"n",l:"ملاحظة (اختياري)"}],"تسجيل الدفعة"); if(!f) return;
  const amount=parseFloat(f.a); if(isNaN(amount)||amount<=0) return toast("مبلغ غير صحيح","err");
  const note=f.n.trim()||null;
  if(await run(sb.from("captain_payments").insert({captain_id:id,amount,note}),"تم تسجيل الدفعة")) refresh();
}
function showPayments(cid){
  const list=D.payments.filter(p=>p.captain_id===cid), tot=list.reduce((a,p)=>a+Number(p.amount),0);
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>الدفعات السابقة — ${esc(cname(cid))}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   <div class="mut" style="margin-bottom:8px">عدد الدفعات: <b>${list.length}</b> · المجموع: <b>${money(tot)}</b></div>
   ${list.length?`<table><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr>${list.map(p=>`<tr><td>${dt(p.created_at)}</td><td style="font-weight:700">${money(p.amount)}</td><td>${esc(p.note)}</td><td><button class="b s r" onclick="delPaymentIn('${p.id}','${cid}')">حذف</button></td></tr>`).join("")}</table>`:'<p class="mut">لم تُسجَّل دفعات لهذا الكابتن بعد.</p>'}
   <button class="b" style="width:100%;margin-top:12px" onclick="closeStatus();addPayment('${cid}')">＋ استلام دفعة جديدة</button></div>`;
  $("modal").style.display="flex";
}
async function delPaymentIn(id,cid){ if(!await askc("سيزيد رصيد الكابتن بقيمتها.",{title:"حذف الدفعة؟",ok:"حذف",cls:"r"})) return;
  if(await run(sb.from("captain_payments").delete().eq("id",id),"تم الحذف")){ await loadAll(); render(); showPayments(cid) } }
async function delPayment(id){ if(!await askc("سيزيد رصيد الكابتن بقيمتها.",{title:"حذف الدفعة؟",ok:"حذف",cls:"r"})) return;
  if(await run(sb.from("captain_payments").delete().eq("id",id),"تم الحذف")) refresh() }
async function statement(cid){
  const c=D.captains.find(x=>x.id===cid);
  if(!c) return;
  const w=window.open("","_blank"); if(!w) return toast("اسمح بالنوافذ المنبثقة لطباعة الكشف");
  const who=ME, {data,error}=await timedRead(sb.rpc("captain_statement",{p_captain:cid}));
  if(error||!data?.balance||who!==ME||authGate.blocked||w.closed){
    w.close();
    if(who===ME&&!authGate.blocked) toast("تعذّر تحميل كشف الحساب","err");
    return;
  }
  const {balance:b,orders:ords,payments}=data;
  const pays=[...payments].reverse();
  const sg=v=>(v>0?"+":"")+money(v);
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب ${esc(c.name)}</title>
  <style>body{font-family:Tahoma,Arial,sans-serif;padding:20px;color:#111}table{width:100%;border-collapse:collapse;margin:8px 0 20px}th,td{border:1px solid #ccc;padding:6px;text-align:right;font-size:13px}th{background:#f3f3f3}h1,h2{margin:6px 0}.t{font-size:17px;font-weight:700;line-height:1.8}</style></head><body>
  <h1>${esc(D.settings.business_name||"")} — كشف حساب الكابتن: ${esc(c.name)}</h1><div>التاريخ: ${new Date().toLocaleDateString("ar-EG")}</div>
  <h2>الطلبات المُسلَّمة</h2><table><tr><th>التاريخ</th><th>#</th><th>الزبون</th><th>بالسعر المثبت</th><th>بالسعر الفعلي</th><th>الفرق</th><th>المطلوب منه</th><th>أجور التوصيل (للكابتن)</th></tr>
  ${ords.map(o=>`<tr><td>${dt(o.delivered_at)}</td><td>${o.order_no}</td><td>${esc(o.customer_name)}</td><td>${money(o.list_total)}</td><td>${money(o.items_total)}</td><td>${sg(Number(o.items_total)-Number(o.list_total))}</td><td>${money(o.owed_amount??o.items_total)}</td><td>${money(o.delivery_fee)}</td></tr>`).join("")}</table>
  <h2>الدفعات المستلمة من الكابتن</h2><table><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظة</th></tr>
  ${pays.map(p=>`<tr><td>${dt(p.created_at)}</td><td>${money(p.amount)}</td><td>${esc(p.note)}</td></tr>`).join("")}</table>
  <div class="t">المطلوب منه: ${money(b.delivered_total)} · المستلَم: ${money(b.paid_total)} · المتبقي على الكابتن: ${money(b.balance)}<br>فرق الأسعار الإجمالي عن المثبت: ${sg(Number(b.variance||0))}</div>
  </body></html>`);
  printReport(w);
}

/* ================= الرئيسية ================= */
const GROUPS=[["new","📥","طلبات بلا كابتن",true],["assigned","🆕","مُسندة (بانتظار استلام الكابتن)",true],["in_delivery","🚚","قيد التوصيل",true],["no_answer","📵","لم يتم الرد",true],["closed","🔒","مغلق",true],["other","📝","ملاحظة أخرى",true],["delivered","✅","مُسلَّمة",false],["cancelled","❌","ملغية",false],["returned","↩️","مرتجعة",false]];
let HF={status:"all",cap:"all",q:"",group:true};
function vHome(){
  if(globalThis.AdminMobile?.enabled()) return AdminMobile.home();
  const s=D.stats||{}, low=s.low_stock||[], bs=s.by_status||{};
  const cnt=k=>bs[k]??D.orders.filter(o=>o.status===k).length;
  const total=Object.values(bs).reduce((a,b)=>a+Number(b),0)||D.orders.length;
  $("main").innerHTML = `<div class="stats">
    <div class="stat" style="cursor:default"><div class="ico" style="background:#16a34a">${ic("checkc")}</div><div class="mut">سُلِّم اليوم</div><div class="big">${s.delivered_today??0}</div><div class="mut">مبيعات: ${money(s.sales_today)}</div></div>
    <div class="stat" onclick="go('captains')"><div class="ico" style="background:#0f766e">${ic("wallet")}</div><div class="mut">مستحق على الكباتن</div><div class="big">${money(s.owed_total)}</div></div>
    <div class="stat" onclick="go('new')"><div class="ico" style="background:#2563eb">${ic("plus")}</div><div class="mut">إنشاء</div><div class="big" style="font-size:18px">طلب جديد</div></div></div>
  ${prCard()}
  <div class="card"><h2>كل الطلبات</h2>
    <div class="chips" id="hchips"></div>
    <div class="row"><input id="hq" placeholder="بحث: الزبون، الموبايل، رقم الطلب" value="${esc(HF.q)}" oninput="HF.q=this.value;drawHome()">
      <select onchange="HF.cap=this.value;drawHome()"><option value="all">كل الكباتن</option><option value="none" ${HF.cap==="none"?"selected":""}>بدون كابتن</option>${D.captains.map(c=>`<option value="${c.id}" ${HF.cap===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select>
      <label style="flex:0 0 auto;display:flex;align-items:center;gap:6px"><input type="checkbox" style="width:auto" ${HF.group?"checked":""} onchange="HF.group=this.checked;drawHome()"> تجميع حسب الكابتن</label></div>
    <div class="tw"><table class="htab" id="htab"></table></div></div>
  <div class="card"><h2>⚠️ مخزون منخفض (${D.settings.low_stock||3} أو أقل)</h2>
    ${low.length?`<table><tr><th>المستودع</th><th>المنتج</th><th>الكمية</th></tr>${low.map(x=>`<tr><td>${esc(x.warehouse)}</td><td>${esc(x.product)}</td><td class="${x.qty<=0?"neg":""}">${x.qty}</td></tr>`).join("")}</table>`:'<p class="mut">لا يوجد</p>'}</div>`;
  drawHome();
}
function drawHome(){
  const bs=(D.stats||{}).by_status||{}, cnt=k=>bs[k]??D.orders.filter(o=>o.status===k).length;
  const total=Object.values(bs).reduce((a,b)=>a+Number(b),0)||D.orders.length;
  $("hchips").innerHTML=[["all","الكل",total],...Object.entries(ST).map(([k,l])=>[k,l,cnt(k)])].filter(([k,l,n])=>k==="all"||n>0||HF.status===k)
    .map(([k,l,n])=>`<button class="chip ${HF.status===k?"on":""}" onclick="HF.status='${k}';drawHome()">${l} <b>${n}</b></button>`).join("");
  const q=HF.q.trim().toLowerCase();
  let list=D.orders.filter(o=>(HF.status==="all"||o.status===HF.status)
    &&(HF.cap==="all"||(HF.cap==="none"?!o.captain_id:o.captain_id===HF.cap))
    &&(!q||[o.customer_name,o.customer_phone,String(o.order_no)].some(v=>String(v||"").toLowerCase().includes(q))));
  const grouped=HF.group&&HF.cap==="all";
  if(grouped) list=[...list].sort((a,b)=>(a.captain_id?cname(a.captain_id):"")===(b.captain_id?cname(b.captain_id):"")?new Date(b.created_at)-new Date(a.created_at):(a.captain_id?cname(a.captain_id):"").localeCompare(b.captain_id?cname(b.captain_id):"","ar"));
  const row=o=>{const v=Number(o.items_total)-Number(o.list_total);return `<tr class="rw" onclick="openOrder('${o.id}')"><td><b>${o.order_no}</b></td><td>${dt(o.created_at)}</td><td>${esc(o.customer_name)}</td><td dir="ltr">${esc(o.customer_phone)}</td>
    ${grouped?"":`<td>${esc(cname(o.captain_id))}</td>`}<td class="pd">${o.order_items.map(i=>`${esc(i.products?.name)}×${i.qty}`).join("، ")}</td>
    <td><b>${money(o.total)}</b>${v?` <span class="${v>0?"up":"dn"}" style="font-size:12px">(${v>0?"+":""}${money(v)})</span>`:""}</td>
    <td><span class="tag ${o.status}">${orderStatus(o)}</span></td><td class="nt">${esc(o.captain_note||"")}</td><td><button class="b s o">تفاصيل</button></td></tr>`};
  const cols=grouped?9:10;
  let body="";
  if(grouped){ let last=Symbol();
    list.forEach(o=>{ const k=o.captain_id||null; if(k!==last){ last=k; const n=list.filter(x=>(x.captain_id||null)===k).length, bal=k?D.balances.find(b=>b.captain_id===k):null;
      body+=`<tr class="gh"><td colspan="${cols}">${k?"👤 "+esc(cname(k)):"📥 بدون كابتن"} <span class="mut">— ${n} طلب${bal?" · المتبقي عليه "+money(bal.balance):""}</span></td></tr>` }
      body+=row(o) });
  } else body=list.map(row).join("");
  $("htab").innerHTML=`<tr><th>#</th><th>التاريخ</th><th>الزبون</th><th>الموبايل</th>${grouped?"":"<th>الكابتن</th>"}<th>المنتجات</th><th>الإجمالي</th><th>الحالة</th><th>ملاحظة</th><th></th></tr>`
    +(body||`<tr><td colspan="${cols}" class="mut">لا توجد طلبات مطابقة</td></tr>`);
}
let OD=null;
function openNote(id){
  const o=D.orders.find(x=>x.id===id);
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>ملاحظة للكابتن — طلب #${o.order_no}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   <p class="mut" style="margin:0 0 8px">تظهر للكابتن على الطلب ويصله إشعار بها. اتركها فارغة لحذف الملاحظة.</p>
   <textarea id="nt_text" rows="4" placeholder="اكتب الملاحظة...">${esc(o.note||"")}</textarea>
   <button class="b" style="width:100%" onclick="saveNote('${id}')">حفظ وإرسال للكابتن</button></div>`;
  $("modal").style.display="flex"; OD=null;
}
async function saveNote(id){
  if(await run(sb.rpc("set_order_note",{p_order:id,p_note:$("nt_text").value}),"تم إرسال الملاحظة")){ closeStatus(); refresh() }
}
function prItem(x){
  const o=D.orders.find(z=>z.id===x.order_id)||{};
  return `<div style="background:#fff7e0;border:1px solid #f0d78a;border-radius:8px;padding:8px;margin:8px 0">
    <b>📝 طلب تعديل الإجمالي — #${o.order_no||""} ${esc(o.customer_name||"")}</b> <span class="mut">(${esc(cname(x.captain_id))} · ${dt(x.created_at)})</span>
    <div style="margin-top:4px">إجمالي الفاتورة: ${money(x.old_total)} ← <b>${money(x.new_total)}</b> <span class="${x.new_total>x.old_total?"up":"dn"}">(${x.new_total>x.old_total?"+":""}${money(x.new_total-x.old_total)})</span></div>
    <div class="mut">السبب: ${esc(x.reason)}</div>
    <div class="row" style="margin:8px 0 0"><button class="b s g" style="flex:0 0 auto" onclick="decidePR('${x.id}',true)">✔ موافقة</button><button class="b s r" style="flex:0 0 auto" onclick="decidePR('${x.id}',false)">✖ رفض</button></div></div>`;
}
function prCard(){
  const l=(D.prs||[]).filter(x=>x.status==="pending");
  return l.length?`<div class="card" style="border:2px solid #f0b429"><h2>🔔 طلبات تعديل الإجمالي (${l.length})</h2>${l.map(prItem).join("")}</div>`:"";
}
function decidePR(id,ok){
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>${ok?"موافقة على تعديل الإجمالي":"رفض طلب تعديل الإجمالي"}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   <textarea id="pr_note" rows="2" placeholder="${ok?"ملاحظة (اختياري)":"سبب الرفض (يظهر للكابتن)"}"></textarea>
   <button class="b ${ok?"g":"r"}" style="width:100%" onclick="submitPR('${id}',${ok})">${ok?"تأكيد الموافقة":"تأكيد الرفض"}</button></div>`;
  $("modal").style.display="flex"; OD=null;
}
async function submitPR(id,ok){
  const note=$("pr_note").value.trim(); if(!ok&&!note) return toast("اكتب سبب الرفض");
  if(await run(sb.rpc("decide_price_request",{p_id:id,p_approve:ok,p_note:note||null}),ok?"تمت الموافقة وتعديل الطلب":"تم رفض الطلب")){ closeStatus(); refresh() }
}
function openOrder(id){
  const o=D.orders.find(x=>x.id===id); if(!o){ toast("تفاصيل هذا الطلب غير محمّلة"); return closeStatus() }
  OD=id;
  const modal=$("modal");
  modal.innerHTML=`<div class="sheet" style="max-width:640px"><div class="sh-h"><b>تفاصيل الطلب #${o.order_no}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div><div class="order-details">${orderDetail(o)}</div></div>`;
  modal.style.display="flex";
  const details=modal.querySelector(".order-details");
  if(!offline.denied()) void refreshOrderHistory(id,details);
}
async function refreshOrderHistory(id,details){
  const {data,error}=await timedRead(sb.rpc("order_history",{p_order:id}));
  if(error||!Array.isArray(data)||OD!==id||!details.isConnected||authGate.blocked) return;
  const order=D.orders.find(o=>o.id===id);
  if(!order) return;
  D.ev[id]=data;
  const history=details.querySelector(".tl");
  const wasOpen=history?.open;
  const next=document.createElement("div");
  next.innerHTML=orderDetail(order);
  const current=history?.closest(".dsec");
  const updated=next.querySelector(".tl")?.closest(".dsec");
  if(!updated) return;
  updated.querySelector(".tl").open=!!wasOpen;
  if(current) current.replaceWith(updated);
  else details.querySelector(".dsec:last-child").before(updated);
}


/* ================= تعديل أسعار الطلب ================= */
function openPrices(id){ if(D.orders.find(o=>o.id===id)?.order_source==="marketer_app")return toast("أسعار الوحدة التاريخية محفوظة لهذا الطلب. يمكنك تعديل الكميات قبل حجز المخزون.","err");
  const o=D.orders.find(x=>x.id===id);
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>تعديل أسعار الطلب #${o.order_no}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
   ${o.order_items.map(i=>`<div class="row" style="align-items:center"><div style="flex:1 1 140px"><b>${esc(i.products?.name)}</b> × ${i.qty}<div class="mut">السعر المثبت: ${money(i.list_price)}</div></div>
     <input class="pp" data-id="${i.id}" data-old="${i.unit_price}" data-list="${i.list_price}" data-q="${i.qty}" type="number" min="0" step="0.01" value="${i.unit_price}" style="max-width:120px" oninput="pricesTotal()"></div>`).join("")}
   <div id="pm_t" class="mut" style="margin:6px 0"></div>
   <textarea id="pm_note" rows="2" placeholder="سبب التعديل (مطلوب)"></textarea>
   <button class="b" style="width:100%" onclick="savePrices('${id}')">حفظ الأسعار</button></div>`;
  $("modal").style.display="flex"; pricesTotal();
}
function pricesTotal(){
  let sum=0,lst=0; document.querySelectorAll(".pp").forEach(e=>{sum+=(parseFloat(e.value)||0)*e.dataset.q; lst+=e.dataset.list*e.dataset.q});
  const d=sum-lst; $("pm_t").innerHTML=`إجمالي المنتجات: <b>${money(sum)}</b> · بالسعر المثبت: ${money(lst)} · الفرق: <b class="${d>0?"up":d<0?"dn":""}">${d>0?"+":""}${money(d)}</b>`;
}
async function savePrices(id){
  const note=$("pm_note").value.trim(); if(!note) return toast("اكتب سبب التعديل");
  const all=[...document.querySelectorAll(".pp")].map(e=>({item_id:e.dataset.id,unit_price:parseFloat(e.value),old:parseFloat(e.dataset.old)}));
  if(all.some(p=>isNaN(p.unit_price)||p.unit_price<0)) return toast("سعر غير صالح");
  const ch=all.filter(p=>p.unit_price!==p.old); if(!ch.length) return toast("لم تغيّر أي سعر");
  if(await run(sb.rpc("update_order_prices",{p_order:id,p_prices:ch.map(({item_id,unit_price})=>({item_id,unit_price})),p_note:note}),"تم تعديل الأسعار")){ closeStatus(); refresh() }
}

/* ================= نافذة تحديث حالة الطلب ================= */
const SOPTS=[{k:"in_delivery",l:"قيد التوصيل",i:"🚚"},{k:"delivered",l:"تم التسليم",i:"✅"},{k:"no_answer",l:"لم يتم الرد",i:"📵"},{k:"closed",l:"مغلق",i:"🔒"},{k:"other",l:"ملاحظة أخرى",i:"📝"},{k:"cancelled",l:"إلغاء الطلب",i:"❌"}];
let SM=null;
function openStatus(id){ const o=D.orders.find(x=>x.id===id); SM={id,k:SOPTS.some(x=>x.k===o.status)?o.status:null,note:o.captain_note||""}; drawStatus() }
function closeStatus({fade=false}={}){
  const modal=$("modal"), wasMore=AdminWorkspace.isMoreOpen();
  if(modal.style.display==="flex")AdminMotion.retire(modal,{fade});
  SM=null; OD=null; EO=null; modal.style.display="none"; modal.innerHTML="";
  if(wasMore)AdminWorkspace.syncMoreTrigger();
  AdminMotion.sync();
}
function pickStatus(k){ SM.note=$("sm_note").value; SM.k=k; drawStatus() }
function drawStatus(){
  const o=D.orders.find(x=>x.id===SM.id);
  const ph=SM.k==="other"?"اكتب الملاحظة (مطلوبة)":SM.k==="cancelled"?"سبب الإلغاء (اختياري)":"ملاحظة (اختياري)";
  $("modal").innerHTML=`<div class="sheet"><div class="sh-h"><b>#${o.order_no} — ${esc(o.customer_name)}</b><button class="x" onclick="closeStatus()">${ic("x")}</button></div>
    <div class="opts">${SOPTS.map(x=>`<button class="opt ${SM.k===x.k?"sel":""}" onclick="pickStatus('${x.k}')"><span>${x.i}</span>${x.l}</button>`).join("")}</div>
    <textarea id="sm_note" rows="3" placeholder="${ph}">${esc(SM.note)}</textarea>
    <button class="b" style="width:100%" onclick="submitStatus()" ${SM.k?"":"disabled"}>حفظ</button></div>`;
  $("modal").style.display="flex";
}
async function submitStatus(){
  const note=$("sm_note").value.trim(), k=SM.k, id=SM.id;
  if(k==="other"&&!note) return toast("اكتب الملاحظة");
  if(k==="cancelled"&&!await askc("هل تريد إلغاء هذا الطلب؟",{title:"إلغاء الطلب",ok:"نعم، إلغاء",cls:"r"})) return;
  if(k==="delivered"&&!await askc("سيُخصم الجرد وتُسجَّل القيمة على الكابتن.",{title:"تأكيد التسليم",ok:"نعم، تم التسليم"})) return;
  const call = k==="delivered" ? sb.rpc("deliver_order",{p_order:id,p_note:note||null})
             : k==="cancelled" ? sb.rpc("cancel_order",{p_order:id,p_note:note||null})
             : sb.rpc("set_order_status",{p_order:id,p_status:k,p_note:note||null});
  if(await run(call,"تم الحفظ")){ closeStatus(); refresh() }
}

/* ================= الإعدادات ================= */
let SSEC=null;
function settingsLogoutButton(){
  return `<button type="button" class="aw-settings-logout" onclick="logout()"><span aria-hidden="true">${ic("logout")}</span> تسجيل الخروج</button>`;
}
function vSettings(){
  if(ACC.role==="staff"){
    $("main").innerHTML=`<section class="card"><h2>الإعدادات</h2>${settingsLogoutButton()}</section>`;
    return;
  }
  if(globalThis.AdminWorkspace?.full()&&!SSEC)return AdminWorkspace.settings();
  const st=D.settings;
  const secs={
    biz:`<div class="card"><h2>🏪 بيانات النشاط</h2>
    <p class="mut" style="margin:0 0 10px">هذه المعلومات تظهر في التطبيق والفواتير والرسائل. عدّلها ثم اضغط «حفظ».</p>
    <div class="setf"><label for="sb">اسم النشاط</label><input id="sb" placeholder="مثال: عمرة بلس" value="${esc(st.business_name)}"><small>يظهر في أعلى التطبيق وعلى ملصقات الشحن.</small></div>
    <div class="setf"><label for="sc">رمز العملة</label><input id="sc" placeholder="مثال: ر.س" value="${esc(st.currency)}" ${st.usd_exchange_rate?"readonly":""}><small>يُكتب بعد كل مبلغ في كل الأقسام.</small></div>
    <div class="setf"><label for="sl">حد تنبيه المخزون المنخفض</label><input id="sl" type="number" min="0" placeholder="3" value="${esc(st.low_stock)}"><small>إذا نزلت كمية منتج في مستودع إلى هذا الرقم أو أقل يظهر تنبيه «مخزون منخفض».</small></div>
    <div class="setf"><label for="spc">رمز الدولة للواتساب</label><input id="spc" placeholder="963" dir="ltr" value="${esc(st.phone_country||"963")}"><small>يُضاف تلقائياً لأرقام الزبائن عند فتح واتساب. سوريا 963، الأردن 962، السعودية 966.</small></div>
    <button class="b" onclick="saveSettings()">💾 حفظ</button></div>`,
    exchange:`<div class="card"><h2>سعر صرف الدولار</h2>
    <div class="setf"><label for="usd-rate">كم ليرة سورية لكل دولار واحد؟</label><input id="usd-rate" type="number" min="0" step="any" inputmode="decimal" value="${esc(st.usd_exchange_rate)}">
    <small>يُحدّث سعر المنتجات المسعّرة بالدولار للطلبات الجديدة. الطلبات المسجّلة تحتفظ بأسعارها.</small></div>
    <button class="b" onclick="saveExchangeRate()">حفظ وتحديث الأسعار</button></div>`,
    price:`<div class="card"><h2>حساب فروقات الأسعار</h2>
    <div class="row"><select id="spm"><option value="actual" ${st.price_mode!=="list"?"selected":""}>الفعلي: الكابتن يسلّمني ما قبضه فعلياً</option><option value="list" ${st.price_mode==="list"?"selected":""}>المثبت: الكابتن يسلّمني سعر المنتج المثبت (الزيادة له والنقص عليه)</option></select>
    <select id="sce"><option value="false" ${st.captain_can_edit_price!=="true"?"selected":""}>الإداري فقط يعدّل أسعار الطلبات</option><option value="true" ${st.captain_can_edit_price==="true"?"selected":""}>يُسمح للكابتن بتعديل السعر (بسبب إلزامي)</option></select></div>
    <p class="mut">يُطبَّق النمط على الطلبات التي تُسلَّم بعد الحفظ فقط؛ أما الطلبات المُسلَّمة سابقاً فيبقى مبلغها المطلوب كما حُسب وقت التسليم.</p>
    <button class="b" onclick="savePriceSettings()">حفظ</button></div>`,
    admins:`<div class="card"><h2>الحسابات الإدارية</h2>
    ${D.admins.map(a=>`<div style="display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid #eef2f7"><div style="flex:1;min-width:0"><b>${esc(a.name||a.email)}</b><div class="mut" dir="ltr" style="text-align:start;font-size:12px">${esc(a.email)}</div>
      <div style="margin-top:4px">${a.perms?a.perms.map(p=>`<span class="tag" style="margin-inline-end:4px">${esc(PERM_L[p]||p)}</span>`).join("")||'<span class="mut">بلا صلاحيات</span>':'<span class="tag">إداري كامل</span>'}</div></div>
      ${a.email.toLowerCase()===ME?'<span class="mut">أنت</span>':`${a.perms?`<button class="b s o" data-email="${esc(a.email)}" onclick="editStaff(this.dataset.email)">الصلاحيات</button>`:""}<button class="b s o" data-email="${esc(a.email)}" onclick="staffPw(this.dataset.email)">كلمة مرور</button><button class="b s r" data-email="${esc(a.email)}" onclick="delAdmin(this.dataset.email)">حذف</button>`}</div>`).join("")}
    </div>
    <div class="card"><h2>إنشاء حساب إداري</h2>
    <div class="row"><input id="sn" placeholder="الاسم (للتمييز)"><input id="nae" type="email" dir="ltr" placeholder="البريد الإلكتروني"></div>
    <div class="row"><input id="spw" type="password" dir="ltr" autocomplete="new-password" placeholder="كلمة المرور (8 أحرف على الأقل)"></div>
    <div style="margin:8px 0"><label style="display:block;margin:4px 0"><input type="checkbox" id="sfull" onchange="document.getElementById('sperms').style.display=this.checked?'none':'block'"> إداري كامل (كل الصلاحيات)</label>
    <div id="sperms">${Object.entries(PERM_L).map(([k,l])=>`<label style="display:block;margin:4px 0"><input type="checkbox" class="sp" value="${k}" ${k==="create_orders"?"checked":""}> ${l}</label>`).join("")}</div></div>
    <button class="b" onclick="createStaff()">إنشاء الحساب</button>
    <p class="mut">الحساب بصلاحيات محدودة لا يرى رأس المال ولا الأرصدة ولا بقية الأقسام.</p></div>`,
    pw:`<div class="card"><h2>تغيير كلمة المرور</h2>
    <div class="row"><input id="np" type="password" dir="ltr" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"><button class="b" style="flex:0 0 auto" onclick="changePw()">تغيير</button></div><button class="b o" type="button" style="margin-top:16px" onclick="requestAdminEmailReset()">إرسال رابط إعادة التعيين إلى بريدي</button></div>`,
  };
  const meta=[["biz", "بيانات النشاط", "اسم النشاط، العملة، تنبيه المخزون، رمز الدولة", "store"], ["exchange", "سعر صرف الدولار", "تحديث أسعار المنتجات بالليرة السورية", "tag"], ["price", "حساب فروقات الأسعار", "نمط الحساب وصلاحية الكابتن", "tag"], ["admins", "الإداريون", "إضافة وحذف الإداريين", "users"], ["pw", "كلمة المرور", "تغيير كلمة مرور حسابك", "gear"]];
  if(SSEC&&secs[SSEC]){
    const m=meta.find(x=>x[0]===SSEC);
    $("main").innerHTML=`<button class="b s o" style="margin-bottom:10px" onclick="SSEC=null;vSettings();scrollTo({top:0})">→ رجوع للإعدادات</button>`+secs[SSEC];
    return;
  }
  $("main").innerHTML=`<div class="card"><h2>الإعدادات</h2><div class="more" style="grid-template-columns:1fr">${meta.map(([k,t,d,i])=>`<button onclick="SSEC='${k}';vSettings();scrollTo({top:0})" style="flex-direction:row;justify-content:flex-start;gap:12px;text-align:right"><span>${ic(i)}</span><span style="display:flex;flex-direction:column;align-items:flex-start"><b>${t}</b><small class="mut">${d}</small></span></button>`).join("")}</div>${settingsLogoutButton()}</div>`;
}
async function saveExchangeRate(){
  const rate=Number($("usd-rate").value);
  if(!Number.isFinite(rate)||rate<=0) return toast("أدخل سعر صرف أكبر من الصفر","err");
  if(!await askc("سيُعاد حساب أسعار المنتجات المسعّرة بالدولار، وستظهر الطلبات بالليرة السورية. الطلبات المسجّلة تحتفظ بمبالغها.",{title:"تحديث سعر الصرف",ok:"حفظ وتحديث الأسعار"})) return;
  if(await run(sb.rpc("set_usd_exchange_rate",{p_rate:rate}),"تم حفظ سعر الصرف وتحديث أسعار المنتجات")) refresh();
}
async function savePriceSettings(){
  if(await run(sb.from("settings").upsert([{key:"price_mode",value:$("spm").value},{key:"captain_can_edit_price",value:$("sce").value}]),"تم الحفظ")) refresh();
}
async function saveSettings(){
  const rows=[{key:"business_name",value:$("sb").value.trim()},{key:"currency",value:$("sc").value.trim()},{key:"low_stock",value:String(parseInt($("sl").value)||0)},{key:"phone_country",value:($("spc").value||"").replace(/\D/g,"")}];
  if(D.settings.usd_exchange_rate) rows.splice(1,1);
  if(await run(sb.from("settings").upsert(rows),"تم الحفظ")) refresh();
}
const PERM_L={create_orders:"إنشاء طلبات",view_orders:"عرض الطلبات التي أنشأها",pick_captain:"اختيار الكابتن عند الإنشاء",pick_marketer:"اختيار المسوّقة عند الإنشاء"};
async function createStaff(){
  const email=$("nae").value.trim().toLowerCase(), name=$("sn").value.trim(), pw=$("spw").value;
  if(!/^\S+@\S+\.\S+$/.test(email)) return toast("بريد غير صالح","err");
  if(pw.length<8) return toast("كلمة المرور 8 أحرف على الأقل","err");
  const full=$("sfull").checked, perms=full?null:[...document.querySelectorAll(".sp:checked")].map(x=>x.value);
  if(!full&&!perms.length) return toast("اختر صلاحية واحدة على الأقل","err");
  if(full&&!await askc("سيُنشأ حساب إداري <b>كامل</b> يرى كل شيء بما فيه رأس المال والأرصدة. متأكد؟",{title:"إداري كامل",ok:"نعم",cls:"r"})) return;
  if(!await run(sb.from("admins").insert({email,name:name||null,perms}))) return;
  try{ await run2(callSetPw(null,pw,email)); toast("تم إنشاء الحساب. أعطه البريد وكلمة المرور","ok") }catch(e){ toast("أُضيف الحساب لكن تعذّر تعيين كلمة المرور: "+e.message,"err") }
  refresh();
}
function editStaff(email){
  const a=D.admins.find(x=>x.email===email); if(!a||!a.perms) return;
  const d=dlgShell(`<h3>صلاحيات ${esc(a.name||email)}</h3><div class="frm">${Object.entries(PERM_L).map(([k,l])=>`<label style="display:block;margin:8px 0"><input type="checkbox" class="ep" value="${k}" ${a.perms.includes(k)?"checked":""}> ${l}</label>`).join("")}</div>
    <div class="btns"><button class="b" id="dk">حفظ</button><button class="b o" id="dc">إلغاء</button></div>`);
  d.querySelector("#dc").onclick=()=>d.remove();
  d.querySelector("#dk").onclick=async()=>{ const perms=[...d.querySelectorAll(".ep:checked")].map(x=>x.value);
    if(!perms.length) return toast("اختر صلاحية واحدة على الأقل","err");
    d.remove(); if(await run(sb.from("admins").update({perms}).eq("email",email),"تم الحفظ")) refresh() };
}
async function staffPw(email){
  const f=await askf("كلمة مرور "+email,[{k:"p",l:"كلمة المرور الجديدة (8 أحرف على الأقل)",dir:"ltr"}],"تعيين"); if(!f) return;
  const p=f.p.trim(); if(p.length<8) return toast("كلمة المرور قصيرة","err");
  try{ await run2(callSetPw(null,p,email)); toast("تم تغيير كلمة المرور","ok") }catch(e){ toast(e.message,"err") }
}
async function delAdmin(email){ if(!await askc("حذف الإداري <b dir=\"ltr\">"+esc(email)+"</b>؟",{title:"حذف إداري",ok:"حذف",cls:"r"})) return;
  if(await run(sb.from("admins").delete().eq("email",email),"تم الحذف")) refresh() }
async function changePw(){
  const p=$("np").value; if(p.length<8) return toast("كلمة المرور قصيرة");
  if(await run(sb.auth.updateUser({password:p}),"تم تغيير كلمة المرور")) $("np").value="";
}
$("i_mail").innerHTML=ic("mail"); $("i_lock").innerHTML=ic("lock"); $("eye").innerHTML=ic("eye");
$("eye").onclick=()=>{ const p=$("pw"); p.type=p.type==="password"?"text":"password" };
$("pw").addEventListener("keydown",e=>{ if(e.key==="Enter") login() }); $("em").addEventListener("keydown",e=>{ if(e.key==="Enter") $("pw").focus() });
$("hav").innerHTML=ic("box"); $("rf").innerHTML=ic("refresh"); initNotifUI();
if(!pushClient.native?.embedded) pushClient.registration().catch(e=>console.warn("push registration",e));

let lastReportRefresh=0;
const appRefresh=new DeliveryRefresh({
  offline,role:'admin',interval:25000,
  active:()=>!!ME&&!authGate.blocked&&$('app').style.display!=='none'&&$('splash').classList.contains('off'),
  safe:()=>busy===0&&!(pushClient.native?.pending?.size)&&!globalThis.AdminWorkspace?.hasDraft()&&idle()&&tab!=='new'&&!(tab==='settings'&&SSEC),
  toast,
  fetchData:async({signal,force})=>{
    const screen=tab,result=await loadAll(false,{signal});
    if(result===false||signal.aborted||authGate.blocked||!ME)return false;
    if(!force&&!appRefresh.safe())return false;
    if(tab!==screen)return false;
    renderNav();
    if(tab==='subscription')return AdminSubscription.render();
    if(tab==='ship'||tab==='carriers'){const result=await vShip(tab,{quiet:true,signal});return result!==false;}
    if(globalThis.AdminWorkspace?.full()&&['profit','stats','customers'].includes(tab)){if(force||appRefresh.foreground||Date.now()-lastReportRefresh>60000){const result=await ({profit:vProfit,stats:vStats,customers:vCustomers})[tab]({quiet:true,signal});if(result!==false)lastReportRefresh=Date.now();return result!==false;}return true;}
    const y=scrollY,anchor=globalThis.AdminWorkspace?.captureAnchor();
    if(force||appRefresh.foreground||['home','orders','captains','marketers','products'].includes(tab)||(tab==='stock'&&['list','wh'].includes(SV.v))){
      await render();if(force&&OD&&$('modal').style.display==='flex')openOrder(OD);
    }
    if(globalThis.AdminWorkspace?.full()&&tab==='stock'&&SV.v==='wh'&&(force||appRefresh.foreground)){const result=await AdminWorkspace.refreshWarehouse();if(tab!==screen||signal.aborted||authGate.blocked||!ME)return false;if(result===false)throw new Error('تعذّر تحديث سجلات المستودع');}
    if(globalThis.AdminWorkspace?.full())AdminWorkspace.restoreAnchor(anchor,y);else scrollTo({top:y,behavior:'instant'});return true;
  },
  captureView:()=>({owner:ME,tab,orderFilter,orderQuery,orderCap,orderMk,orderPer,orderGrp,shipping:{...SHF},home:{...HF},phone:globalThis.AdminMobile?.viewState(),workspace:globalThis.AdminWorkspace?.viewState(),y:scrollY}),
  restoreView:v=>{
    if(v.owner!==ME)return;
    if(v.orderFilter==='all'||Object.hasOwn(ST,v.orderFilter))orderFilter=v.orderFilter;
    for(const [key,set] of [['orderQuery',x=>orderQuery=x],['orderCap',x=>orderCap=x],['orderMk',x=>orderMk=x]])if(typeof v[key]==='string')set(v[key].slice(0,200));
    if(['all','today','week','month'].includes(v.orderPer))orderPer=v.orderPer;
    if(['none','status','captain','marketer','day'].includes(v.orderGrp))orderGrp=v.orderGrp;
    if(v.shipping&&typeof v.shipping==='object')for(const k of ['st','q','car','mk','gov','per'])if(typeof v.shipping[k]==='string')SHF[k]=v.shipping[k].slice(0,200);
    if(v.home&&typeof v.home==='object')for(const k of ['status','cap','q'])if(typeof v.home[k]==='string')HF[k]=v.home[k].slice(0,200);
    globalThis.AdminMobile?.restoreView(v.phone);
    if(visTabs().some(t=>t[0]===v.tab)||(v.tab==='notifs'&&ACC.role==='full'))Promise.resolve(go(v.tab)).then(async()=>{if(ME!==v.owner||tab!==v.tab)return;globalThis.AdminWorkspace?.restoreView(v.workspace);if(globalThis.AdminWorkspace?.full()){await render();if(tab==='stock'&&SV.v==='wh'&&v.workspace?.wh?.tab!=='stock')await AdminWorkspace.loadWarehouse();}if(ME===v.owner&&tab===v.tab)requestAnimationFrame(()=>scrollTo({top:Math.max(0,Number(v.y)||0),behavior:'instant'}));}).catch(()=>{});
  }
});
offline.configure({
  editing:()=>tab==='new'||(tab==='stock'&&['invoice','transfer'].includes(SV.v))||(tab==='settings'&&!!SSEC)||(tab==='products'&&PSV!=='list')||(tab==='marketers'&&MSV!=='list')||(['captains','warehouses'].includes(tab)&&CV!=='list'),
  sessionEnded:()=>{authGate.closed=true;authGate.storage.setItem(authGate.marker,"1");authGate.clearSession();showLogin();$("main").innerHTML="";$("modal").style.display="none";location.reload();},
  toast,login:offlineLogin,safe:()=>!appRefresh.hasDraft()&&appRefresh.options.safe(),
  capture:()=>appRefresh.options.captureView(),reconnected:v=>appRefresh.options.restoreView(v),
  restore:async record=>{
    ME=record.profile.email;ACC=record.profile.access;D=record.data;CUR=D.settings.currency||"";
    const biz=D.settings.business_name||"إدارة كباتن التوصيل";$("hn").textContent=biz;document.title=biz;
    $("login").style.display="none";$("app").style.display="block";$("bell").style.display=ACC.role==="staff"?"none":"";
    firstLoad=false;INITIAL_LOAD_FAILED=false;renderNav();const target=ACC.role==="staff"?visTabs().find(t=>t[0]!=="new")?.[0]:"home";if(target)go(target);else $("main").innerHTML='<div class="empty">لا توجد أقسام عرض ضمن صلاحيات هذا الحساب. إنشاء الطلبات يتطلب اتصالاً بالإنترنت.</div>';hideSplash();initNotifUI();if(ACC.role==="full")openPushTarget();
  }
});
offline.watch(sb.auth);
if(!globalThis.AdminConsoleWork && location.hostname==='dashboard.nature-care.net' &&
   navigator.onLine && !pushClient.native?.embedded && !document.querySelector('meta[name="delivery-offline-shell"]')){
  location.replace('/console'+location.search+location.hash);
}else boot();
