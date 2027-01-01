import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { Check, CheckCheck, ChevronDown, LockKeyhole, Mail, Package, Pin, Search, Send, SquarePen, X } from "lucide-react-native";
import { vault } from "../vault";
import { ar, normalize } from "./finance";
import { loadSalesInbox, loadSalesThread, markSalesRead, sendSalesMessage, type SalesInbox, type SalesThread, type SalesThreadPage } from "./chatData";
import { loadSalesOrders } from "./scopeData";
import { useRead } from "./read";
import { LoadState, timeOf, type Common } from "./Statement.web";
import type { Page } from "./types";

type Conversation = Extract<Page,{k:"thread"}>;
const title = {general:"مديرة عامة",manager:"مديرة فريق",supervisor:"مشرفة"};
const day = (at:string) => new Date(at).toLocaleDateString("ar-SY",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Damascus"});
const key = (t:SalesThread) => t.teamId+"/"+t.peerId;
const match = (s:string) => normalize(s).toLowerCase().replace(/[أإآ]/g,"ا").replace(/[\u064B-\u065Fـ]/g,"");
const denied = (e:unknown) => e instanceof Error && (("code" in e && e.code==="42501")||("status" in e && (e.status===401||e.status===403)));

// One in-flight read at a time. Resume on visibility change, never poll a background tab.
function useVisibleRead<T>(read:(signal:AbortSignal)=>Promise<T>, receive:(update:T)=>void, reject:(reason:unknown)=>void, interval:number){
  const [tick,refresh] = useState(0);
  useEffect(()=>{
    let timer:number|undefined, active:AbortController|undefined;
    function stop(){
      window.clearTimeout(timer);
      active?.abort();
      active=undefined;
    }
    function load(){
      stop();
      if(document.hidden)return;
      const c = active = new AbortController();
      read(c.signal).then(v=>{if(!c.signal.aborted)receive(v);},e=>{if(!c.signal.aborted)reject(e);})
        .finally(()=>{if(!c.signal.aborted)timer=window.setTimeout(load,interval);});
    }
    load();
    document.addEventListener("visibilitychange",load);
    window.addEventListener("online",load);
    return ()=>{stop();document.removeEventListener("visibilitychange",load);window.removeEventListener("online",load);};
  },[read,receive,reject,interval,tick]);
  return ()=>refresh(i=>i+1);
}

function SearchBox({label,value,change}:{label:string;value:string;change:(s:string)=>void}){
  return <div className="scFind">
    <Search size={18} color="currentColor" aria-hidden/>
    <input type="search" value={value} placeholder={label} aria-label={label} onChange={e=>change(e.target.value)}/>
    {value&&<button aria-label="مسح البحث" onClick={()=>change("")}><X color="currentColor" size={17}/></button>}
  </div>;
}

export function UnreadCount(){
  const [n,set]=useState(0);
  const receive=useCallback((v:SalesInbox)=>set(v.unread),[]);
  const reset=useCallback(()=>set(0),[]);
  useVisibleRead(loadSalesInbox,receive,reset,45000);
  return n>0?<span className="ncUnread" aria-hidden>{n>99?"99+":ar(n)}</span>:null;
}

export function Inbox({identity,hidden,go}:Common) {
  const [inbox,set] = useState<SalesInbox>();
  const [failed,problem] = useState(false);
  const [compose,create] = useState(false);
  const [q,search] = useState("");
  const [filter,select] = useState("all");
  const [shown,show] = useState(25);
  const [pinned,pins] = useState<string[]>();
  const [saveError,warning] = useState(false);
  const store = "management.pins."+identity.userId;
  useEffect(()=>{
    let here=true;
    vault.get<string[]>(store).then(v=>{if(here)pins(v??[]);}).catch(()=>{if(here){warning(true);pins([]);}});
    return ()=>{here=false;};
  },[store]);
  const writes=useRef(Promise.resolve());
  const pin=(id:string)=>{
    if(!pinned)return;
    const update=pinned.includes(id)?pinned.filter(x=>x!==id):[id,...pinned];
    pins(update);
    writes.current=writes.current.then(()=>vault.set(store,update)).then(()=>warning(false),()=>warning(true));
  };
  const receive=useCallback((v:SalesInbox)=>{set(v);problem(false);},[]);
  const reject=useCallback(()=>{set(undefined);problem(true);},[]);
  const retry=useVisibleRead(loadSalesInbox,receive,reject,15000);
  if(!inbox)return <LoadState failed={failed} retry={retry}/>;
  const unread = inbox.unread;
  const pinnedAt=(t:SalesThread)=>pinned?.includes(key(t))??false;
  const term=match(q);
  const items=inbox.threads.filter(t=>
    (filter==="all"||(filter==="new"&&t.unread>0)||(filter==="star"&&pinnedAt(t))
      ||(filter==="sup"&&t.role==="supervisor")||(filter==="mgr"&&t.role!=="supervisor"))
    && (!term||match([t.name,t.teamName,title[t.role],hidden?"":t.last?.body].join(" ")).includes(term)))
    .sort((a,b)=>compose?a.name.localeCompare(b.name,"ar"):Number(pinnedAt(b))-Number(pinnedAt(a)));
  const chips=[["all","الكل"],["new","غير مقروءة "+ar(unread)],["star","المثبّتة"],["mgr","المديرات"]];
  if(identity.role!=="supervisor")chips.push(["sup","المشرفات"]);
  return <section className="scRoot">
    <style>{style}</style>
    <div className="scTop"><b><Mail size={18} color="currentColor" aria-hidden/>{ar(unread)} غير مقروءة</b>
      <button onClick={()=>{create(!compose);select("all");search("");show(25);}} aria-pressed={compose}>
        <SquarePen color="currentColor" size={17} aria-hidden/>{compose?"المحادثات":"رسالة جديدة"}
      </button></div>
    <SearchBox label={compose||hidden?"اسم أو فريق":"اسم، فريق أو نص آخر رسالة"} value={q} change={v=>{search(v);show(25);}}/>
    <div className="scStrip">{chips.map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>{select(id);show(25);}}>{label}</button>)}</div>
    {saveError&&<small role="status">تعذّر حفظ التثبيت على هذا الجهاز.</small>}
    {items.length?<div className="scList">{items.slice(0,shown).map(t=>{
      const pinnedHere=pinnedAt(t), id=key(t);
      return <div className={"scContact"+(t.unread?" fresh":"")} key={id}>
        <button className="scWho" onClick={()=>go({k:"thread",teamId:t.teamId,peerId:t.peerId,name:t.name})}>
          <span aria-hidden className={"scFace "+t.role}>{t.name.trim().slice(0,1)}</span>
          <span className="scPerson"><b>{t.name} <small>{title[t.role]}</small></b>
            <small>{t.teamName}</small>
            <span>{!t.last||compose?"بدء محادثة":hidden?"••••":(t.last.mine?"أنتِ · ":"")+t.last.body}</span>
          </span>
          <span className="scMeta">{t.last&&<small>{timeOf(t.last.at)}</small>}{t.unread>0&&<b>{ar(t.unread)}</b>}</span>
        </button>
        <button disabled={!pinned} aria-label={"تثبيت محادثة "+t.name+" · "+t.teamName} aria-pressed={pinnedHere} onClick={()=>pin(id)}>
          <Pin color="currentColor" size={17} fill={pinnedHere?"currentColor":"none"}/>
        </button></div>;
    })}</div>:<div className="scEmpty" role="status">{filter==="new"&&!term?"قرأتِ كلّ الرسائل":inbox.threads.length?"لا توجد محادثات مطابقة":"لا توجد جهات متاحة حالياً"}</div>}
    {shown<items.length&&<button onClick={()=>show(shown+25)}>عرض المزيد</button>}
  </section>;
}

function OrderRef({teamId,insert}:{teamId:string;insert:(text:string)=>void}) {
  const [query,search]=useState("");
  const orders=useRead(teamId+"."+query,s=>loadSalesOrders({teamId,search:query},s),240);
  return <div className="scOrders">
    <SearchBox label="بحث في طلبات الفريق خلال ٣٠ يوماً" value={query} change={search}/>
    {orders.value?orders.value.rows.length?orders.value.rows.map(order=>
      <button key={order.id} onClick={()=>insert("طلب "+order.number+" · "+order.teamName)}>
        <Package color="currentColor" size={17} aria-hidden/>طلب {order.number} · {day(order.createdAt)}
      </button>):<small>لا توجد طلبات مطابقة</small>:<LoadState failed={orders.failed} retry={orders.retry}/>}
  </div>;
}

function mergeLatest(old:SalesThreadPage|undefined, latest:SalesThreadPage):SalesThreadPage {
  if(!old||old.period!==latest.period||!latest.rows.length)return latest;
  const start=old.rows.findIndex(x=>x.id===latest.rows[0].id);
  if(start<=0)return latest;
  // Never bridge a gap after a long background period. Reuse older pages only where the ranges overlap.
  return {...latest,next:old.next,rows:[...old.rows.slice(0,start),...latest.rows]};
}

export function Chat({thread}:{thread:Conversation}){
  return <Room key={thread.teamId+"/"+thread.peerId} thread={thread}/>;
}

function Room({thread:{teamId,peerId,name}}:{thread:Conversation}) {
  const [view,set]=useState<SalesThreadPage>();
  const [failed,fail]=useState(false);
  const [problem,error]=useState("");
  const [pending,send]=useState(false);
  const [more,busy]=useState(false);
  const [draft,edit]=useState("");
  const [q,search]=useState("");
  const [panel,open]=useState<"search"|"order">();
  const [bottom,track]=useState(true);
  const box=useRef<HTMLDivElement>(null), field=useRef<HTMLTextAreaElement>(null);
  const submission=useRef<{body:string;request:string} | null>(null);
  const sending=useRef(false), stick=useRef(true), prepend=useRef<number|null>(null);
  const period=useRef<string|undefined>(undefined);
  const read=useCallback((signal:AbortSignal)=>loadSalesThread(teamId,peerId,null,signal),[teamId,peerId]);
  const received=useCallback((page:SalesThreadPage)=>{
    if(period.current&&period.current!==page.period){
      edit("");submission.current=null;open(undefined);search("");error("تغيّر ارتباط الفريق وبدأت محادثة جديدة.");
    }
    period.current=page.period;
    set(current=>mergeLatest(current,page));fail(false);
  },[]);
  const rejected=useCallback((reason:unknown)=>{
    fail(true);
    if(denied(reason)){set(undefined);edit("");submission.current=null;open(undefined);}
  },[]);
  const reload=useVisibleRead(read,received,rejected,6500);
  const lastId=view?.rows.at(-1)?.id;
  const term=panel==="search"?match(q):"";
  const rows=view?.rows.filter(m=>!term||match(m.body).includes(term))??[];
  const unread=view?.rows.findLast(m=>!m.mine&&!m.read)?.id;
  useEffect(()=>{
    if(!bottom||!unread||term||failed||document.hidden)return;
    let live=true;
    markSalesRead(teamId,peerId,unread).then(()=>{
      if(!live)return;
      set(old=>{
        if(!old)return old;
        const at=old.rows.findIndex(m=>m.id===unread);
        return {...old,rows:old.rows.map((m,i)=>i<=at&&!m.mine?{...m,read:true}:m)};
      });
    },reason=>{if(live)rejected(reason);});
    return ()=>{live=false;};
  },[bottom,failed,peerId,rejected,teamId,term,unread]);
  useLayoutEffect(()=>{
    const el=box.current;
    if(!el)return;
    if(prepend.current!==null){
      el.scrollTop=el.scrollHeight-prepend.current;
      prepend.current=null;
    }else if(stick.current)el.scrollTop=el.scrollHeight;
  },[lastId,view?.rows.length,term,panel]);
  useLayoutEffect(()=>{
    const el=field.current;
    if(!el)return;
    el.style.height="auto";el.style.height=Math.min(94,el.scrollHeight)+"px";
    if(box.current&&stick.current)box.current.scrollTop=box.current.scrollHeight;
  },[draft]);
  const prior=async()=>{
    if(!view?.next||more)return;
    busy(true);
    try{
      const page=await loadSalesThread(teamId,peerId,view.next);
      if(period.current!==page.period)return;
      if(box.current)prepend.current=box.current.scrollHeight-box.current.scrollTop;
      set(old=>old?.next===view.next&&old.period===page.period?{...page,rows:[...page.rows,...old.rows]}:old);
    }catch(e){rejected(e);}
    finally{busy(false);}
  };
  const submit=async()=>{
    const body=draft.trim();
    if(!body||!view||sending.current)return;
    sending.current=true;send(true);error("");
    try{
      if(submission.current?.body!==body)submission.current={body,request:randomUUID()};
      const message=await sendSalesMessage(teamId,peerId,body,submission.current.request,view.period);
      if(view.period!==period.current)return;
      stick.current=true;track(true);
      set(old=>old&&old.period===view.period&&!old.rows.some(m=>m.id===message.id)?{...old,rows:[...old.rows,message]}:old);
      edit("");submission.current=null;open(undefined);search("");reload();
    }catch(e){
      if(denied(e))rejected(e);
      else error(e instanceof Error&&"definitive" in e&&e.definitive?e.message:"تعذّر تأكيد الإرسال. أعيدي المحاولة بنفس الرسالة.");
    }finally{sending.current=false;send(false);}
  };
  const insert=(s:string)=>{
    edit(v=>(v?v+"\n":"")+s+"\n");open(undefined);field.current?.focus();
  };
  const jump=()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight;stick.current=true;track(true);};
  if(!view)return <LoadState failed={failed} retry={reload}/>;
  return <section className="scRoot scRoom">
    <style>{style}</style>
    <div className="scTop"><span><LockKeyhole size={15} color="currentColor" aria-hidden/>محادثة خاصة · {view.teamName}</span>
      <button aria-label="بحث في المحادثة" aria-pressed={panel==="search"} onClick={()=>open(panel==="search"?undefined:"search")}>
        <Search size={18} color="currentColor"/></button></div>
    {panel==="search"&&<SearchBox label="بحث في الرسائل المحمّلة" value={q} change={search}/>}
    {failed&&<button role="status" onClick={reload}>تعذّر التحديث · إعادة المحاولة</button>}
    <div className="scLog" ref={box} onScroll={e=>{
      const el=e.currentTarget;
      stick.current=el.scrollHeight-el.scrollTop-el.clientHeight<28;
      track(stick.current);
    }}>
      {view.next&&<button className="scOlder" disabled={more} onClick={prior}>{more?"جارٍ التحميل…":"رسائل أقدم"}</button>}
      {!rows.length&&<div className="scEmpty">{term?"لا توجد نتائج في الرسائل المحمّلة":"ابدئي الحديث مع "+name}</div>}
      <div role="log" aria-live="polite" aria-relevant="additions" aria-label={"الرسائل مع "+name}>
        {rows.map((m,i)=><React.Fragment key={m.id}>
          {(!i||day(m.at)!==day(rows[i-1].at))&&<div className="scDate">{day(m.at)}</div>}
          <div className={"scMsg"+(m.mine?" byMe":"")}>
            <div className="scBubble"><p dir="auto">{m.body}</p>
              <small>{m.mine&&(m.read?<CheckCheck aria-label="مقروءة" size={16} color="currentColor"/>:<Check aria-label="أُرسلت" size={15} color="currentColor"/>)}<bdi>{timeOf(m.at)}</bdi></small>
            </div>
          </div>
        </React.Fragment>)}
      </div>
    </div>
    {!bottom&&<button className="scJump" onClick={jump}><ChevronDown color="currentColor" size={16} aria-hidden/>أحدث الرسائل</button>}
    {panel==="order"&&<OrderRef teamId={teamId} insert={insert}/>}
    {problem&&<small role="alert">{problem}</small>}
    <form className="scWrite" onSubmit={e=>{e.preventDefault();void submit();}}>
      <button type="button" disabled={pending} aria-pressed={panel==="order"} aria-label="ربط رقم طلب" onClick={()=>open(panel==="order"?undefined:"order")}>
        {panel==="order"?<X size={20} color="currentColor"/>:<Package size={20} color="currentColor"/>}</button>
      <textarea ref={field} rows={1} value={draft} readOnly={pending} maxLength={1500}
        placeholder={"رسالة إلى "+name+"…"} aria-label={"رسالة إلى "+name}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer:fine)").matches){
          e.preventDefault();void submit();
        }}} onChange={e=>{edit(e.target.value);error("");}}/>
      <button className="scSend" type="submit" aria-label={pending?"جارٍ الإرسال":"إرسال"} disabled={!draft.trim()||pending||draft.length>1500}>
        <Send size={20} color="currentColor"/></button>
    </form>
    {draft.length>1380&&<small>{ar(draft.length)} / ١٥٠٠</small>}
  </section>;
}

const style = `
.ncSalesLive .scRoot{display:flex;flex-direction:column;gap:10px;color:var(--ink);font:15px/1.6 Arabic,sans-serif}
.ncSalesLive .scRoot :is(button,b){font-family:ArabicBold,sans-serif}
.ncSalesLive .scRoot button{color:var(--pine);display:flex;gap:6px;align-items:center;justify-content:center;border:0;background:none;min-width:44px;min-height:44px;border-radius:22px;font-size:14px}
.ncSalesLive .scRoot button:active{filter:brightness(.92);opacity:.8}
.ncSalesLive .scRoot button:disabled{opacity:.55}
.ncSalesLive .scRoot button[aria-pressed=true]{background:var(--mint);color:var(--pine)}
.ncSalesLive .scRoot :is(button,input,textarea):focus-visible{outline:2px solid var(--pine);outline-offset:-2px}
.ncSalesLive .scRoot small{font:12px/1.55 Arabic,sans-serif;color:var(--soft)}
.ncSalesLive .scRoot .scTop,.ncSalesLive .scRoot .scTop>*{display:flex;align-items:center;gap:6px;justify-content:space-between}
.ncSalesLive .scTop>span{font-size:13px;color:var(--soft);overflow-wrap:anywhere}
.ncSalesLive .scTop svg{flex:none}
.ncSalesLive .scRoot .scFind{flex:none;display:flex;gap:7px;align-items:center;padding-inline:12px 4px;min-height:45px;background:white;border:1px solid var(--line);border-radius:16px;color:var(--soft)}
.ncSalesLive .scRoot .scFind input,.ncSalesLive .scRoot textarea{min-width:0;flex:1;font:16px/1.7 Arabic,sans-serif;color:var(--ink);padding:5px;background:none;border:0}
.ncSalesLive .scFind input::-webkit-search-cancel-button{display:none}
.ncSalesLive .scStrip{display:flex;overflow:auto;scrollbar-width:none;gap:8px}
.ncSalesLive .scRoot .scStrip button{flex:none;border:1px solid var(--line);padding-inline:13px;background:white}
.ncSalesLive .scRoot .scStrip button[aria-pressed=true]{background:var(--pine);color:white}
.ncSalesLive .scList{background:white;border:1px solid var(--line);border-radius:22px;overflow:hidden}
.ncSalesLive .scRoot .scContact{display:flex;align-items:center;padding-inline:12px 5px}
.ncSalesLive .scRoot .scContact+.scContact{border-top:1px solid var(--line)}
.ncSalesLive .scRoot .scContact.fresh{background:#f5faf4}
.ncSalesLive .scRoot .scContact>button.scWho{flex:1;min-width:0;text-align:start;gap:10px;padding-block:12px;color:var(--ink)}
.ncSalesLive .scFace{width:47px;height:47px;border-radius:50%;background:linear-gradient(155deg,#f1f6e8,#b8ddc1);color:#1c5e41;box-shadow:inset 0 0 0 1px #253c1a0d;display:grid;place-items:center;font-size:22px}
.ncSalesLive .scFace.general{background:linear-gradient(135deg,#487958,#0a4a35);color:#fff7d9}
.ncSalesLive .scFace.manager{background:linear-gradient(145deg,#fff7da,#eec990);color:#70400a}
.ncSalesLive .scPerson{display:flex;flex:1;min-width:0;flex-direction:column;overflow-wrap:anywhere}
.ncSalesLive .scPerson>span{font:14px/1.75 Arabic,sans-serif;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--soft)}
.ncSalesLive .fresh .scPerson>span{color:var(--pine);font-family:ArabicBold,sans-serif}
.ncSalesLive .scMeta{display:flex;gap:4px;flex-direction:column;align-items:center}
.ncSalesLive .scMeta b{background:#ac4023;color:white;padding-inline:6px;border-radius:14px;font-size:12px;min-width:21px;text-align:center}
.ncSalesLive .sales.ncBody.nc-thread{padding:0;overflow-y:auto}
.ncSalesLive .scRoot.scRoom{display:flex;flex:1;min-height:0;height:100%;gap:0}
.ncSalesLive .scRoom>.scTop{padding:3px 14px}
.ncSalesLive .scRoom>.scFind{margin:0 12px 6px}
.ncSalesLive .scLog{min-height:66px;flex:1;overflow-y:auto;overflow-anchor:none;padding:12px 14px 18px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#acc6b1 transparent;background:radial-gradient(75% 44% at 0% 4%,#fbf6de96,transparent),linear-gradient(181deg,#f4f7f1,#ebf2e9 92%,#e7eee4);border-block:1px solid var(--line)}
.ncSalesLive.n-original .scLog{background:linear-gradient(#f5faf7,#e5f3eb)}
.ncSalesLive .scDate,.ncSalesLive .scRoot button.scOlder{margin:2px auto 18px;width:max-content;max-width:100%;padding:4px 13px;background:#ffffffcd;border-radius:18px;color:var(--soft);font-size:12px}
.ncSalesLive .scMsg{display:flex;margin-block:12px;justify-content:flex-end}
.ncSalesLive .scMsg.byMe{justify-content:flex-start}
.ncSalesLive .scBubble{max-width:min(84%,535px);padding:10px 13px 7px;box-shadow:0 1px 3px #0f311b13;border-radius:20px 20px 20px 5px;color:var(--ink);background:white;overflow-wrap:anywhere;user-select:text}
.ncSalesLive .byMe .scBubble{background:var(--pine);color:white;border-radius:20px 20px 5px 20px}
.ncSalesLive .scBubble p{white-space:pre-wrap;font-size:16px;line-height:1.72;margin:0}
.ncSalesLive .scBubble small{display:flex;justify-content:flex-end;align-items:center;gap:4px;margin-top:3px}
.ncSalesLive .byMe .scBubble small{color:#d5ebdc}
.ncSalesLive .scEmpty{text-align:center;color:var(--soft);margin-block:40px}
.ncSalesLive .scRoom .scWrite{display:flex;flex:none;padding:8px 12px max(12px,env(safe-area-inset-bottom));gap:8px;align-items:flex-end}
.ncSalesLive .scRoom .scWrite button{background:var(--mint)}
.ncSalesLive .scRoom .scWrite .scSend{background:var(--pine);color:white}
.ncSalesLive .scSend svg{transform:scaleX(-1)}
.ncSalesLive .scRoom textarea{height:44px;min-height:44px;max-height:94px;resize:none;border-radius:21px;padding:7px 14px;background:white;border:1px solid var(--line)}
.ncSalesLive .scRoom>small{padding-inline:12px;color:#923420}
.ncSalesLive .scOrders{max-height:30%;overflow:auto;padding:8px 12px;overscroll-behavior:contain}
.ncSalesLive .scOrders>button{width:100%}
.ncSalesLive .scRoom>.scJump{align-self:center}
@media(prefers-reduced-motion:no-preference){
 .ncSalesLive .scRoot button{transition:transform .17s,background .2s}
 .ncSalesLive .scRoot button:active{transform:scale(.975)}
 .ncSalesLive .scMsg:last-child{animation:scEnter .32s cubic-bezier(.2,.76,.21,1)}
 .ncSalesLive.n-original .scMsg:last-child{animation-duration:.2s}
 @keyframes scEnter{from{opacity:.4;translate:0 8px;scale:.98}to{opacity:1;translate:0 0;scale:1}}
}
@media(max-width:360px){
 .ncSalesLive .scRoot .scContact>button.scWho{gap:7px}
 .ncSalesLive .scFace{width:36px;height:36px;font-size:17px}
 .ncSalesLive .scRoot .scContact{padding-inline:7px 2px}
}
`;
