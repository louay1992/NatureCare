import { useState,useEffect,useCallback,useRef } from "react";
import { AppState } from "react-native";
import { drawRequest,type DrawState } from "./drawApi";
import type { ActivityLink } from "./activities";

// Keep a last good summary for this visit only. Activity visibility is a
// server decision. A notice always targets its own round, including after close.
export function useActivities(owner:string,enabled:boolean,revision:number|undefined,turn:number){
 const [epoch,advance]=useState(0);
 const refresh=useCallback(()=>advance(i=>i+1),[]);
 const [response,accept]=useState<{owner:string;data:DrawState}>();
 const [failed,fail]=useState(false);
 const [room,open]=useState<DrawState|null>(null);
 const [query,request]=useState<ActivityLink|null>(null);
 const [problem,report]=useState("");
 const [loading,busy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const state=response?.owner===owner?response.data:undefined;
 useEffect(()=>{
  if(!enabled)return;
  const abort=new AbortController();
  const sub=AppState.addEventListener("change",s=>{if(s==="active")refresh()});
  void drawRequest("view",{},abort.signal).then(data=>{
   if(abort.signal.aborted)return;
   accept({owner,data});fail(false);
   open(current=>current&&current.id===data.id?{...data,ticketFocus:current.ticketFocus}:current);
  },()=>{if(!abort.signal.aborted)fail(true)});
  return ()=>{abort.abort();sub.remove()};
 },[owner,enabled,revision,turn,epoch,refresh]);
 useEffect(()=>{
   if(!enabled || !state?.now)return;
   const now=Date.parse(state.now),a=state.activities,cfg=state.cfg;
   const next=Math.min(...[a?.nextStart,a?.monthEndsAt,a?.wheelEndsAt,cfg?.start,cfg?.end,cfg?.close,cfg?.draw,cfg?.show]
     .map(v=>v?Date.parse(v):NaN).filter(n=>n>now));
   if(!Number.isFinite(next))return;
   const timer=setTimeout(refresh,Math.min(2147483647,next-now+400));
   return ()=>clearTimeout(timer);
 },[state,enabled,refresh]);
 useEffect(()=>()=>pending.current?.abort(),[owner]);
 const launch=useCallback((link:ActivityLink)=>{
   report("");
   if(link.activity!=="draw"){request(link);return}
   pending.current?.abort();const abort=new AbortController();pending.current=abort;
   busy(true);
   void drawRequest("view",{id:link.campaign},abort.signal).then(next=>{
     if(abort.signal.aborted)return;
     busy(false);
     if(next.id&&next.cfg&&next.phase!=="paused") {
       const found=link.ticket&&next.tickets.find(row=>row.uid===link.ticket);
       if(link.ticket&&!found){report("لم يعد الكوبون متاحاً لهذه القرعة.");return}
       open(found?{...next,ticketFocus:{uid:found.uid,history:!!link.history||found.deposited}}:next);
     }
     else report("القرعة متوقفة حالياً.");
   },()=>{if(!abort.signal.aborted){busy(false);report("تعذّر فتح هذه القرعة. تحققي من اتصالكِ ومن إتاحتها.")}});
 },[]);
 const dismiss=useCallback(()=>{open(null);refresh()},[refresh]);
 return {state,failed,refresh,launch,room,dismiss,loading,problem,query,request,report};
}
export type Activities=ReturnType<typeof useActivities>;
