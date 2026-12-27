import React, { useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle,useSharedValue,withTiming } from "react-native-reanimated";
import { GradientFill } from "@naturecare/ui";
import { ArrowLeft, ChevronLeft, Sparkles } from "lucide-react-native";
import { type WheelState } from "../rewardWheel";
import { Txt } from "../../../design/kit";
import { themedStyles, usePalette, useTextScale } from "../../../design/Theme";
import { useReducedMotionSetting } from "../../../design/motion";
import { useSound } from "../../../sound/SoundProvider";
import { activityRow, monthProgress, type ActivityKey } from "./activities";
import type { DrawState } from "./drawApi";

const marks={
 draw:require("../../../../assets/plus/draw.webp"),
 wheel:require("../../../../assets/plus/wheel.webp"),
 month:require("../../../../assets/plus/month.webp"),
 level:require("../../../../assets/plus/level.webp"),
 points:require("../../../../assets/plus/points.webp"),
};
export function Mark({kind,size=55}:{kind:keyof typeof marks;size?:number}){
 const reduced=useReducedMotionSetting(), t=useSharedValue(0);
 useEffect(()=>{t.set(reduced?1:0);if(!reduced)t.set(withTiming(1,{duration:kind==="wheel"?820:640}));return ()=>cancelAnimation(t)},[reduced,t,kind]);
 const motion=useAnimatedStyle(()=>{const p=t.get(),b=Math.sin(p*Math.PI);return {transform:[{translateY:-4*b},{rotate:`${kind==="wheel"?360*p:(kind==="level"?-9:10)*b}deg`},{scale:1+.07*b},{scaleX:kind==="points"?1-.22*b:1}]}});
 return <Animated.Image source={marks[kind]} aria-hidden style={[{width:size,height:size,maxWidth:"100%"},motion]} resizeMode="contain"/>;
}
type Props={state?:DrawState;wheel?:WheelState;onOpen:(key:ActivityKey)=>void;onArchive:()=>void;hidden:boolean};
export function ActivityHeading({onArchive}:{onArchive:()=>void}){
 const c=usePalette(),s=useStyles();
 return <View style={s.heading}><Txt kind="heading">أنشطتي</Txt><Pressable accessibilityRole="button" onPress={onArchive} style={({pressed})=>[s.archive,pressed&&{opacity:.63}]}>
 <Txt kind="small" tone="brand">سجل الجوائز</Txt><ChevronLeft color={c.brand} size={16}/></Pressable></View>;
}
export function ActivityStrip({state,wheel,onOpen,hidden}:Omit<Props,"onArchive">){
 const [index,set]=useState(0);
 const start=useRef({x:0,y:0}), moved=useRef(false);
 const c=usePalette(),s=useStyles(),sound=useSound(),large=useTextScale()>1.15;
 const row=activityRow(state);
 const entries:{k:ActivityKey;name:string;detail:string;action:string}[]=[];
 if(row.draw&&state?.cfg)entries.push({k:"draw",name:state.cfg.name,detail:hidden?"تابعي جوائز القرعة":state.cfg.prizes[0]?.name?"الجائزة الكبرى · "+state.cfg.prizes[0].name:"صندوق الكوبونات",action:state.waiting?"أودعي كوبوناتكِ":"تابعي القرعة"});
 if(row.wheel)entries.push({k:"wheel",name:wheel?.title||"قرص الجوائز",detail:wheel?.spins&&!hidden?`دوراتكِ المتاحة · ${wheel.spins}`:"راجعي شرط الدورة القادمة",action:"افتحي القرص"});
 if(row.month)entries.push({k:"month",name:state?.activities?.monthTitle||"زهرة الشهر",detail:hidden?"تابعي مهمّتكِ":monthProgress(state?.activities),action:"تابعي النشاط"});
 if(!entries.length)return null;
 const i=index%entries.length,{k,name,detail,action}=entries[i];
 function move(n:number){set((n+entries.length)%entries.length);sound("swipe_card")}
 return <View><Pressable accessibilityRole="button" onPress={()=>{if(!moved.current)onOpen(k);moved.current=false}}
  onPressIn={()=>{moved.current=false}}
  onTouchStart={e=>{start.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY};moved.current=false}}
  onTouchMove={e=>{if(Math.abs(e.nativeEvent.pageX-start.current.x)>12||Math.abs(e.nativeEvent.pageY-start.current.y)>12)moved.current=true}}
  onTouchEnd={e=>{
    const touch=e.nativeEvent.changedTouches[0]??e.nativeEvent;
    const dx=touch.pageX-start.current.x,dy=touch.pageY-start.current.y;
    if(entries.length>1&&Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy))move(i+Math.sign(dx));
  }}
  style={({pressed})=>pressed&&{opacity:.9}}>
 <View style={s.banner}>
   <GradientFill colors={[c.surface,k==="draw"?c.goldSoft:c.brandSoft]}/>
   <View style={s.inside}>
   <View style={s.copy}><View style={s.line}><Sparkles size={14} color={c.goldInk}/><Txt kind="caption" style={s.eyebrow}>نشاط متاح</Txt></View>
   <Txt kind="title" style={[s.ink,!large&&{fontSize:21}]}>{name}</Txt><Txt kind="small" style={s.ink}>{detail}</Txt>
   <View style={s.action}><Txt kind="small" tone="onBrand">{action}</Txt><ArrowLeft size={16} color={c.onBrand}/></View></View>
   <View style={s.art}>{k==="draw"&&state?.cfg?.prizes[0]?.type==="gift"&&/هاتف|جوال|موبايل|phone|Galaxy|سامسونغ|آيفون|أيفون/i.test(state.cfg.prizes[0].name)?<Image aria-hidden source={require("../../../../assets/plus/gift.webp")} resizeMode="contain" style={{width:"117%",height:large?112:134}}/>:<Mark kind={k} size={119}/>}</View>
   </View>
 </View>
 </Pressable>
 {entries.length>1&&<View style={s.dots}>{entries.map((entry,j)=><Pressable key={entry.k} accessibilityRole="button" accessibilityLabel={entry.name} accessibilityState={{selected:i===j}} onPress={()=>move(j)} style={({pressed})=>[s.dot,pressed&&{opacity:.63}]}><View style={{height:6,width:i===j?22:6,borderRadius:6,backgroundColor:i===j?c.brand:c.line}}/></Pressable>)}</View>}
 </View>;
}
const useStyles=themedStyles(c=>StyleSheet.create({heading:{flexDirection:"row-reverse",alignItems:"center",justifyContent:"space-between"},archive:{flexDirection:"row-reverse",alignItems:"center",minHeight:44,gap:5},banner:{overflow:"hidden",borderRadius:22,borderColor:c.lineStrong,borderWidth:1},inside:{minHeight:158,paddingHorizontal:19,paddingVertical:10,flexDirection:"row-reverse",alignItems:"center",gap:6},art:{width:"38%",alignItems:"center"},copy:{flex:1,alignItems:"flex-end",gap:5},ink:{color:c.ink,textAlign:"right"},eyebrow:{color:c.goldInk},line:{flexDirection:"row-reverse",alignItems:"center",gap:4},action:{flexDirection:"row-reverse",alignItems:"center",paddingHorizontal:13,minHeight:40,gap:6,borderRadius:22,backgroundColor:c.brand},dots:{flexDirection:"row-reverse",alignSelf:"center"},dot:{width:44,minHeight:40,justifyContent:"center",alignItems:"center"}}));
