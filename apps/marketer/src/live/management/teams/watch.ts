import { useEffect, useRef, useState } from "react";
import { vault } from "../../vault";
import type { Filter } from "./directory";

export type Saved = { title:string; people:boolean; filter:Filter; days:number; ids:string[] };
type Store = { followed:string[]; lists:Saved[]; expanded:boolean };
type Snapshot = { key:string; value:Store };
const empty:Store={followed:[],lists:[],expanded:false};

// Store only query definitions, ids and preferences under this account. Every read resolves the ids
// against the current authorized response. Changing accounts never reuses an earlier team's records.
export function useWatch(userId:string) {
  const key="management.teams.v1."+userId;
  const [snapshot,set]=useState<Snapshot>();
  const [error,problem]=useState("");
  const [attempt,retry]=useState(0);
  const writes=useRef(Promise.resolve());
  const pending=useRef<Snapshot|undefined>(undefined);
  useEffect(()=>{
    let here=true;
    pending.current=undefined;
    writes.current.then(()=>vault.get<Store>(key)).then(value=>{
      if(!here)return;
      const next={key,value:value??empty};
      pending.current=next;
      problem("");
      set(next);
    }).catch(()=>{if(here)problem("تعذّرت قراءة قوائمكِ المحفوظة على هذا الجهاز.");});
    return ()=>{here=false; pending.current=undefined;};
  },[key,attempt]);
  function change(update:(p:Store)=>Store) {
    if (pending.current?.key!==key) return;
    const next={key,value:update(pending.current.value)};
    pending.current=next;
    set(next);
    writes.current=writes.current.then(()=>vault.set(key,next.value)).then(()=>{
      if (pending.current===next)problem("");
    }).catch(()=>{if(pending.current===next)problem("لم تُحفظ التغييرات على هذا الجهاز.");});
  }
  const loaded=snapshot?.key===key;
  const data=loaded?snapshot.value:empty;
  return {
    ...data,error,loaded,
    retry:()=>loaded?change(v=>v):retry(i=>i+1),
    toggleView:()=>change(v=>({...v,expanded:!v.expanded})),
    follow:(id:string)=>change(v=>({...v,followed:v.followed.includes(id)?v.followed.filter(i=>i!==id):[...v.followed,id]})),
    save:(list:Saved)=>change(v=>({...v,lists:[list,...v.lists.filter(x=>x.title!==list.title)]})),
    remove:(title:string)=>change(v=>({...v,lists:v.lists.filter(x=>x.title!==title)})),
  };
}
export type Watch=ReturnType<typeof useWatch>;
