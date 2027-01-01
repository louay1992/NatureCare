import React, { useState } from "react";
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronLeft, ClipboardList, Scale } from "lucide-react-native";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useRead } from "./read";
import { ar, movementTitle, sources } from "./finance";
import { readSalesInsights, readSalesStatement, type SalesMovement, type SalesSource } from "./statementData";
import { money, LoadState, Amount, type Common } from "./Statement.web";

export function Movement({row:r,go,hidden,identity}:Common & {row:SalesMovement}){
 const [show,toggle]=useState(false);
 const related=useRead(r.original,s=>readSalesStatement({uid:r.original!,limit:1},s));
 const linked=related.value?.rows.find(x=>x.uid===r.original);
 const line=(t:string,v:React.ReactNode)=><div className="mv8line"><span>{t}</span><b>{v}</b></div>;
 const stamp=new Date(r.at).toLocaleString("ar-SY-u-nu-latn",{timeZone:"Asia/Damascus",month:"long",day:"numeric",year:"numeric",hour:"2-digit",minute:"2-digit"});
 const paid=r.kind==="paid", refund=r.kind==="return",hold=r.kind==="hold";
 return <div className="mv8">
  <section className="mv8slip">
   <div className="mv8head">
    <div className="mv8heading"><div><small>{stamp}</small><h2>{movementTitle(r)}</h2></div>
     <i className="mv8seal"><JasmineIcon name={r.source!=null&&r.source>=2?"team":"wallet"} size={34}/></i>
    </div>
    <div className="mv8sum"><strong>{money(paid?r.face:r.delta,hidden,!paid)}</strong>
     <small>{paid?"المبلغ المصروف":refund?"المستردّ من الربح":hold?"حجز من المتاح":r.kind==="profit"?"حصّتي المقيّدة":"التغيّر في المتاح"}</small></div>
    <div className="mv8stamp"><span><CheckCircle2 size={15} color="currentColor"/>مقيّدة</span><span>مرجع الحركة <bdi dir="ltr">{r.ref}</bdi></span></div>
   </div>
   <div className="mv8tear" aria-hidden="true"/>
   <div className="mv8impact">
    <div><small>المتاح قبل الحركة</small><b>{money(r.before,hidden)}</b></div>
    <i><ArrowLeft color="currentColor" size={18}/></i>
    <div><small>المتاح بعد الحركة</small><b>{money(r.after,hidden)}</b></div>
   </div>
   {paid&&r.delta===0&&<div className="mv8flat">بقي المتاح ثابتاً، فقد خُصم المبلغ عند الحجز.</div>}
  </section>
  <section className="mv8box">
   {r.source!=null&&line("المصدر",sources[r.source])}
   {r.team&&<div className="mv8line"><span>الفريق</span><div><b>{r.teamNumber?"الفريق "+ar(r.teamNumber):r.team}</b>{r.teamNumber&&<small>{r.team}</small>}</div></div>}
   {r.supervisor&&line("المشرفة",r.supervisor)}
   {r.route&&line("مسار الإدارة",r.route)}
   {r.customer&&line("الزبونة",r.customer)}
   {r.order&&(r.teamId&&r.source!==0?
     <button className="mv8order" onClick={()=>go({k:"orders",teamId:r.teamId!,initialOrder:r.order!})}>
       <span><ClipboardList size={17} color="currentColor"/> طلب <bdi>{r.order}</bdi></span><b>عرض الطلب <ChevronLeft size={15}/></b></button>:line("رقم الطلب",r.order))}
   {!r.order&&line("صاحبة الحساب",identity.name)}
   {r.reason&&!hidden&&<p className="mv8hint">{r.reason}</p>}
  </section>
  <section className="mv8box mv8why">
    <button className="mv8toggle" onClick={()=>toggle(!show)} aria-expanded={show}><Scale size={18} color="currentColor"/>
     <b>{r.kind==="profit"?"كيف انحسب ربحي؟":refund?"كيف انحسب الاسترداد؟":"كيف تأثّر رصيدي؟"}</b><ChevronDown size={17} color="currentColor"/></button>
    {show&&<div className="mv8math">
     {r.base!=null&&line(refund?"المبلغ المرتجع":"أساس الحصّة",money(r.base,hidden))}
     {r.fee!=null&&line("الأجرة",money(r.fee,hidden))}
     {line("قيمة الحركة",money(r.face,hidden))}
     {line("أثرها على المتاح",money(r.delta,hidden,true))}
     {!hidden&&<div className="mv8eq" dir="ltr">{r.before.toLocaleString("en-US")} {r.delta<0?"−":"+"} {Math.abs(r.delta).toLocaleString("en-US")} = {r.after.toLocaleString("en-US")}</div>}
    </div>}
  </section>
  {linked?<section className="mv8box"><button className="mv8order" onClick={()=>go({k:"movement",row:linked})}>
    <span>الحركة الأصلية</span><b>{money(linked.delta,hidden,true)}<ChevronLeft size={16}/></b></button></section>:
    r.original&&<LoadState {...related}/>}
 </div>;
}

type View = "insights"|"ranks"|"pending";
export function Analysis({identity,hidden,go,view}:Common & {view:View}){
 const [days,change]=useState<7|14|30>(30);
 const [mode,tab]=useState(view);
 const [marked,select]=useState(new Set<string>());
 const [limit,more]=useState(24);
 const r=useRead(identity.userId+days,s=>readSalesInsights(days,s));
 const data=r.value;
 const manager=identity.role!=="supervisor";
 if(!data)return <LoadState {...r}/>;
 const added=data.pending.reduce((n,i)=>n+(marked.has(i.orderId)?i.amount:0),0);
 const total=data.current.reduce((n,v)=>n+v,0);
 const previous=data.previous.reduce((n,v)=>n+v,0);
 const link=(source:SalesSource,teamId?:string)=>go({k:"statement",filter:{source,teamId,from:data.from,to:data.to}});
 return <div className="f8root">
  <div className="f8choices">
   <button aria-pressed={mode==="insights"} onClick={()=>tab("insights")}>المصادر</button>
   {manager&&<button aria-pressed={mode==="ranks"} onClick={()=>tab("ranks")}>ترتيب الفرق</button>}
   <button aria-pressed={mode==="pending"} onClick={()=>tab("pending")}>المتوقّع</button>
  </div>
  {mode==="pending"?<>
   <div className="f8main"><span>المتاح بعد التسليم المفترض<Amount n={data.available+added} hidden={hidden}/></span><span>{money(added,hidden,true)}</span></div>
   <small>يبقى المتاح الحالي {money(data.available,hidden)}. اختاري الطلبات لمعرفة أثرها المحتمل. لا يتغيّر الطلب أو الرصيد عند التحديد.</small>
   <div className="f8bar"><b>{ar(new Set(data.pending.map(x=>x.orderId)).size)} طلباً</b>
    <button onClick={()=>select(marked.size?new Set():new Set(data.pending.map(x=>x.orderId)))}>{marked.size?"مسح التحديد":"تحديد الكل"}</button></div>
   <div className="f8box">{data.pending.slice(0,limit).map(x=><button className="f8link" key={x.orderId+x.source} aria-pressed={marked.has(x.orderId)}
    onClick={()=>{const next=new Set(marked);if(!next.delete(x.orderId))next.add(x.orderId);select(next);}}>
    <i className={"f8dot c"+x.source}/><span>طلب {x.order}<small>{x.team||sources[x.source]} · {x.awaitingCarrier?"بانتظار التسوية":"أرباح محتملة"}</small></span>
    <bdi>{money(x.amount,hidden,true)}</bdi>{marked.has(x.orderId)&&<CheckCircle2 size={18} color="currentColor"/>}
   </button>)}</div>
   {!data.pending.length&&<div className="f8paper">لا توجد أرباح متوقّعة لطلبات معلّقة حالياً.</div>}
  </>:<>
   <div className="f8main"><span>صافي أرباح الفترة<Amount n={total} hidden={hidden}/></span><span>عن الفترة السابقة <bdi>{money(total-previous,hidden,true)}</bdi></span></div>
   <div className="f8choices">{([7,14,30] as const).map(d=><button key={d} onClick={()=>change(d)} aria-pressed={d===days}>{ar(d)} {d===7?"أيام":"يوماً"}</button>)}</div>
   <small>من {data.from} إلى {data.to} مقارنةً بالفترة من {data.previousFrom} إلى {data.previousTo}</small>
   {mode==="insights"?<><b>من أين تأتي أرباحي؟</b>
    <div className="f8box">{sources.map((s,i)=>!manager&&i>1&&!data.current[i]?null:
    <button key={i} className="f8link" onClick={()=>link(i as SalesSource)}><i className={"f8dot c"+i}/><span>{s}
      <small>سابقاً {money(data.previous[i],hidden)}</small>
      {!hidden&&total>0&&<span className="ncTrack"><i className={"c"+i} style={{width:Math.max(0,Math.min(100,data.current[i]*100/total))+"%"}}/></span>}</span>
     <bdi>{money(data.current[i],hidden)}</bdi><ChevronLeft color="currentColor" size={14}/></button>)}</div>
   </>:<><b>الفرق حسب صافي حصّتي</b>
    <div className="f8box">{data.teams.slice(0,limit).map((t,i)=><button key={t.teamId+t.source} className="f8link" onClick={()=>link(t.source,t.teamId)}>
      <b>{ar(i+1)}</b><span>{t.team}<small>{t.supervisor} · {sources[t.source]}</small><small>سابقاً {money(t.previous,hidden)}</small></span>
      <bdi>{money(t.net,hidden)}</bdi><ChevronLeft size={14} color="currentColor"/></button>)}</div>
     {!data.teams.length&&<div className="f8paper">لا حصص إدارية لهذه الفترة.</div>}</>}
  </>}
  {(mode==="pending"?data.pending.length:mode==="ranks"?data.teams.length:0)>limit&&<button className="f8soft" onClick={()=>more(limit+24)}>عرض المزيد</button>}
 </div>;
}
