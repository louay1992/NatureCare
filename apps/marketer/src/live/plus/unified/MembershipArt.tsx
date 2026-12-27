import React, { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useReducedMotionSetting } from "../../../design/motion";
import { useRankStage } from "../../rank/context";
import { useAppActive, useEvening, isWeather } from "../ambience/AmbienceLayer";
import { entryFor, type Ambience, type Seen } from "../ambience/model";
import { useCardAway, useSceneCovered, useSceneGate } from "../ambience/screen";
import { sceneLive } from "../ambience/plan";
import { sceneModel } from "./sceneModel";
const Surface=React.lazy(()=>import("./PlateSurface"));
export function MembershipArt({ambience,seen,still,replay,quiet,markSeen,preview=false}:{
  ambience:Ambience|null;seen:Seen|null;still:boolean;replay:number;quiet:boolean;markSeen:(a:Ambience)=>void;preview?:boolean;
}){
 const rank=useRankStage(), covered=useSceneCovered(), away=useCardAway(), gate=useSceneGate(), appActive=useAppActive();
 const live=preview ? appActive&&!still : sceneLive({still:still||away,covered,gate,appActive,rankBusy:!!rank&&(rank.pending||!!rank.command)});
 const reduce=useReducedMotionSetting(),night=useEvening();
 const [entry]=useState(()=>ambience?entryFor(ambience,seen):null);
 const [touch,tap]=useState({tap:0,x:90,y:90});
 const onSeen=useCallback(()=>{if(ambience&&entry?.play&&!preview)markSeen(ambience)},[ambience,entry,markSeen,preview]);
 const options=useMemo(()=>({...sceneModel(ambience,quiet),live,reduce,night,replay,enter:!!entry?.play,fromRamadan:entry?.handoff==="ramadan",...touch}),[ambience,quiet,live,reduce,night,replay,entry,touch]);
 const [box,setBox]=useState({width:160,height:180});
 return <>
  <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden importantForAccessibility="no-hide-descendants"
    testID={ambience?`ambience-${isWeather(ambience.scene)?"weather":"art"}-${ambience.scene}`:"membership-default"}>
    {options.key==="off"&&<View style={s.lotus}><Image source={require("../../../../assets/plus/unified.webp")} style={s.atlas}/></View>}
    <React.Suspense fallback={null}><Surface options={options} onSeen={onSeen}/></React.Suspense>
  </View>
  <Pressable accessible={false} focusable={false} tabIndex={-1} style={({pressed})=>[s.touch,pressed&&{backgroundColor:"#ffda8816",borderRadius:90}]} onLayout={e=>setBox(e.nativeEvent.layout)} onPress={e=>{
    if(reduce)return;
    const {locationX,locationY}=e.nativeEvent,w=Math.max(1,box.width);
    tap(t=>({tap:t.tap+1,x:locationX*180/w,y:Math.max(0,Math.min(180,(locationY-(box.height-w)/2)*180/w))}));
  }}/>
 </>;
}
const s=StyleSheet.create({
 touch:{position:"absolute",left:0,top:0,bottom:0,width:"48%",maxWidth:215},
 lotus:{position:"absolute",left:0,width:"48%",aspectRatio:1,top:"5%",overflow:"hidden",borderRadius:180},
 atlas:{width:"200%",height:"200%"},
});
