import React, { useLayoutEffect, useState } from "react";
import { watch } from "./homeTimeline";
import { useSharedValue } from "react-native-reanimated";
import { View, Platform } from "react-native";
import { homeSeat, type JasmineDock } from "./jasmineDock";

type Node = React.ComponentRef<typeof View>;
/** Read the actual centres, including safe-area, catalogue gutter and desktop
 * column. Only the portal subscribes, so scrolling never re-renders Shell. */
export function useJasmineAnchors(page: JasmineDock["page"]|undefined,scrollRef:React.RefObject<Node|null>) {
  const offset=useSharedValue(0);
  const [anchors]=useState(()=>{
    let follower: ReturnType<typeof watch>;
    let pending=0, version=0;
    let active: JasmineDock["page"] | undefined;
    let snapshot: JasmineDock | undefined;
    const nodes = new Map<string,Node>();
    const listeners=new Set<()=>void>();
    function emit(next?:JasmineDock){
      if(snapshot?.flow===next?.flow && snapshot?.page===next?.page && snapshot?.plus.x===next?.plus.x && snapshot?.plus.y===next?.plus.y &&
        snapshot?.team.x===next?.team.x && snapshot?.team.y===next?.team.y && snapshot?.away===next?.away) return;
      snapshot=next;
      listeners.forEach(fn=>fn());
    }
    function engage(){
      if(!snapshot?.flow||snapshot.page!=="home")return;
      const base=offset.get(), shift=snapshot.flow.base-base;
      if(!shift)return;
      const {plus,team}=snapshot;
      emit({...snapshot,plus:{...plus,y:plus.y+shift},team:{...team,y:team.y+shift},flow:{...snapshot.flow,base}});
    }
    // Home dispatches the offset and a layout hint from the same scroll
    // event. Layout changes still remeasure. Scrolling only moves the layer.
    let homeY = 0;
    const scrollListeners = new Set<()=>void>();
    let scrolling = false;
    let lastScroll = -Infinity;
    const following = () => performance.now() - lastScroll < 380;
    function measure(){
      if(scrolling && active === "home") return;
      if(follower){follower.measure();return;}
      if (pending || !active) return;
      pending=requestAnimationFrame(()=>{
        pending=0;
        const page=active, rev=++version;
        if(!page) return;
        const base=offset.get();
        const plus=nodes.get(page+"plus"), team=nodes.get(page+"team");
        nodes.get("root")?.measureInWindow((left,top,w,h)=>{
          if(!w||!h) return;
          if(page==="home"&&plus&&scrollRef.current){
            scrollRef.current.measureInWindow((_x,sy,_w,sh)=>{
              if(!sh||rev!==version||active!==page)return
              const flow={base,offset,following,above:Math.max(0,sy-top),below:Math.max(0,top+h-sy-sh),engage}
              plus.measureInWindow((px,py,pw,ph)=>{
                if(!pw||rev!==version||active!==page)return
                const mark={x:Math.round(px-left+pw/2),y:Math.round(py-top+ph/2)+6}
                if(!team){emit({page,flow,plus:mark,team:{x:w-40,y:32}});return}
                team.measureInWindow((tx,ty,tw,th)=>{
                  if(tw&&rev===version&&active===page)emit({page,flow,plus:mark,team:{x:Math.round(tx-left+tw/2),y:Math.round(ty-top+th/2)}})
                })
              })
            })
            return
          }
          const centre=(x:number,y:number,width:number,height:number,flower:boolean)=>({
            x:Math.round(x-left+width/2),
            y:page==="home" ? homeSeat(Math.round(y-top+height/2)+(flower?6:0),h).y
              : flower? Math.max(28,Math.min(h-26,Math.round(y-top+height/2)+3)) : Math.max(flower?39:28,Math.min(h-34,Math.round(y-top+height/2)+(flower?6:0))),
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
      subscribeScroll(fn:()=>void){scrollListeners.add(fn);return ()=>{scrollListeners.delete(fn);};},
      homeY:()=>homeY,
      scroll(y:number){
        homeY = y;
        if (active === "home") scrollListeners.forEach(fn=>fn());
        if(Platform.OS!=="web") { offset.set(y); lastScroll = performance.now(); }
        if(active !== "home" || scrolling) return;
        scrolling = true;
        queueMicrotask(() => { scrolling = false; });
      },
      activate(tab?:JasmineDock["page"]){active=tab;if(tab==="home")follower=watch(name=>nodes.get(name),emit);if(tab)measure();else emit();},
      stop(){follower?.stop();follower=undefined;cancelAnimationFrame(pending);pending=0;active=undefined;version++;},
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
  return <View ref={anchors.ref(name)} testID={name==="ordersplus"?"plus-orders-seat105":undefined} collapsable={false} onLayout={anchors.measure} pointerEvents="none" style={{height:48,width:48}} />;
}
