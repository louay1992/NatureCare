import React, { useEffect, useRef } from "react";
import { mountPlates } from "./plates";
import type { PlateProps } from "./sceneModel";

export default function PlateSurface({options,onSeen}:PlateProps) {
  const art=useRef<HTMLCanvasElement>(null), field=useRef<HTMLCanvasElement>(null);
  const api=useRef<ReturnType<typeof mountPlates>|null>(null);
  useEffect(()=>{
    const next=mountPlates(art.current!,field.current!,onSeen);
    api.current=next;
    return ()=>{next.stop();api.current=null};
  },[onSeen]);
  useEffect(()=>api.current?.update(options),[options]);
  return <>
    <canvas ref={field} width={720} height={360} aria-hidden style={{position:"absolute",inset:0,width:"100%",height:"100%"}}/>
    <canvas ref={art} width={450} height={450} aria-hidden style={{position:"absolute",left:0,top:"50%",width:"48%",height:"auto",maxWidth:215,transform:"translateY(-50%)"}}/>
  </>;
}
