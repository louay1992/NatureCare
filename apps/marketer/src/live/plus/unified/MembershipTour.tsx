import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react-native";
import { Button, Txt } from "../../../design/kit";
import { usePalette } from "../../../design/Theme";
import { useReducedMotionSetting } from "../../../design/motion";
import { Sheet } from "../../storefront/controls";
import { sceneEntry, sceneIds, sceneTexts, type SceneId } from "../ambience/catalog";
import type { Ambience } from "../ambience/model";
import { MembershipArt } from "./MembershipArt";
import { AmbienceSheet } from "../ambience/AmbienceSheet";
const all=["stars","off",...sceneIds] as const;
const title=(key:typeof all[number])=>key==="stars"?"لمعة النجوم":key==="off"?"هادئة":sceneEntry(key).name;
function sceneFor(key:SceneId, name:string,density:1|2|3,actual:Ambience|null):Ambience{
 const year=key==="hijri_new_year"?Number(new Intl.DateTimeFormat("en-u-ca-islamic",{year:"numeric",timeZone:"Asia/Damascus"}).formatToParts(new Date()).find(p=>p.type==="year")?.value):new Date().getFullYear();
 if(actual?.scene===key)return {...actual,intensity:density};
 return {scene:key,cycle:"sample-"+key,layer:key==="rain"||key==="snow"?"weather":"occasion",title:null,subtitle:null,greeting:null,firstName:name.split(" ")[0]||null,story:[],until:null,year:Number.isFinite(year)?year:null,years:null,intensity:density};
}
export function MembershipTour({current,name,close}:{current:Ambience|null;name:string;close:()=>void}){
 const c=usePalette(),reduce=useReducedMotionSetting();
 const [index,set]=useState(()=>all.indexOf(current?.scene??"stars"));
 const [replay,again]=useState(0),[remaining,run]=useState(0),[density,change]=useState<1|2|3>(current?.intensity??2),[wish,show]=useState(false);
 const key=all[index],preview=key==="stars"||key==="off"?null:sceneFor(key,name,density,current);
 useEffect(()=>{
  if(!remaining||wish||reduce)return;
  const timer=setTimeout(()=>{if(remaining>1)set(i=>(i+1)%all.length);run(n=>n-1)},4500);
  return ()=>clearTimeout(timer)
 },[remaining,wish,reduce]);
 const jump=(n:number)=>{run(0);set((n+all.length)%all.length)};
 const [start,track]=useState(0);
 return <Sheet title="أجواء العضوية" onClose={close}>
  <Txt kind="small" tone="soft">جرّبي الحركة باللمس. تختار الإدارة الجوّ الظاهر على البطاقة.</Txt>
  <View style={styles.stage} onTouchStart={e=>track(e.nativeEvent.pageX)} onTouchEnd={e=>{const delta=e.nativeEvent.pageX-start;if(Math.abs(delta)>50)jump(index+Math.sign(delta))}}>
   <MembershipArt preview key={key} ambience={preview} seen={null} still={wish} markSeen={ignore} replay={replay} quiet={key==="off"}/>
   <View pointerEvents="none" style={styles.caption}><Txt kind="heading" tone="onHero">{title(key)}</Txt><Txt kind="small" tone="onHero">{index+1} / {all.length}</Txt></View>
  </View>
  <View style={styles.row}>
   {([[ChevronRight,"الجو السابق",()=>jump(index-1)],[ChevronLeft,"الجو التالي",()=>jump(index+1)],[RotateCcw,"إعادة الحركة",()=>again(r=>r+1)],[remaining?Pause:Play,remaining?"إيقاف الجولة":"جولة تلقائية",()=>run(remaining?0:all.length)]] as const).slice(0,reduce?2:4).map(([Icon,label,action])=>
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={action} style={[styles.control,{backgroundColor:c.brandSoft}]}><Icon size={20} color={c.brand}/></Pressable>)}
  </View>
  {preview?.layer==="weather"&&<View style={styles.row}>{([1,2,3] as const).map(n=><Button key={n} title={["خفيفة","متوسّطة","كثيفة"][n-1]} small variant={density===n?"primary":"secondary"} onPress={()=>change(n)}/>)}</View>}
  {preview&&preview.layer!=="weather"&&<Button title="التهنئة" variant="secondary" onPress={()=>{run(0);show(true)}}/>}
  <View style={styles.grid}>{all.map((k,i)=><Pressable accessibilityRole="button" accessibilityState={{selected:i===index}} key={k} onPress={()=>jump(i)} style={[styles.item,{backgroundColor:i===index?c.brandSoft:c.surfaceAlt}]}><Txt tone={i===index?"brand":undefined} kind="small">{title(k)}</Txt></Pressable>)}</View>
  {wish&&preview&&<Greeting scene={preview} me={name} onClose={()=>show(false)}/>}
 </Sheet>;
}
function Greeting({scene,me,onClose}:{scene:Ambience;me:string;onClose:()=>void}){
 return <AmbienceSheet ambience={scene} texts={sceneTexts(scene.scene,scene,{firstName:scene.firstName,years:scene.years})} me={me} onClose={onClose}/>;
}
const ignore=()=>{};
const styles=StyleSheet.create({stage:{height:190,borderRadius:24,backgroundColor:"#054536",overflow:"hidden",justifyContent:"center"},caption:{alignSelf:"flex-end",width:"50%",padding:14},row:{flexDirection:"row-reverse",gap:6,justifyContent:"center",flexWrap:"wrap"},control:{alignItems:"center",justifyContent:"center",width:48,height:48,borderRadius:18},grid:{flexDirection:"row-reverse",gap:8,flexWrap:"wrap"},item:{minHeight:48,padding:10,borderRadius:14,flexBasis:"47%",flexGrow:1,justifyContent:"center"}});
