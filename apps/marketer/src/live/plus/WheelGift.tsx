import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { NatureCareFlower } from "@naturecare/ui";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { Sparkles } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { useAppActive } from "../../design/icons/runtime";
import { useReducedMotionSetting } from "../../design/motion";
import { useSound } from "../../sound/SoundProvider";
import { useWheelColors } from "./WheelStage";

const shine = "#FFF7CA";
const star = "M0 -12 Q1 -1 9 0 Q1 1 0 12 Q-1 1 -9 0 Q-1 -1 0 -12";
const box = ["#012523","#05695C","#159885","#066353","#034D42","#013932","#021E24","#0E7163"];
const satin = ["#98511B","#EDAE42","#FFF5AE","#FFDC76","#DF8E27","#FFF2AB","#BF6E19"];
const fold = ["#834015","#DB8327","#FFE783","#FFF9D6","#FBB844","#BB641D"];
const inside = ["#56271B","#A85A1C","#FFB944","#9B4D18","#53200F"];
function Paint({id,colors,down=false}:{id:string;colors:string[];down?:boolean}) {
  return <LinearGradient id={id} x1="0%" y1="0%" x2={down?"14%":"100%"} y2={down?"100%":"0%"}>
    {colors.map((color,i)=><Stop key={i} offset={i/(colors.length-1)} stopColor={color}/>)}
  </LinearGradient>;
}

// All layers share one coordinate system. The lid, halo and burst move independently.
function Chest({part}:{part:"lid"|"base"|"burst"|"stage"}) {
  const { gold } = useWheelColors();
  const id="gift"+useId().replace(/[^a-z0-9]/gi,"");
  const fill=(key:string)=>"url(#"+id+key+")";
  return <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 360 300" aria-hidden>
    <Defs>
      <Paint id={id+"box"} colors={box}/><Paint id={id+"gold"} colors={satin}/>
      <Paint id={id+"fold"} colors={fold} down/><Paint id={id+"in"} colors={inside} down/>
      <RadialGradient id={id+"fire"}>
        <Stop offset="0" stopColor="#FFFDF0"/><Stop offset=".22" stopColor="#FFECAA" stopOpacity={.93}/>
        <Stop offset=".65" stopColor="#FFBF64" stopOpacity={.35}/><Stop offset="1" stopColor="#FFAC44" stopOpacity={0}/>
      </RadialGradient>
    </Defs>
    {part==="stage"&&<>
      <Circle cx={180} cy={154} r={149} fill={fill("fire")} opacity={.64}/>
      <Ellipse cx={180} cy={271} rx={146} ry={25} fill="#150D28" opacity={.38}/>
      <Path d="M48 263V272A132 22 0 0 0 312 272V263" fill={fill("gold")}/>
      <Ellipse cx={180} cy={263} rx={132} ry={23} fill="#0C453F" stroke={shine} strokeWidth={1.6}/>
      <Ellipse cx={180} cy={263} rx={124} ry={19} fill="#102328" stroke="#DBAE58"/>
      <Ellipse cx={180} cy={260} rx={98} ry={13} fill="#060F15" opacity={.65}/>
      <Path d="M65 220Q-6 201 58 167M289 111Q355 97 314 137" stroke={shine} strokeWidth={1.3} opacity={.6} fill="none"/>
      <Path d="M50 100Q35 95 39 79L52 83Q42 96 56 101L49 110Q43 107 50 100M297 208Q320 200 322 218L311 214Q314 202 297 217Z" fill={fill("fold")}/>
      {[[74,46,1],[289,68,.8],[317,159,1.1],[28,149,.7],[59,232,.45],[245,29,.48],[115,26,.38],[300,242,.65],[97,280,.68]].map(([x,y,k],i)=>
        <Path key={i} d={star} transform={`translate(${x} ${y}) scale(${k})`} fill={shine}/>)}
      {Array.from({length:34},(_,i)=>{
        const a=i*2.4,r=126+i%4*8;
        return <Circle key={i} cx={180+Math.cos(a)*r} cy={150+Math.sin(a)*r*.85} r={.8+i%3*.55} fill={i%3?gold:shine}/>;
      })}
    </>}
    {part==="base"&&<>
      <Path d="M80 132H280V241C280 280 80 280 80 241Z" fill={fill("box")} stroke="#7CDED0" strokeWidth={.65}/>
      {[0,1].map(i=><G key={i} transform={i?"translate(360 0) scale(-1 1)":undefined}>
        {Array.from({length:9},(_,n)=><Path key={n} d="M0 0V72" transform={`translate(${84+n*8} ${163+14*Math.sin(n*.17)})`} stroke={shine} opacity={.08} />)}
        <Path d="M83 225 Q110 238 143 237" stroke={shine} opacity={.25} fill="none" strokeWidth={.6}/>
      </G>)}
      <Path d="M80 234C80 273 280 273 280 234V241C280 280 80 280 80 241Z" fill={fill("gold")}/>
      <Path d="M159 139H201V268H159Z" fill={fill("gold")}/>
      <Path d="M162 144V266M198 144V266" stroke="#935022" opacity={.65}/>
      <Ellipse cx={180} cy={132} rx={100} ry={23} fill="#152122" stroke={fill("gold")} strokeWidth={3}/>
      <Ellipse cx={180} cy={132} rx={97} ry={21} fill={fill("fire")}/>
      <Circle cx={180} cy={212} r={33} fill="#001E1D" opacity={.4}/>
      <Circle cx={180} cy={208} r={33} fill={fill("fold")} stroke="#733C19" strokeWidth={1.1}/>
      <Circle cx={180} cy={208} r={29} fill="#FFF8DE" stroke="#AA692B" strokeWidth={1.4}/>
      <Path d={star} fill="#FFF" transform="translate(201 184) scale(.55)"/>
    </>}
    {part==="lid"&&<>
      <Path d="M73 120H287V149C287 186 73 186 73 149Z" fill="#00120F" opacity={.44}/>
      <Path d="M72 118H288V142C288 181 72 181 72 142Z" fill={fill("box")} stroke={fill("gold")} strokeWidth={2}/>
      <Path d="M72 136C72 175 288 175 288 136V141C288 180 72 180 72 141Z" fill={fill("gold")}/>
      <Ellipse cx={180} cy={118} rx={108} ry={27} fill="#118775" stroke={fill("gold")} strokeWidth={2.4}/>
      <Ellipse cx={180} cy={118} rx={98} ry={22} fill="#00493F" stroke="#34A68D"/>
      <Path d="M161 108L199 108L203 145V171Q180 173 157 171V145Z" fill={fill("gold")}/>
      <Path d="M159 145H202" stroke={shine} strokeWidth={1.5}/>
      {[0,1].map(i=><G key={i} transform={i?"translate(360 0) scale(-1 1)":undefined}>
        <Path d="M177 105C131 99 86 105 64 152L84 146L91 164C103 130 133 124 177 114Z" fill={fill("fold")} stroke="#F7CD70"/>
        <Path d="M174 110Q116 106 80 147Q105 112 174 110" fill={shine}/>
        <Path d="M175 103C149 52 102 19 85 52C70 85 94 113 174 112Z" fill={fill("fold")} stroke="#FFF2AD" strokeWidth={1.5}/>
        <Path d="M164 104C129 73 105 58 90 63C79 89 112 106 164 104Z" fill={fill("in")} stroke="#FFCF62" strokeWidth={2}/>
        <Path d="M169 102C149 66 108 27 91 51C111 40 137 62 169 102Z" fill={shine}/>
        <Path d="M168 109Q122 96 112 76Q142 83 168 109" fill={fill("gold")}/>
        <Path d="M170 100Q122 26 153 29Q176 31 180 99" fill={fill("gold")} stroke={shine}/>
        <Path d="M171 94Q139 39 154 39Q165 45 171 94" fill={fill("in")}/>
      </G>)}
      <Path d="M162 95Q178 85 198 95L196 116Q181 125 164 116Z" fill={fill("gold")} stroke={shine} strokeWidth={1.5}/>
      <Path d={star} transform="translate(116 51) scale(.95)" fill="#FFF"/>
      <Path d={star} transform="translate(265 132) scale(.7)" fill="#FFF"/>
    </>}
    {part==="burst"&&<>
      <Ellipse cx={180} cy={134} rx={172} ry={94} fill={fill("fire")}/>
      {Array.from({length:16},(_,i)=><Path key={i} fill={i%3?shine:gold}
        d={star} transform={`translate(${50+(i*71)%260} ${70+(i*29)%78}) scale(${.3+.18*(i%5)})`}/>)}
      <Path d={star} transform="translate(180 128) scale(2.8)" fill="#FFF"/>
    </>}
  </Svg>;
}

export function WheelGift({choice,draw,disabled,onOpen,onSettled,skip,sound}:{
  choice:boolean;draw?:string;disabled:boolean;onOpen:()=>void;onSettled:()=>void;skip:boolean;sound:boolean;
}){
  const { s, gold } = useWheelColors();
  const [width,setWidth]=useState(300);
  const reduced=useReducedMotionSetting();
  const active=useAppActive();
  const play=useSound();
  const callback=useRef(onSettled);
  const done=useRef<string|undefined>(undefined);
  const announced=useRef<string|undefined>(undefined);
  const lift=useSharedValue(0);
  const arrive=useSharedValue(0);
  const animate=active&&!reduced&&!skip;
  const settle=useCallback((id:string)=>{
    if (done.current===id)return;
    done.current=id;
    callback.current();
  },[]);
  useEffect(()=>{callback.current=onSettled;},[onSettled]);
  useEffect(()=>{
    arrive.set(animate?withTiming(1,{duration:560,reduceMotion:ReduceMotion.System}):1);
    return ()=>cancelAnimation(arrive);
  },[animate,arrive]);
  useEffect(()=>{
    if(!draw){lift.set(0);return;}
    if (!animate){lift.set(1);settle(draw);return;}
    if(announced.current!==draw){
      announced.current=draw;
      if(sound)play("toss_throw",{intensity:.55});
    }
    // Her prize is shown once the lid is off, and even if that end is never told.
    return landTiming(lift,1,{duration:1120,easing:Easing.linear,reduceMotion:ReduceMotion.System},()=>settle(draw));
  },[draw,lift,animate,play,settle,sound]);
  const entrance=useAnimatedStyle(()=>({transform:[{scale:interpolate(arrive.get(),[0,.75,1],[.85,1.035,1])}]}));
  const cover=useAnimatedStyle(()=>{
    const n=lift.get();
    return {opacity:interpolate(n,[0,.52,.78,1],[1,1,0,0]),transform:[
      {translateY:width*interpolate(n,[0,.15,.25,.38,.65,1],[0,.015,0,-.16,-.29,-.34])},
      {rotate:interpolate(n,[0,.08,.18,.25,.48,.82,1],[0,3,-3,0,-8,-18,-18])+"deg"}]};
  });
  const glimmer=useAnimatedStyle(()=>({
    opacity:interpolate(lift.get(),[0,.18,.5,.73,1],[0,0,1,1,.48]),
    transform:[{scale:interpolate(lift.get(),[0,.25,.66,1],[.3,.5,1,1.18])},
      {translateY:-width*lift.get()*.09}]
  }));
  return <View testID="wheel-guarantee" style={styles.hero}>
    <ActionPressable testID="wheel-gift-open" disabled={disabled||!!draw} onPress={onOpen}
      accessibilityRole="button" accessibilityLabel={choice?"افتحي الصندوق لاختيار هديتكِ":"افتحي صندوق الجائزة الكبرى"}
      onLayout={e=>setWidth(e.nativeEvent.layout.width)}
      style={({pressed})=>[styles.art,pressed&&(reduced?{opacity:.8}:{transform:[{scale:.97}]})]}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <Chest part="stage"/>
        <Animated.View style={[StyleSheet.absoluteFill,entrance]}>
          <Chest part="base"/>
          <View style={styles.seal}><NatureCareFlower size={Math.round(width*0.13)} shade={.5}/></View>
          <Animated.View style={[StyleSheet.absoluteFill,cover]}><Chest part="lid"/></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill,glimmer]}><Chest part="burst"/></Animated.View>
        </Animated.View>
      </View>
    </ActionPressable>
    <View style={s.row}>
      <Sparkles size={17} color={gold}/>
      <Txt kind="heading" style={[s.gold,s.center,s.bold,{flexShrink:1}]}>{choice?"هديتكِ مضمونة":"الجائزة الكبرى مضمونة"}</Txt>
      <Sparkles size={17} color={gold}/>
    </View>
    <Txt kind="small" style={[s.white,s.center]}>{choice?"افتحي الصندوق واختاري هدية واحدة":"افتحي الصندوق لتكتشفي جائزتكِ"}</Txt>
  </View>;
}
const styles=StyleSheet.create({
  hero:{alignItems:"center",gap:3,paddingBottom:8},
  art:{width:"100%",aspectRatio:1.2,maxWidth:340,maxHeight:340/1.2,alignSelf:"center"},
  seal:{position:"absolute",left:0,right:0,top:"58.333%",height:"22%",alignItems:"center",justifyContent:"center"},
});
