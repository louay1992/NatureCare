import React, { useEffect, useRef } from "react";
import { drawMarkup, mountDraw } from "./drawDocument";
import { useDrawTheme } from "./useDrawTheme";
import type { DrawProps } from "./drawHost";

export default function DrawSurface({state,mute,reduce,hidden,endDraw,sound,drawRequest}:DrawProps) {
  const { background, css } = useDrawTheme();
  const view=useRef<HTMLDivElement>(null);
  const api=useRef<ReturnType<typeof mountDraw>|null>(null);
  const initial=useRef(state);
  useEffect(()=>{
    const host=view.current!;
    const root=host.shadowRoot??host.attachShadow({mode:"open"});
    // A build-time constant only. Names, ticket codes and all other server data
    // enter through bridge.open as values, never as the shadow root template.
    root.innerHTML=drawMarkup;
    const scoped={
      getElementById:root.getElementById.bind(root),
      querySelector:root.querySelector.bind(root),
      querySelectorAll:root.querySelectorAll.bind(root),
      createElementNS:document.createElementNS.bind(document),
      get hidden(){return document.hidden},
      addEventListener:document.addEventListener.bind(document),
      removeEventListener:document.removeEventListener.bind(document)
    };
    const game=mountDraw({},scoped,{endDraw,sound,drawRequest});
    game.open(initial.current,mute,reduce,hidden);
    api.current=game;
    return ()=>{game.leave();api.current=null;root.replaceChildren()};
  },[mute,reduce,hidden,endDraw,sound,drawRequest]);
  useEffect(()=>{
    const root=view.current?.shadowRoot;
    if(!root || !css)return;
    const style=document.createElement("style");
    style.textContent=css;
    root.appendChild(style);
    return ()=>style.remove();
  },[css,mute,reduce,hidden,endDraw,sound,drawRequest]);
  useEffect(()=>{if(initial.current!==state){initial.current=state;api.current?.refresh(state)}},[state]);
  return <div dir="rtl" ref={view} style={{width:"100%",height:"100%",overflow:"auto",background,overscrollBehavior:"contain"}}/>;
}
