import React, { useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { homeSeat, type JasmineDock } from "./jasmineDock";

type Node = React.ComponentRef<typeof View>;
/** Read the actual centres, including safe-area, catalogue gutter and desktop
 * column. Only the portal subscribes, so scrolling never re-renders Shell. */
export function useJasmineAnchors(page?: JasmineDock["page"]) {
  const [anchors]=useState(()=>{
    let pending=0, version=0;
    let active: JasmineDock["page"] | undefined;
    let snapshot: JasmineDock | undefined;
    const nodes = new Map<string,Node>();
    const listeners=new Set<()=>void>();
    function emit(next?:JasmineDock){
      if(snapshot?.page===next?.page && snapshot?.plus.x===next?.plus.x && snapshot?.plus.y===next?.plus.y &&
        snapshot?.team.x===next?.team.x && snapshot?.team.y===next?.team.y && snapshot?.away===next?.away) return;
      snapshot=next;
      listeners.forEach(fn=>fn());
    }
    function measure(){
      if (pending || !active) return;
      pending=requestAnimationFrame(()=>{
        pending=0;
        const page=active, rev=++version;
        if(!page) return;
        const plus=nodes.get(page+"plus"), team=nodes.get(page+"team");
        nodes.get("root")?.measureInWindow((left,top,w,h)=>{
          if(!w||!h) return;
          const centre=(x:number,y:number,width:number,height:number,flower:boolean)=>({
            x:Math.round(x-left+width/2),
            y:page==="home" ? homeSeat(Math.round(y-top+height/2)+(flower?6:0),h).y
              : Math.max(flower?39:28,Math.min(h-34,Math.round(y-top+height/2)+(flower?6:0))),
          });
          const away=(y:number,height:number)=>page==="home" && homeSeat(Math.round(y-top+height/2)+6,h).away;
          plus?.measureInWindow((x,y,width,height)=>{
            if(!width||rev!==version||page!==active) return;
            const flower=centre(x,y,width,height,true);
            if(!team){emit({page,plus:flower,team:{x:w-40,y:32},away:away(y,height)});return;}
            team.measureInWindow((a,b,c,d)=>{
              if(c && rev===version && page===active) emit({page,plus:flower,team:centre(a,b,c,d,false),away:away(y,height)});
            });
          });
        });
      });
    }
    const refs=new Map<string,(view:Node|null)=>void>();
    const ref=(name:string)=>{
      if(!refs.has(name))refs.set(name,view=>{if(view)nodes.set(name,view);else nodes.delete(name);measure();});
      return refs.get(name);
    };
    return {
      subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
      current:()=>snapshot,
      ref,measure,
      activate(tab?:JasmineDock["page"]){active=tab;if(tab)measure();else emit();},
      stop(){cancelAnimationFrame(pending);pending=0;active=undefined;version++;},
    };
  });
  useLayoutEffect(()=>{
    anchors.activate(page);
    // The hero stage and the incoming screen can finish after the first layout.
    const settle = page ? [90,320,760].map(ms=>setTimeout(anchors.measure,ms)) : [];
    return ()=>{ settle.forEach(clearTimeout); anchors.stop(); };
  },[anchors,page]);
  return anchors;
}
export type AnchorController = ReturnType<typeof useJasmineAnchors>;
export function DockSlot({ anchors, name }: { anchors:AnchorController;name:string }) {
  return <View ref={anchors.ref(name)} collapsable={false} onLayout={anchors.measure} pointerEvents="none" style={{height:48,width:48}} />;
}
