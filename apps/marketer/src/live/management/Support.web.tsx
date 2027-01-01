import React, { useEffect, useRef, useState } from "react";
import { Sheet } from "../storefront/controls";
import type { SalesScope, ScopeTeam } from "./scopeData";
import { useFinishSheet } from "./teams/controls";
import { ar, latin, periodName, productOptions, teamTitle } from "./teams/directory";
import { useJasmine, usePalette, useTextScale } from "../../design/Theme";
import { useRead } from "./read";

import { randomUUID } from "expo-crypto";
import { Check, ChevronLeft, ClipboardCheck, MessageCircle, Minus, Plus, RotateCw, Target } from "lucide-react-native";
import { createSupportPlan, loadSupportBaseline, loadSupportPlans, updateSupportPlan,
  type SupportKind, type SupportPlan } from "./supportData";

type Props = {
  scope: SalesScope;
  team?: ScopeTeam;
  hidden: boolean;
  close: () => void;
  onChat?: (peerId: string, teamId: string) => void;
  productIds?: string[];
  sort?: string;
};

const names: Record<SupportKind,string> = {
  seed:"أول عضوة ثم أول تسليم لها", sellers:"بائعات المنتج من المسوّقات", pieces:"صافي قطع المسوّقات",
  personal:"صافي قطع المشرفة", active:"البائعات الفعليّات", delivery:"تسليمات المسوّقات",
  own:"تسليمات المشرفة الخاصة", contest:"مشاركات حقّقن مبيعات", late:"معالجة الطلبات المتأخّرة", repeat:"بائعات أتممن تسليماً ثانياً",
};
const hints: Record<SupportKind,string> = {
  seed:"ننتظر انضمام عضوة جديدة ثم تسليم أول طلب لها.",
  sellers:"تُحسب كل مسوّقة مرة واحدة عند تسليم قطعة من الاختيار، دون بيع المشرفة.",
  pieces:"صافي القطع المسلّمة من المنتجات المحدّدة بعد المرتجعات، دون بيع المشرفة.",
  personal:"صافي قطع المشرفة الخاصة من الاختيار بعد المرتجعات، دون مبيعات المسوّقات.",
  active:"تُحسب كل مسوّقة حقّقت تسليماً مرة واحدة، دون المشرفة.",
  delivery:"عدد طلبات المسوّقات المسلّمة، دون طلبات المشرفة.",
  own:"عدد طلبات المشرفة الخاصة المسلّمة، دون طلبات الفريق.",
  contest:"تُحسب كل مسوّقة باعت في تحدّيات الفريق مرة واحدة خلال فترة القياس.",
  late:"نتابع الطلبات المتأخّرة المفتوحة عند إنشاء الخطّة فقط.",
  repeat:"تُحسب كل مسوّقة أتمّت تسليم طلبين مختلفين على الأقل.",
};
const states = {open:"بانتظار البدء", started:"قيد المتابعة", done:"مكتملة"};
const value = (k:SupportKind,n:number) => k==="seed" ? ["دون عضوات","انضمّت عضوة","أول تسليم"][n] : ar(n);
const format = (stamp:string,time=false) => new Date(stamp).toLocaleDateString("ar-SY",{
  timeZone:"Asia/Damascus",day:"numeric",month:"short",...(time?{hour:"numeric",minute:"2-digit"}:{})});
const after = (stamp:string,days:number) => new Date(Date.parse(stamp)+days*86400000).toISOString();
const byProduct = (kind:SupportKind) => ["sellers","pieces","personal"].includes(kind);

function Header({team,kind,base,goal,products}:{team:ScopeTeam;kind:SupportKind;base:number;goal:number|null;products:string[]}) {
  return <header>
    <div className="sp7row"><b>{teamTitle(team)}{team.supervisorName?" · "+team.supervisorName:""}</b><Target size={27} color="currentColor" aria-hidden/></div>
    {team.number>0&&<small>{team.name}</small>}
    <div className="sp7panel">
      <b>{names[kind]}</b>{products.map((p,i)=><small key={i}>{p}</small>)}
      <div className="sp7duo"><span><small>خطّ الأساس</small><b>{value(kind,base)}</b></span>
      <span><small>الهدف</small><b>{goal==null?"—":value(kind,goal)}</b></span></div>
    </div>
  </header>;
}

function Timeline({days,start,check,end}:{days:number;start:string;check:string;end:string}) {
  return <>
    <b>فترة القياس · {days===1?"يوم واحد":periodName(days)}</b>
    <div className="sp7timeline">
      <span><small>بدء القياس</small><b>{format(start)}</b></span>
      {days>7&&<span><small>مراجعة أولية</small><b>{format(check)}</b></span>}
      <span><small>قياس النتيجة</small><b>{format(end)}</b></span>
    </div>
  </>;
}

function Trouble({failed,retry}:{failed:boolean;retry:()=>void}) {
  return failed?<section role="alert">تعذّر تحميل البيانات. تحقّقي من الاتصال وصلاحياتكِ.
    <button onClick={retry}>إعادة المحاولة</button></section>:<small role="status">جارٍ تحميل البيانات…</small>;
}

type Save = (payload:object, write:(requestId:string,signal:AbortSignal)=>Promise<string>)=>void;
type ActionProps = {busy:boolean;save:Save;error:string};
type DraftProps = Props & ActionProps & {team:ScopeTeam; plans:SupportPlan[]; open:(id:string)=>void};

function Draft(props:DraftProps) {
  const {team:t,scope,sort,plans,open,busy}=props;
  const ids=Array.from(new Set(props.productIds)).sort();
  const choices:SupportKind[]=!t.members?["seed"]:ids.length?
    (sort?.startsWith("personal")?["personal","sellers","pieces"]:["sellers","pieces","personal"]):
    ["active","delivery","repeat","own","contest"];
  if(t.members&&!ids.length&&t.late)choices.push("late");
  const initial=sort==="personal"?"own":sort==="contests"?"contest":sort==="late"?"late":sort==="delivered"?"delivery":choices[0];
  const [kind,choose]=useState<SupportKind>(choices.includes(initial)?initial:choices[0]);
  const input={teamId:t.id,kind,days:scope.days,productIds:byProduct(kind)?ids:[]};
  const key=JSON.stringify(input);
  const existing=plans.find(p=>p.teamId===t.id&&p.state!=="done"&&p.kind===kind&&
    JSON.stringify([...p.productIds].sort())===JSON.stringify(input.productIds));
  const base=useRead(existing?null:key,signal=>loadSupportBaseline(input,signal));
  const products=productOptions(scope.teams);
  const selected=products.filter(p=>input.productIds.includes(p.id)).map(p=>p.name);
  if(input.productIds.length>40)return <section role="alert">اختاري حتى ٤٠ منتجاً في التقرير لإنشاء خطّة واحدة.</section>;
  if(input.productIds.length!==selected.length)return <section role="alert">راجعي اختيار المنتجات في التقرير الحالي.</section>;
  return <>
    {choices.length>1&&<section><label>مؤشر نجاح الخطّة<select disabled={busy} value={kind} onChange={e=>choose(e.target.value as SupportKind)}>
      {choices.map(k=><option key={k} value={k}>{names[k]}</option>)}
    </select></label></section>}
    {existing?<section>توجد خطة مفتوحة لهذا المؤشر.
      <button onClick={()=>open(existing.id)}>متابعة الخطّة</button></section>:
      !base.value?<Trouble {...base}/>:<Fields key={key} {...props} input={input} reading={base.value} products={selected} retry={base.retry}/>}
  </>;
}

function Fields({input,reading,products,team,busy,error,save,retry,scope}:DraftProps & {
  input:Parameters<typeof loadSupportBaseline>[0];reading:Awaited<ReturnType<typeof loadSupportBaseline>>;products:string[];retry:()=>void;
}) {
  const {base,max,assignees,period,from,to}=reading;
  const {kind,days}=input;
  const instant=kind==="late"||kind==="seed";
  const suggested=instant?max:Math.min(max,base+(kind==="sellers"?2:Math.max(1,Math.ceil(base*.1))));
  const [raw,write]=useState(String(suggested));
  const [person,assign]=useState(assignees.find(x=>x.id===team.supervisorId)?.id||assignees[0]?.id||"");
  const [text,edit]=useState("");
  const [minutes,schedule]=useState(60);
  const n=latin(raw.trim()),goal=Number(n),min=Math.max(1,base);
  const valid=/^\d+$/.test(n)&&goal>=min&&goal<=max;
  const payload={...input,base,period,goal,minutes,assigneeId:person,action:text.trim()};
  const ready=valid&&!!person&&payload.action.length>=3&&!busy;
  return <>
    <Header team={team} kind={kind} base={base} goal={valid?goal:null} products={products}/>
    <section>
      {kind!=="seed"&&<div className="sp7row"><b>العدد المستهدف</b>
        <div className="sp7step">
          <button disabled={busy||!valid||goal<=min} aria-label="إنقاص الهدف" onClick={()=>write(String(goal-1))}><Minus size={17} color="currentColor"/></button>
          <input inputMode="numeric" aria-label="العدد المستهدف" aria-invalid={!valid} disabled={busy} maxLength={9} dir="ltr" value={raw} onChange={e=>write(e.target.value)}/>
          <button disabled={busy||!valid||goal>=max} aria-label="زيادة الهدف" onClick={()=>write(String(goal+1))}><Plus size={17} color="currentColor"/></button>
        </div>
      </div>}
      {!valid&&<small role="alert">{max<min?"لا يتاح هدف لهذا المؤشر حالياً.":"اختاري عدداً صحيحاً بين "+ar(min)+" و"+ar(max)+"."}</small>}
      <small>{hints[kind]}</small>
      <small>{instant?"الأساس عند إنشاء الخطّة":"فترة الأساس · "+format(from)+" – "+format(to)}</small>
    </section>
    <section>
      <Timeline days={days} start={after(to,instant?0:1)} check={after(to,7)} end={after(to,days)}/>
      <small>{instant?"تبدأ المتابعة عند اعتماد الخطّة.":"نقارن فترتين متساويتين. يبدأ القياس غداً."}</small>
    </section>
    <section>
      <label>المسؤولة<select value={person} disabled={busy} onChange={e=>assign(e.target.value)}>
        {assignees.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select></label>
      {!person&&<small role="alert">لا تتوافر مسؤولة ضمن نطاقكِ الحالي.</small>}
      <label>الخطوة المتّفق عليها<textarea disabled={busy} value={text} rows={3} onChange={e=>edit(e.target.value)}
        placeholder="اكتبي خطوة محدّدة يمكن مراجعتها مع المسؤولة" maxLength={600}/></label>
      {text.length>0&&payload.action.length<3&&<small role="alert">اكتبي ثلاثة أحرف على الأقل.</small>}
      <label>متابعة بدء العمل<select disabled={busy} value={minutes} onChange={e=>schedule(Number(e.target.value))}>
        <option value={0}>الآن</option><option value={30}>بعد نصف ساعة</option><option value={60}>بعد ساعة</option><option value={180}>بعد ثلاث ساعات</option>
      </select></label>
      <small>هذا الموعد لمتابعة بدء العمل فقط. {person&&person!==scope.userId?
        "تصل الخطوة المتّفق عليها إلى المسؤولة في محادثة الإدارة.":"تظهر الخطّة في متابعاتكِ."}</small>
      {error&&<><small role="alert">{error}</small><button onClick={retry} disabled={busy}>تحديث خطّ الأساس</button></>}
      <button data-testid="management-support-create" className="sp7primary" disabled={!ready}
        onClick={()=>ready&&save(payload,(requestId,signal)=>createSupportPlan({...payload,requestId},signal))}>
        <ClipboardCheck size={18} color="currentColor"/>{busy?"جارٍ الحفظ…":"تأكيد خطة الدعم"}
      </button>
    </section>
  </>;
}

function Tracking({p,team,scope,hidden,save,busy,error,chat}:Props & ActionProps & {
  p:SupportPlan;team:ScopeTeam;chat?:()=>void;
}) {
  const [note,edit]=useState("");
  const [confirm,ask]=useState(false);
  const instant=p.kind==="late"||p.kind==="seed";
  const start=instant?p.createdAt:after(p.createdAt,1);
  const transition=(state:"started"|"done")=>save({id:p.id,note:note.trim(),state},async (request,signal)=>{
    await updateSupportPlan(p.id,state,note.trim(),request,signal);
    return p.id;
  });
  const [now,clock]=useState(()=>Date.now());
  useEffect(()=>{
    if(p.state!=="open")return;
    const timer=setInterval(()=>clock(Date.now()),30_000);
    return ()=>clearInterval(timer);
  },[p.state]);
  const due=p.state==="open"&&Date.parse(p.dueAt)<now;
  const reached=p.current>=p.goal;
  const peerName=p.authorId===scope.userId?p.assignee:p.author;
  return <>
    <Header team={team} kind={p.kind} base={p.base} goal={p.goal} products={p.products}/>
    <section>
      <b>{states[p.state]} · {p.assignee}</b>
      {hidden?<small>أظهري المبالغ لقراءة النصوص الخاصة بالخطّة.</small>:<div className="sp7text">{p.action}</div>}
      <small>متابعة البدء · {format(p.dueAt,true)}{due?" · تجاوزت الموعد":""}</small>
      {chat&&<button onClick={chat} disabled={busy}><MessageCircle size={17} color="currentColor"/>محادثة {peerName}</button>}
    </section>
    <section>
      <Timeline days={p.days} start={start} check={p.checkpointAt} end={p.measureAt}/>
      <small>{hints[p.kind]}</small>
      <div className="sp7row"><b>قياس الأثر</b><b>{value(p.kind,p.current)} من {value(p.kind,p.goal)}</b></div>
      <progress aria-label={names[p.kind]} max={p.goal} value={Math.min(p.current,p.goal)}/>
      <small>{p.complete?(reached?"بلغ الفريق الهدف في فترة القياس.":"انتهت الفترة قبل بلوغ الهدف."):
        "لم تكتمل مدّة القياس بعد. تُحدَّث النتيجة من بيانات الفريق."}</small>
    </section>
    <section>
      <b>سجلّ المتابعة</b><small>أنشأت {p.author} الخطّة · {format(p.createdAt,true)}</small>
      {p.events?.map(event=><div key={event.state}>
        <small>{states[event.state]} · {event.actor} · {format(event.at,true)}</small>
        {!hidden&&event.note&&<div className="sp7text">{event.note}</div>}
      </div>)}
      {!hidden&&!p.events?.length&&p.note&&<div className="sp7text">{p.note}</div>}
      {p.state!=="done"&&<>
        <label>ملاحظة المتابعة<textarea rows={2} maxLength={600} value={note} disabled={busy||confirm}
          onChange={e=>edit(e.target.value)} placeholder="ما الذي تغيّر منذ آخر مراجعة؟"/></label>
        {error&&<small role="alert">{error}</small>}
        {confirm?<><small>هل انتهت المتابعة؟ لن تتمكّني من تعديل حالتها بعد الإنهاء.</small>
          <button className="sp7primary" disabled={busy} onClick={()=>transition("done")}>تأكيد الإنهاء</button>
          <button disabled={busy} onClick={()=>ask(false)}>رجوع</button></>:<>
          {p.state==="open"&&<button className="sp7primary" data-testid="management-support-start" disabled={busy} onClick={()=>transition("started")}>
            <Check size={17} color="currentColor"/>بدء العمل</button>}
          <button disabled={busy} data-testid="management-support-done" onClick={()=>ask(true)}>إنهاء المتابعة</button>
        </>}
      </>}
    </section>
  </>;
}

export function Support(props:Props) {
  const {scope,team,productIds,sort}=props;
  const context=JSON.stringify([scope.userId,scope.role,scope.days,scope.to,team?.id,productIds,sort]);
  return <Panel key={context} {...props}/>;
}

function Panel(props:Props) {
  const {scope,team,close,onChat}=props;
  const manager=scope.role!=="supervisor";
  const {sheet,finish}=useFinishSheet(close);
  const c=usePalette(),jade=useJasmine(),scale=useTextScale();
  const [page,show]=useState("list");
  const [limit,take]=useState(6);
  const [busy,lock]=useState(false);
  const [error,warn]=useState("");
  const [notice,report]=useState("");
  const request=useRef<{key:string;id:string}|null>(null);
  const flight=useRef<AbortController|null>(null);
  useEffect(()=>()=>flight.current?.abort(),[]);
  const query=useRead(scope.userId,loadSupportPlans);
  const teams=new Map(scope.teams.map(t=>[t.id,t]));
  const plans=(query.value||[]).filter(p=>teams.has(p.teamId)&&(!team||team.id===p.teamId)&&
    (p.authorId===scope.userId||p.assigneeId===scope.userId));
  const canCreate=manager&&team&&teams.has(team.id);
  const selected=plans.find(p=>p.id===page);
  const t=selected&&teams.get(selected.teamId);
  const create=canCreate&&(page==="new"||(page==="list"&&query.value&&!plans.length));
  const peer=selected&&(selected.authorId===scope.userId?selected.assigneeId:selected.authorId);
  const open=(id:string)=>{warn("");report("");show(id);};
  const save:Save=async(payload,write)=>{
    if(flight.current)return;
    const controller=new AbortController();
    const key=JSON.stringify(payload);
    flight.current=controller;
    lock(true);warn("");report("");
    try {
      if(request.current?.key!==key)request.current={key,id:randomUUID()};
      const id=await write(request.current.id,controller.signal);
      if(!controller.signal.aborted){
        request.current=null;
        show(id);report(create?"سُجّلت خطة الدعم في المتابعات":"حُدّثت المتابعة");
        query.retry();
      }
    } catch(e) {
      if(!controller.signal.aborted)warn(e instanceof Error&&/^[\u0600-\u06ff]/.test(e.message)?e.message:
        "تعذّر تأكيد الحفظ. راجعي المتابعات أو أعيدي المحاولة.");
    } finally {
      flight.current=null;
      if(!controller.signal.aborted)lock(false);
    }
  };
  const actions={busy,error,save};
  const clickChat=onChat&&peer&&peer!==scope.userId&&t?()=>finish(()=>onChat(peer,t.id)):undefined;
  const back=()=>open("list");
  const title=create?"خطة دعم":selected?"متابعة الخطّة":"خطط الدعم";
  const variables={"--ink":c.ink,"--muted":c.inkSoft,"--brand":c.brand,"--surface":c.surface,"--on":c.onBrand,
    "--green":c.brandSoft,"--border":c.line,"--field":c.fieldLine,"--alert":c.danger,"--gold":c.gold,
    "--start":c.heroFrom,"--end":c.heroTo,"--light":c.onHero,"--radius":jade?"20px":"14px",fontSize:15*scale} as React.CSSProperties;
  return <Sheet title={title} {...sheet} busy={busy} focusKey={page} resetStepScroll
    holdClose={via=>{if(via!=="back"||page==="list")return false;back();return true;}}>
    <div className="ncSupport8" dir="rtl" style={variables} key={page}>
      <style>{styles}</style>
      {(page!=="list"||!create)&&<div className="sp7row">
        {page!=="list"?<button onClick={back} disabled={busy}>خطط الدعم</button>:<b>الخطط · {ar(plans.length)}</b>}
        <button disabled={busy} aria-label="تحديث خطط الدعم" onClick={()=>{warn("");report("");query.retry();}}>
          <RotateCw size={17} color="currentColor"/></button>
      </div>}
      {notice&&<b role="status">{notice}</b>}
      {!query.value?<Trouble {...query}/>:create&&team?
        <Draft {...props} {...actions} team={team} open={open} plans={plans}/>:
        selected&&t?<Tracking {...props} {...actions} p={selected} team={t} chat={clickChat}/>:
        page!=="list"?<section role="alert">لم تعد الخطّة ضمن نطاق المتابعات الحالي.</section>:<>
          {canCreate&&<button className="sp7primary" onClick={()=>open("new")}><Plus size={18} color="currentColor"/>خطّة جديدة</button>}
          {!plans.length&&<section>{manager?"اختاري فريقاً من التقرير، ثم افتحي «خطة دعم» لتحديد المؤشّر والهدف.":"ستظهر هنا الخطط التي تعتمدها المديرة لفريقكِ."}</section>}
          {plans.slice(0,limit).map(p=><button key={p.id} data-testid={"management-support-"+p.id} className="sp7link" onClick={()=>open(p.id)}>
            <span><b>{teamTitle(teams.get(p.teamId)!)} · {names[p.kind]}</b>
              {!!p.products.length&&<small>{p.products.join(" · ")}</small>}
              <small>{p.assignee} · {states[p.state]} · {format(p.measureAt)}</small>
              <small>{value(p.kind,p.current)} من {value(p.kind,p.goal)}</small></span>
            <ChevronLeft size={18} color="currentColor"/>
          </button>)}
          {plans.length>limit&&<button onClick={()=>take(n=>n+12)}>عرض المزيد</button>}
        </>}
    </div>
  </Sheet>;
}

const styles=`
.ncSupport8,.ncSupport8 *{box-sizing:border-box;min-width:0}
.ncSupport8,.ncSupport8 :is(header,section,label,.sp7panel){display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.ncSupport8{font:15px/1.65 Arabic,system-ui,sans-serif;color:var(--ink);text-align:start;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.ncSupport8 :is(b,label,button){font:inherit;font-family:ArabicBold,system-ui,sans-serif;font-weight:400}
.ncSupport8 small{display:block;color:var(--muted);font:.88em/1.6 Arabic,system-ui,sans-serif}
.ncSupport8 [role=alert]{color:var(--alert)}
.ncSupport8 label{color:var(--brand);gap:6px}
.ncSupport8 :is(header,section){padding:14px;border-radius:var(--radius)}
.ncSupport8 header{background:linear-gradient(138deg,var(--start),var(--end));color:var(--light);gap:5px}
.ncSupport8 header small{color:inherit}
.ncSupport8 .sp7panel{background:#ffffff0d;border:1px solid #ffffff35;border-radius:14px;text-align:center;padding:10px;gap:4px;margin-block-start:6px}
.ncSupport8 :is(.sp7duo,.sp7timeline){display:flex;text-align:center;gap:4px}
.ncSupport8 .sp7duo{padding:8px 0 2px;border-top:1px solid #ffffff2d;margin-block-start:6px}
.ncSupport8 :is(.sp7duo,.sp7timeline)>span{flex:1;padding-inline:2px}
.ncSupport8 .sp7duo b{font-size:1.22em}
.ncSupport8 .sp7duo span+span{border-inline-start:1px solid #ffffff45}
.ncSupport8 .sp7timeline{color:var(--brand);background:var(--green);border-radius:14px;padding:10px 3px;font-size:.9em}
.ncSupport8 .sp7timeline span+span{border-inline-start:1px solid var(--border)}
.ncSupport8 section{background:var(--surface);border:1px solid var(--border)}
.ncSupport8 :is(select,textarea,input){display:block;width:100%;max-width:100%;background:var(--surface);color:var(--ink);padding:8px 10px;border:1px solid var(--field);border-radius:13px;font:max(16px,1em)/1.65 Arabic,system-ui,sans-serif;min-height:47px}
.ncSupport8 textarea{resize:vertical}
.ncSupport8 :is(button,select,input,textarea):focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.ncSupport8 :is(.sp7step,.sp7row){display:flex;align-items:center;gap:7px;justify-content:space-between;flex-wrap:wrap}
.ncSupport8 .sp7step input{width:72px;text-align:center;padding:4px}
.ncSupport8 button{padding:7px 10px;border:0;border-radius:13px;display:flex;align-items:center;justify-content:center;gap:7px;font-size:.95em;min-height:45px;min-width:45px;cursor:pointer;color:var(--brand);background:var(--green);touch-action:manipulation}
.ncSupport8 button:disabled{opacity:.5;cursor:default}
.ncSupport8 button.sp7primary{color:var(--on);background:var(--brand);min-height:49px;font-size:1em}
.ncSupport8 button.sp7link{justify-content:space-between;text-align:start;padding:12px;border-radius:16px}
.ncSupport8 button.sp7link span{flex:1;overflow-wrap:anywhere}
.ncSupport8 svg{flex:none}
.ncSupport8 progress{width:100%;height:12px;accent-color:var(--brand)}
.ncSupport8 .sp7text{white-space:pre-wrap;unicode-bidi:plaintext}
@media(max-width:374px){.ncSupport8 .sp7step{width:100%}.ncSupport8 .sp7step input{flex:1}}
@media(prefers-reduced-motion:no-preference){
  .ncSupport8 :is(header,section,.sp7link){animation:ncSupportEntry .27s cubic-bezier(.21,.74,.21,1)}
  .ncSupport8 button{transition:transform .2s cubic-bezier(.21,.74,.21,1),background .23s,color .19s}
  .ncSupport8 button:active:not(:disabled){transform:scale(.98);transition-duration:.09s}
}
@keyframes ncSupportEntry{from{opacity:.05;transform:translateY(6px)}to{opacity:1;transform:none}}
`;
