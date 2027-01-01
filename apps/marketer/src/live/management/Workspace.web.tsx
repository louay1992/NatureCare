import { useWebBack } from "../web/history";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ChevronRight, EyeOff, MessagesSquare } from "lucide-react-native";
import { JasmineIcon, type JasmineMark } from "../../design/JasmineIcon";
import { useJasmine, usePalette } from "../../design/Theme";
import { WEB_COLUMN } from "../../design/webColumn";
import { WalletScreen } from "../screens/WalletRoute";
import { loadSalesIdentity, loadSalesScope, type SalesScope } from "./scopeData";
import { useRead } from "./read";
import { TeamDirectory } from "./teams/TeamDirectory";
import { LoadState, Statement, Parts } from "./Statement.web";
import { Movement, Analysis } from "./Insights.web";
import { Inbox, Chat, UnreadCount } from "./Chat.web";
import type { Area, Destination, Page } from "./types";
import { workspaceStyle } from "./workspaceStyle";

const headings = {
  teams:"فرقي",people:"المشرفات",orders:"طلبات الفرق",follow:"المتابعات",statement:"كشف الحركات",parts:"تفاصيل الرصيد",
  movement:"تفاصيل الحركة",inbox:"محادثات الإدارة",thread:"المحادثة",pickups:"طلبات القبض",invite:"رمز الإحالة",
  insights:"مصادر أرباحي",ranks:"ترتيب الفرق",pending:"الأرباح المتوقّعة",summary:"أرباحي",
};
const tabs: [Area|"summary",JasmineMark,string][] = [
 ["teams","team","فرقي"],["people","account","المشرفات"],["orders","order","الطلبات"],["follow","clipboard","المتابعات"],["summary","wallet","أرباحي"],
];
const directory=(k:Page["k"]):k is Area=>k==="teams"||k==="people"||k==="orders"||k==="follow";
function Invite({code}:{code:string|null}){
 const [message,say]=useState("");
 return <div className="f8root"><div className="f8paper">
 <b>رمز الإحالة الخاص بي</b>
 {code?<><strong dir="ltr" style={{fontSize:26,textAlign:"center",userSelect:"all"}}>{code}</strong>
 <button className="f8primary" onClick={async()=>{try{await navigator.clipboard.writeText(code);say("نُسخ رمز الإحالة");}catch{say("حدّدي الرمز وانسخيه يدوياً");}}}>نسخ الرمز</button></>:<small>لم يُخصّص رمز إحالة لهذا الحساب بعد.</small>}
 <span role="status">{message}</span></div></div>;
}

export function Workspace(props:Destination){
 const jade=useJasmine(),palette=usePalette();
 const [pages,stack]=useState<Page[]>([{k:props.start}]);
 const page=pages[pages.length-1],k=page.k;
 const [days,period]=useState(30);
 const [version,refresh]=useState(0);
 const [copied,localHide]=useState(props.hidden);
 const hidden=props.hide?props.hidden:copied;
 const walletBack=useRef<null|(()=>void)>(null);
 const head=useRef<HTMLHeadingElement>(null);
 const id=useRead(props.owner+":"+version,loadSalesIdentity);
 const identity=id.value?.userId===props.owner?id.value:null;
 const ndx=pages.length-1;
 const walletDirty=useRef(false);
 const go=(next:Page)=>stack(all=>[...all,next]);
 const goTab=(next:Page)=>stack([next]);
 const back=()=>{
   const dialog=document.querySelector<HTMLDialogElement>(".ncDialog[open]");
   if(dialog){dialog.close();return;}
   if(k==="pickups"&&walletBack.current){walletBack.current();return;}
   if(k==="pickups" && walletDirty.current){walletDirty.current=false;refresh(n=>n+1);}
   if(ndx===0)props.close();
   else stack(all=>all.slice(0,-1));
 };
 useWebBack(true,back);
 const options=useRef(back);
 useEffect(()=>{options.current=back;});
 useEffect(()=>{
   const exit=(e:KeyboardEvent)=>{
     if(e.key!=="Escape")return;
     const modal=document.querySelector(".ncDialog[open]");
     if(modal){e.stopPropagation();return;}
     if(document.querySelectorAll('[aria-modal="true"]').length>1)return;
     e.stopPropagation();e.preventDefault();options.current();
   };
   window.addEventListener("keydown",exit,true);
   return ()=>window.removeEventListener("keydown",exit,true);
 },[]);
 useEffect(()=>{head.current?.focus({preventScroll:true});},[k,ndx]);
 const fetchTeams=pages.some(p=>directory(p.k));
 const group=useRead(identity&&fetchTeams?[identity.userId,days,version].join(":"):null,s=>loadSalesScope(days,s));
 const [previous,keep]=useState<{version:number;scope:SalesScope}>();
 if(group.value&&group.value.userId===props.owner&&group.value.role===identity?.role&&previous?.scope!==group.value)
   keep({version,scope:group.value});
 const scope=group.value?.userId===props.owner&&identity?.role===group.value?.role?group.value:
    !group.failed&&group.value===undefined&&previous?.version===version&&previous.scope.userId===props.owner&&previous.scope.role===identity?.role?previous.scope:null;
 const manager=identity?.role!=="supervisor";
 const open=(f:()=>void)=>{props.close();f();};
 const common=identity?{identity,go,hidden,services:props.services?()=>open(props.services!):undefined}:null;
 const reload=()=>{refresh(x=>x+1);props.onChange();};
 const first=pages[0].k;
 const dirPage=pages.findLast(item=>directory(item.k));
 const title=page.k==="thread"?page.name:!manager&&k==="teams"?"أداء فريقي":headings[k];
 const roleName=identity?.role==="general"?"مديرة مبيعات عامة":manager?"مديرة مبيعات فريق":"مشرفة الفريق";
 const screen=(p:Page)=>{
   if(!common||!identity)return null;
   switch(p.k){
    case "parts":return <Parts {...common}/>;
    case "statement": case "summary":return <Statement {...common} active={k===p.k&&p===page} initial={p.k==="statement"?p.filter:undefined}/>;
    case "movement":return <Movement {...common} row={p.row}/>;
    case "insights":case "pending":case "ranks":return <Analysis {...common} view={p.k}/>;
    case "invite":return <Invite code={identity.referralCode}/>;
    case "inbox":return <Inbox {...common}/>;
    case "thread":return <Chat thread={p}/>;
    default:return null;
   }
 };
 const className="ncSalesLive"+(jade?"":" n-original");
 return <div dir="rtl" className={className} style={{background:palette.ivory}}>
  <style>{workspaceStyle}</style>
  <div className="ncStage" style={{maxWidth:WEB_COLUMN}}>
   <div className="sales ncHeader">
    <button className="ncBack" aria-label="رجوع" onClick={back}><ChevronRight size={23} color="currentColor" /></button>
    <div className="ncCaption"><h1 key={k} tabIndex={-1} ref={head}>{title}</h1><small>{identity?identity.name+" · "+roleName:"NatureCare"}</small></div>
    {identity&&k!=="inbox"&&k!=="thread"&&<button className="ncInbox" aria-label="محادثات الإدارة" onClick={()=>go({k:"inbox"})}><MessagesSquare size={21} color="currentColor"/><UnreadCount/></button>}
    {identity&&k!=="thread"&&<button aria-label={hidden?"إظهار المبالغ":"إخفاء المبالغ"} onClick={()=>props.hide?props.hide(!hidden):localHide(!hidden)}>{hidden?<EyeOff size={19} color="currentColor"/>:<JasmineIcon name="eye" size={24}/>}</button>}
    <button aria-label="العودة إلى المتجر" onClick={props.close}><JasmineIcon name="home" size={30}/></button>
   </div>
   {!identity?<div className="sales ncBody"><LoadState failed={id.failed||id.value!==undefined} retry={id.retry}/></div>:<>
    {fetchTeams&&<View style={{flex:1,minHeight:0,display:directory(k)?"flex":"none"}}>
     {scope&&dirPage&&directory(dirPage.k)?
      <TeamDirectory key={scope.userId} scope={scope} hidden={hidden} mode={dirPage.k}
        refreshing={!group.value} initialOrder={"initialOrder" in dirPage?dirPage.initialOrder:undefined} initialTeamId={"teamId" in dirPage?dirPage.teamId:undefined} onPeriod={period} onRefresh={reload}
        onPersonal={manager&&props.personal&&identity.ownTeam?()=>open(props.personal!):undefined}
        onInvite={manager?()=>go({k:"invite"}):undefined}
        onOrders={teamId=>go({k:"orders",teamId})} onStatement={teamId=>go({k:"statement",filter:{teamId}})}
        onChat={(peerId,teamId)=>{const t=scope.teams.find(t=>t.id===teamId);
          go({k:"thread",teamId,peerId,name:(t?.supervisorId===peerId?t.supervisorName:t?.managerName)||"المحادثة"});}}/>:
       <div className="sales ncBody"><LoadState failed={group.failed||group.value!==undefined} retry={reload}/></div>}
    </View>}
    {pages.map((item,i)=>{
      if(directory(item.k))return null;
      if(item.k==="pickups")return i!==ndx?null:<View key={i} style={{flex:1,minHeight:0}}><WalletScreen
        owner={props.owner} hidden={hidden} catalog={props.catalog} preference={props.preference}
        requirePayout={props.requirePayout} onChange={()=>{walletDirty.current=true;props.onChange();}} pickups openPickups={()=>{}}
        openStatement={()=>go({k:"statement"})} registerBack={cb=>{walletBack.current=cb;}}/></View>;
      if((item.k==="inbox"||item.k==="thread")&&i!==ndx)return null;
      return <div hidden={i!==ndx} className={"sales ncBody nc-"+item.k} key={i+"-"+item.k+"-"+version}>{screen(item)}</div>;
    })}
    {(directory(first)||first==="summary")&&ndx===0&&<nav aria-label="أقسام الإدارة" className="sales ncNav">
     {tabs.filter(([t])=>manager||t!=="people").map(([tab,mark,label])=>
      <button key={tab} aria-pressed={tab===k} onClick={()=>goTab({k:tab})}><JasmineIcon name={mark} size={26}/>{!manager&&tab==="teams"?"فريقي":label}</button>)}
    </nav>}
   </>}
  </div>
 </div>;
}
