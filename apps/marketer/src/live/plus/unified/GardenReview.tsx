import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Image, PanResponder, Platform, Pressable, StyleSheet, View } from "react-native";
import { Button, Txt } from "../../../design/kit";
import { useReducedMotionSetting } from "../../../design/motion";
import { usePalette } from "../../../design/Theme";
import { formatQty } from "../../../design/format";
import { Sheet } from "../../storefront/controls";
import type { Rank } from "../../rank/rank";
import Picture from "./GardenPicture";

const badges=[require("../../../../assets/plus/badge0.webp"),require("../../../../assets/plus/badge1.webp"),require("../../../../assets/plus/badge2.webp"),require("../../../../assets/plus/badge3.webp")];
const variants=[["أول ورقة","قطرة الندى","نسمة البداية"],["التفتّح","مدار البتلات","صحوة الزهرة"],["الإكليل المكتمل","إيقاع الإتقان","الختم النباتي"],["تتويج الإنجاز","توقيع السفيرة","الوسام المتفتّح"]];
export default function GardenReview({rank,hidden}:{rank:Rank;hidden:boolean}){
 const c=usePalette(),reduce=useReducedMotionSetting();
 const [chosen,select]=useState<number|null>(null),[take,replay]=useState(0),[practice,tryGrowth]=useState(false);
 const index=chosen??rank.position;
 const open=(i:number)=>{select(i);replay(0)};
 const title=(i:number)=>rank.tiers[i].title;
 return <View style={s.wrap}>
  <View style={s.heading}><Txt kind="heading">حديقة المستويات</Txt>
   {!!rank.next&&<Button variant="secondary" small title="جرّبي الترقية" onPress={()=>tryGrowth(true)}/>}</View>
  <View style={s.map}>
    <View pointerEvents="none" style={s.sky} aria-hidden><Picture index={rank.position} progress={rank.progress} variant={0} badge={false} reduce={reduce} take={0}/></View>
    <View style={s.plots}>{rank.tiers.map((tier,i)=>{
      const status=i===rank.position?"مستواكِ":i<rank.position?"مكتمل":i===rank.position+1?"تنمو الآن":"مقفلة";
      return <Pressable key={tier.id} accessibilityRole="button" accessibilityLabel={tier.title+"، "+status+"، عرض الشارة"} onPress={()=>open(i)}
        style={({pressed})=>[s.plot,pressed&&{opacity:.68}]}>
        <View style={[s.name,{backgroundColor:c.surface}]}><Txt kind="small" tone="brand" style={s.text}>{tier.title}</Txt>
        <Txt kind="caption" tone="soft" style={s.text}>{status}</Txt></View>
      </Pressable>})}</View>
  </View>
  <Button title="شاهدي حركة اللقب" variant="secondary" onPress={()=>open(rank.position)}/>
  {chosen!=null&&<Sheet title={title(index)} onClose={()=>select(null)}>
    <Txt kind="small" tone="brand">{index===rank.position?"شارتكِ الحالية":index>rank.position?"معاينة الشارة القادمة":"شارة مرحلة مكتملة"}</Txt>
    <View pointerEvents="none" style={s.medal}><Picture badge index={index} variant={take%3} take={take} progress={0} reduce={reduce}/></View>
    <Txt kind="heading" style={s.text}>{variants[index][take%3]}</Txt>
    <View style={s.plots}>{rank.tiers.map((t,i)=><Pressable accessibilityRole="button" accessibilityLabel={t.title} accessibilityState={{selected:i===index}} key={t.id} style={({pressed})=>[s.choice,{backgroundColor:i===index?c.brandSoft:c.surfaceAlt},pressed&&{opacity:.63}]} onPress={()=>open(i)}><Image source={badges[i]} style={s.icon} resizeMode="contain" aria-hidden/></Pressable>)}</View>
    {!hidden&&<Txt kind="small">{title(index)} · {formatQty(rank.tiers[index].threshold)} نقطة إنجاز</Txt>}
    {!!rank.tiers[index].benefits&&<Txt kind="body">{rank.tiers[index].benefits}</Txt>}
    {!reduce&&<View style={s.heading}><Button small variant="secondary" title="إعادة الحركة" onPress={()=>replay(v=>v+3)}/><Button small title="الحركة التالية" onPress={()=>replay(v=>v+1)}/></View>}
  </Sheet>}
  {practice&&rank.next&&<Practice rank={rank} hidden={hidden} close={()=>tryGrowth(false)}/>}
 </View>
}
function Practice({rank,hidden,close}:{rank:Rank;hidden:boolean;close:()=>void}){
 const reduce=useReducedMotionSetting(),c=usePalette();
 const [progress,set]=useState(rank.progress),[running,play]=useState(!reduce);
 const [width,resize]=useState(1);
 useEffect(()=>{
   if(!running||reduce)return;
   const at=Date.now(); let frame=0,last=0;
   const tick=()=>{
     const now=Date.now(),f=Math.max(0,Math.min(1,(now-at-130)/1540));
     if(now-last>48||f===1){set(rank.progress+(1-rank.progress)*(1-Math.cos(Math.PI*f))/2);last=now}
     if(f<1)frame=requestAnimationFrame(tick);else play(false)
   };
   frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[running,reduce,rank.progress]);
 const p=rank.progress>=1?1:(progress-rank.progress)/(1-rank.progress);
 const jump=useCallback((fraction:number)=>{
   play(false);
   set(rank.progress+(1-rank.progress)*Math.max(0,Math.min(1,fraction)));
 },[rank.progress]);
 const responder=useMemo(()=>{
   return PanResponder.create({
    onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,
    onPanResponderGrant:e=>jump(1-e.nativeEvent.locationX/width),
    onPanResponderMove:e=>jump(1-e.nativeEvent.locationX/width)
   });
 },[jump,width]);
 return <Sheet title={"تجربة الترقية إلى "+rank.next!.title} onClose={close}>
  <Txt tone="soft" kind="small">معاينة فقط. تبقى نقاطكِ ورتبتكِ كما هي.</Txt>
  <View style={s.sky} pointerEvents="none"><Picture index={rank.position+Number(progress>=1)} progress={progress>=1?0:progress} badge={false} take={0} variant={0} reduce={reduce}/></View>
  <Txt kind="heading" style={s.text}>{progress>=1?rank.next!.title:rank.tier.title} {!hidden&&formatQty(rank.points+Math.round(rank.remaining*p))}</Txt>
  <View accessible accessibilityRole="adjustable" accessibilityLabel="تقدّم الترقية التوضيحي" accessibilityValue={{min:0,max:100,now:Math.round(p*100)}}
    accessibilityActions={[{name:"increment"},{name:"decrement"}]} onAccessibilityAction={e=>jump(p+(e.nativeEvent.actionName==="increment"?.1:-.1))}
    onLayout={e=>{resize(Math.max(1,e.nativeEvent.layout.width))}} style={s.track} {...responder.panHandlers}>
    <View style={[s.base,{backgroundColor:c.brandSoft}]} pointerEvents="none"><View style={[s.fill,{backgroundColor:c.brand,width:`${progress*100}%`}]}>
      <View style={[s.knob,{backgroundColor:c.gold}]}/></View></View>
  </View>
  <View style={s.heading}><Button small title="إعادة" variant="secondary" onPress={()=>jump(0)}/><Button small title={running?"إيقاف":"تفتّح الزهرة"} onPress={()=>play(!running)}/></View>
 </Sheet>
}
// Bound the Android software surface to the scene's 400 × 180 viewport, including in practice.
// Constrain the row with it so the four tap areas always line up with their flowers.
const bounds = Platform.OS === "android" ? { width: "100%", maxWidth: 400, alignSelf: "center" } as const : {};
const s=StyleSheet.create({wrap:{gap:10},heading:{flexDirection:"row-reverse",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:6},
 map:{...bounds,borderRadius:18,overflow:"hidden"},sky:{...bounds,width:"100%",aspectRatio:400/180},plots:{flexDirection:"row-reverse",alignItems:"stretch",gap:3},
 plot:{flex:1,minWidth:0,paddingTop:100,marginTop:-100},name:{paddingVertical:6,alignItems:"center",flexGrow:1},
 text:{textAlign:"center"},icon:{width:41,height:41},choice:{flex:1,minHeight:52,alignItems:"center",justifyContent:"center",borderRadius:14},
 medal:{width:170,height:170,alignSelf:"center"},track:{justifyContent:"center",minHeight:50,paddingHorizontal:8},base:{height:8,alignItems:"flex-end",borderRadius:6},fill:{height:8,borderRadius:6,justifyContent:"center"},knob:{width:22,height:22,borderRadius:15,marginLeft:-10}});
