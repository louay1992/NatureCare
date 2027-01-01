import { useEffect, useRef, useState } from "react";

// No cached financial row should paint under a new account, query, period or identity.
export function useRead<T>(key:string|null, read:(signal:AbortSignal)=>Promise<T>, delay=0) {
  const latest=useRef(read);
  useEffect(()=>{latest.current=read;},[read]);
  const [attempt,retry]=useState(0);
  const [data,set]=useState<{key:string;attempt:number;value?:T;failed?:boolean}>();
  useEffect(()=>{
    if(key===null)return;
    const controller=new AbortController();
    const run=setTimeout(()=>{
      latest.current(controller.signal).then(
        value=>{if(!controller.signal.aborted)set({key,attempt,value});},
        ()=>{if(!controller.signal.aborted)set({key,attempt,failed:true});}
      );
    },delay);
    return ()=>{clearTimeout(run);controller.abort();};
    // The key is the serialized request, independent of the inline closure.
  },[key,attempt,delay]);
  const current=data?.key===key&&data?.attempt===attempt?data:undefined;
  return {value:current?.value, failed:!!current?.failed, retry:()=>retry(x=>x+1)};
}
