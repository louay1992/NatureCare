import React, { useEffect, useRef } from "react";
import { mountGarden, type GardenFrame } from "./gardenScene";
export default function GardenPicture(props:GardenFrame) {
 const host=useRef<HTMLDivElement>(null),update=useRef<ReturnType<typeof mountGarden>|null>(null);
 useEffect(()=>{
   const el=host.current!;
   update.current=mountGarden(el.shadowRoot??el.attachShadow({mode:"open"}));
 },[]);
 const {index,progress,variant,badge,reduce,take}=props;
 useEffect(()=>update.current?.({index,progress,variant,badge,reduce,take}),[index,progress,variant,badge,reduce,take]);
 return <div ref={host} aria-hidden style={{height:"100%",width:"100%",pointerEvents:"none"}}/>;
}
