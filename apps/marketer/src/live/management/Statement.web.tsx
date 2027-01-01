import React, { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ArrowDown, ArrowUp, CalendarDays, ChevronDown, ChevronLeft, Download, Search, SlidersHorizontal, Undo2, X } from "lucide-react-native";
import { JasmineIcon, type JasmineMark } from "../../design/JasmineIcon";
import { damascusDay } from "../storefront/calendar";
import { formatAmount, formatMoney } from "../../design/format";
import { sources, kinds, checkedRows, movementTitle, normalize, labels, ar, interval, completeStatement } from "./finance";
import { readSalesStatement, type SalesMovement, type SalesQuery, type SalesStatement, type SalesSource } from "./statementData";
import { useRead } from "./read";
import type { Page } from "./types";
import type { SalesIdentity } from "./scopeData";

export type Common = { identity: SalesIdentity; hidden:boolean; go:(page:Page)=>void; services?:()=>void };
export const money=(v:number,hidden:boolean,sign=false)=>hidden?"••••":(sign&&v!==0?"\u2066"+(v>0?"+":"−")+formatAmount(Math.abs(v))+"\u2069 ل.س":formatMoney(v));
const clock=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Damascus"});
const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Damascus",day:"2-digit",month:"2-digit",year:"numeric"});
const periodDate=new Intl.DateTimeFormat("ar-SY-u-nu-latn",{day:"numeric",month:"long",timeZone:"Asia/Damascus"});
export const timeOf=(dt:string)=>clock.format(new Date(dt));
const day=(dt:string)=>new Date(dt+"T12:00Z").toLocaleDateString("ar-SY-u-nu-latn",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Damascus"});
const chev=<ChevronLeft color="currentColor" size={15} aria-hidden/>;
export function Amount({n,hidden}:{n:number;hidden:boolean}){
 const size=n>=1e9?" f8max":n>=1e8?" f8large":n>=1e7?" f8long":"";
 return <strong key={hidden?"hidden":n} className={"f8cash"+size}>{hidden?"••••":<><bdi dir="ltr">{formatAmount(n)}</bdi> <small>ل.س</small></>}</strong>;
}
export function LoadState({failed,retry}:{failed?:boolean;retry:()=>void}){
 return <div className="f8root"><div className="f8box f8empty" role="status">
 {failed?<><b>تعذّر تحديث البيانات</b><small>تحقّقي من الاتصال والصلاحيات ثم أعيدي المحاولة.</small><button className="f8soft" onClick={retry}>إعادة المحاولة</button></>:<span>جارٍ تحميل البيانات…</span>}
 </div></div>;
}
export function Parts({identity,hidden,go}:Common){
 const request=useRead(identity.userId,s=>readSalesStatement({limit:1},s));
 const l=request.value;
 if(!l)return <LoadState {...request}/>;
 const v=l.sums, profits=v.reduce((a,b)=>a+b,0);
 const row=(source:SalesSource)=><button className="f8link" onClick={()=>go({k:"statement",filter:{source}})}>
   <i className={"f8dot c"+source}/><span>{sources[source]}</span><bdi>{money(v[source],hidden)}</bdi>{chev}</button>;
 return <div className="f8root f8parts">
  <button className="f8main" onClick={()=>go({k:"statement"})}><span>المتاح الآن<Amount n={l.available} hidden={hidden}/></span><span>كشف الحركات {chev}</span></button>
  <div className="f8bar"><b>الإشراف والمبيعات</b><bdi>{money(v[0]+v[1],hidden)}</bdi></div>
  <div className="f8box">{row(0)}{(identity.ownTeam||v[1]!==0)&&row(1)}</div>
  {(identity.role!=="supervisor"||v[2]!==0||v[3]!==0)&&<>
   <div className="f8bar"><b>إدارة الفرق</b><bdi>{money(v[2]+v[3],hidden)}</bdi></div>
   <div className="f8box">{row(2)}{row(3)}</div>
  </>}
  <div className="f8paper">
   <div className="f8bar">صافي الأرباح بعد المرتجعات<bdi>{money(profits,hidden)}</bdi></div>
   <div className="f8bar">باقي القيود مع القبض<bdi>{money(l.book-profits,hidden,true)}</bdi></div>
   <div className="f8bar"><b>الرصيد قبل الحجز</b><bdi>{money(l.book,hidden)}</bdi></div>
   <div className="f8bar">محجوز للقبض<bdi>{money(l.held,hidden)}</bdi></div>
  </div>
  <small>يتكوّن المتاح من رصيدك بعد استبعاد الحجز القائم. الأرباح المتوقّعة خارج الحساب. تعرض التفاصيل حركات آخر ٣٠ يوماً ويمكن تغيير الفترة.</small>
  <button className="f8primary" onClick={()=>go({k:"insights"})}>تحليل الأرباح</button>
 </div>;
}

function Filter({q,apply,manager}:{q:SalesQuery;apply:(f:SalesQuery)=>void;manager:boolean}){
 const [f,set]=useState(q);
 const date=damascusDay(),ok=!!f.from&&!!f.to&&f.from<=f.to&&f.to<=date&&f.from>=interval(366,f.to).from;
 return <div className="f8root f8filter">
  <div className="f8bar"><b>الفترة</b><button onClick={()=>set(interval(30))}>إعادة الضبط</button></div>
  <div className="f8choices periods">{[1,7,14,30,90].map(days=><button key={days} aria-pressed={f.from===interval(days).from&&f.to===date} onClick={()=>set({...f,...interval(days)})}>{days===1?"اليوم":ar(days)+(days===7?" أيام":" يوماً")}</button>)}</div>
  <div className="f8dates">{(["from","to"] as const).map(key=><label key={key}>{key==="from"?"من":"إلى"}<input type="date" dir="ltr" max={date} value={f[key]||""} onChange={e=>set({...f,[key]:e.target.value})}/></label>)}</div>
  {!ok&&<small role="alert">اختاري تاريخين مرتّبين ضمن سنة واحدة حتى اليوم.</small>}
  <b>مصدر الأرباح</b>
  <div className="f8choices"><button aria-pressed={f.source==null} onClick={()=>set({...f,source:null})}>الكل</button>
  {sources.slice(0,manager?4:2).map((s,i)=><button key={s} aria-pressed={f.source===i} onClick={()=>set({...f,source:i as SalesSource})}>{s}</button>)}</div>
  <b>نوع الحركة</b>
  <div className="f8choices"><button aria-pressed={!f.kind} onClick={()=>set({...f,kind:null})}>الكل</button>
  {Object.entries(kinds).map(([k,text])=><button key={k} aria-pressed={f.kind===k} onClick={()=>set({...f,kind:k as SalesQuery["kind"]})}>{text}</button>)}</div>
  <label>البحث في الحركات<input value={f.query||""} maxLength={70} onChange={e=>set({...f,query:e.target.value})} placeholder="رقم الطلب أو الفريق أو الاسم"/></label>
  {f.teamId&&<button className="f8soft" onClick={()=>set({...f,teamId:null})}>إلغاء تخصيص الفريق</button>}
  <div className="f8sticky"><button className="f8primary" disabled={!ok} onClick={()=>apply(f)}>عرض الحركات</button></div>
 </div>;
}
function Lines({rows,hidden,go}:{rows:SalesMovement[];hidden:boolean;go:Common["go"]}){
 const today=damascusDay();
 const groups=new Map<string,SalesMovement[]>();
 for(const r of rows){const d=date.format(new Date(r.at));if(!groups.has(d))groups.set(d,[]);groups.get(d)!.push(r);}
 return <>{[...groups].map(([d,items])=><section className="f8day" key={d}>
  <div className="f8bar"><b>{d===today?"اليوم":day(d)}</b><small>{d===today?day(d):""}</small></div>
  <div className="f8box">{items.map(x=>{
    const paid=x.kind==="paid", Arrow=x.kind==="return"?Undo2:x.delta<0?ArrowUpRight:ArrowDownLeft;
    const label=x.team?[x.teamNumber?"الفريق "+ar(x.teamNumber):x.team,x.route?"عبر "+x.route:x.supervisor].filter(Boolean).join(" · "):x.customer||(!hidden&&x.reason)||"";
    return <button className={"f8entry "+(paid?"f8post":x.delta<0?"f8out":"f8in")} key={x.uid} onClick={()=>go({k:"movement",row:x})}>
     <i><Arrow size={18} color="currentColor" aria-hidden/></i>
     <span className="f8text"><b>{movementTitle(x)}</b><small>{label}</small><small>{x.order?"طلب ":"مرجع "}<bdi dir="ltr">{x.order??x.ref}</bdi> · <bdi>{timeOf(x.at)}</bdi></small></span>
     <span className="f8right"><bdi>{money(paid?x.face:x.delta,hidden,!paid)}</bdi><small>{paid?"المتاح ثابت":<>المتاح <bdi>{hidden?"••••":formatAmount(x.after)}</bdi></>}</small></span>{chev}
    </button>;
  })}</div></section>)}</>;
}

export function Statement({identity,go,hidden,initial,services,active}:Common&{active:boolean;initial?:SalesQuery}){
 const [filter,set]=useState<SalesQuery>({...interval(30), ...initial});
 const [search,type]=useState(filter.query??"");
 const [sheet,show]=useState<"period"|"filter">();
 const dialog=useRef<HTMLDialogElement>(null);
 const q={...filter,query:normalize(search)||undefined,limit:40};
 const key=JSON.stringify(q);
 const request=useRead(key,s=>readSalesStatement(q,s),search?220:0);
 const first=request.value;
 // Only the unfiltered wallet totals stay mounted during a search. A new
 // owner remounts this component. A failed read clears the retained totals.
 const [retained,retain]=useState<{available:number;held:number}>();
 if(first&&(first.available!==retained?.available||first.held!==retained?.held))
   retain({available:first.available,held:first.held});
 if(request.failed&&retained)retain(undefined);
 const wallet=first??(request.failed?undefined:retained);
 const [expanded,extend]=useState<{first:SalesStatement;page:SalesStatement}>();
 const l=expanded&&expanded.first===first?expanded.page:first;
 const [busy,wait]=useState<string>(),[problem,warn]=useState("");
 const job=useRef<AbortController|null>(null);
 const [work,setWork]=useState({first,active,hidden});
 if(work.first!==first||work.active!==active||work.hidden!==hidden){
  setWork({first,active,hidden});wait(undefined);warn("");
 }
 useEffect(()=>()=>{job.current?.abort();job.current=null;},[key,hidden,first,active]);
 useEffect(()=>{if(sheet)dialog.current?.showModal();},[sheet]);
 const manager=identity.role!=="supervisor";
 const reset=(filter:SalesQuery)=>{dialog.current?.close();show(undefined);set(filter);type(filter.query||"");};
 async function more(pdf:boolean){
   if(!active||!l||!first||job.current||pdf&&hidden)return;
   const ticket=new AbortController();job.current=ticket;
   const alive=()=>!ticket.signal.aborted;
   wait(pdf?"0%":"more");warn("");
   try{
    if(pdf){
     const data=await completeStatement(readSalesStatement,{...q,asOf:l.asOf},ticket.signal,p=>{if(alive())wait(ar(p)+"٪");});
     if(!alive())return;
     if(data.count!==l.count||data.delta!==l.delta||data.available!==l.available)throw Error("تغيّر الكشف.");
     const {downloadStatement}=await import("./statementPDF.web");
     if(alive())await downloadStatement(identity.name,data,labels(q),ticket.signal);
    }else{
     const page=await readSalesStatement({...q,asOf:l.asOf,before:l.next},ticket.signal);
     if(alive())extend({first,page:{...page,rows:checkedRows(first,l.rows,page)}});
    }
   }catch{if(alive())warn("تعذّر إكمال الكشف. حدّثي البيانات ثم أعيدي المحاولة.");}
   finally{if(alive()){job.current=null;wait(undefined);}}
 }
 const period=q.from===interval(30).from&&q.to===damascusDay(), label=labels(q);
 const actions:[JasmineMark,string,Page][]=[["chart","مصادر أرباحي",{k:"insights"}]];
 if(manager)actions.push(["team","ترتيب الفرق",{k:"ranks"}]);
 actions.push(["order","المتوقّع",{k:"pending"}]);
 return <div className="f8root f8statement">
  {wallet?<div className="sixBanner f8summary">
   <div className="f8bar"><button className="f8available" onClick={()=>go({k:"parts"})}><span>الرصيد المالي المتاح {chev}</span><Amount n={wallet.available} hidden={hidden}/></button>
   <button className="f8collect" onClick={()=>go({k:"pickups"})}><JasmineIcon name="wallet" size={25}/>طلب قبض</button></div>
   <div className="f8bar f8held"><button onClick={()=>go({k:"pickups"})}>محجوز للقبض <bdi>{money(wallet.held,hidden)}</bdi></button><button onClick={()=>go({k:"parts"})}>تفاصيل الرصيد {chev}</button></div>
  </div>:!request.failed?<div className="ncSummaryPending" aria-hidden/>:null}
  <div className="f8quick">{actions.map(([mark,title,page])=><button key={title} onClick={()=>go(page)}><JasmineIcon name={mark} size={25}/><span>{title}</span></button>)}
  {services&&<button onClick={services}><JasmineIcon name="gear" size={25}/>المحفظة</button>}</div>
  <div className="f8toolbar">
   <div className="f8search"><Search size={17} aria-hidden/><input aria-label="بحث في الحركات" value={search} onChange={e=>type(e.target.value)} placeholder={manager?"طلب، فريق، مشرفة أو نائبة":"رقم الطلب أو اسم الزبونة"} maxLength={70}/>{!!search&&<button aria-label="مسح البحث" onClick={()=>type("")}><X size={16}/></button>}</div>
   <button className={"f8filterBtn"+(label?" f8filtered":"")} onClick={()=>show("filter")}><SlidersHorizontal size={16} color="currentColor"/>تصفية</button>
  </div>
  <div className="f8strip">
   <button className="f8period" onClick={()=>show("filter")}><CalendarDays size={16} color="currentColor"/>{period?"٣٠ يوماً":"الفترة"}<ChevronDown size={12} color="currentColor"/></button>
   {([null,"profit","return","payout","bonus","deposit","deduct","adjust"] as const).map(k=><button key={k??"all"} aria-pressed={(q.kind??null)===k} onClick={()=>set({...filter,kind:k})}>{k?kinds[k]:"الكل"}</button>)}
  </div>
  {(label||!period)&&<div className="f8labels"><button onClick={()=>show("filter")}>{label||"فترة مخصّصة"}</button><button onClick={()=>reset(interval(30))}>مسح الكل <X size={14}/></button></div>}
  {problem&&<button role="alert" className="f8soft" onClick={request.retry}>{problem}</button>}
  {l?<><div className="f8periodRow"><button onClick={()=>show("period")}><b>ملخّص الفترة</b><small>{periodDate.format(new Date(l.period.from+"T12:00Z"))} – {periodDate.format(new Date(l.period.to+"T12:00Z"))}</small>{chev}</button>
   <button className="f8pdf" disabled={hidden||!l.count||!!busy} onClick={()=>void more(true)}><Download size={16} color="currentColor"/>{hidden?"التصدير مخفي":busy&&busy!=="more"?busy:label||!period?"تصدير النتائج PDF":"كشف كامل PDF"}</button></div>
   <div className="f8bar f8stats"><button aria-label="تبديل ترتيب الحركات" onClick={()=>set({...filter,asc:!q.asc})}>{q.asc?<ArrowUp size={15} color="currentColor"/>:<ArrowDown size={15} color="currentColor"/>} {ar(l.count)} حركة · {q.asc?"الأقدم":"الأحدث"}</button><span>أثرها على المتاح <bdi>{money(l.delta,hidden,true)}</bdi></span></div>
   <Lines rows={l.rows} go={go} hidden={hidden}/>
   {l.next&&<button className="f8soft" disabled={!!busy} onClick={()=>void more(false)}>{busy==="more"?"جارٍ التحميل…":"عرض المزيد"}</button>}
   {!l.count&&<div className="f8box f8empty">لا حركات مطابقة<button onClick={()=>reset(interval(30))}>عرض جميع الحركات</button></div>}
  </>:<LoadState {...request}/>}
  <dialog ref={dialog} className="ncDialog" aria-label={sheet==="period"?"ملخّص الفترة":"تصفية الحركات"} onClose={()=>show(undefined)}>
   <div className="f8bar"><b>{sheet==="period"?"ملخّص الفترة":"تصفية الحركات"}</b><button aria-label="إغلاق" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
   {sheet==="filter"?<Filter q={q} apply={reset} manager={manager}/>:sheet==="period"&&l&&<>
    <small>كل حركات الحساب قبل تصفية المصدر أو الفريق</small>
    <div className="f8paper">{[["المتاح أول الفترة",l.period.open],["الإضافات",l.period.plus],["الحسميات",-l.period.minus],["المتاح آخر الفترة",l.period.close],["أثر النتائج المختارة",l.delta]].map(([key,v])=><div className="f8bar" key={key}>{key}<bdi>{money(Number(v),hidden,true)}</bdi></div>)}</div>
    {l.period.heldOpen!=null&&l.period.heldClose!=null&&l.period.heldOut!=null&&l.period.heldIn!=null&&<div className="f8paper">
      <b>محجوز للقبض</b>
      {[["أول الفترة",l.period.heldOpen],["حجوزات جديدة",l.period.heldIn],["مبالغ قُبضت أو فُكّ حجزها",-l.period.heldOut],["آخر الفترة",l.period.heldClose]].map(([key,v])=><div className="f8bar" key={key}>{key}<bdi>{money(Number(v),hidden)}</bdi></div>)}
      <small>عند القبض يُسوّى المبلغ المحجوز من دون خصمه من المتاح مرة أخرى.</small>
    </div>}
   </>}
  </dialog>
 </div>;
}
