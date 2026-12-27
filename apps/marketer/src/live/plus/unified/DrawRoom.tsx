import React, { useCallback, useRef, useLayoutEffect } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { ToastLayer } from "@naturecare/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowRight } from "lucide-react-native";
import { usePalette } from "../../../design/Theme";
import { Txt } from "../../../design/kit";
import { useReducedMotionSetting } from "../../../design/motion";
import { useSound, useSoundEnabled } from "../../../sound/SoundProvider";
import DrawSurface from "./DrawSurface";
import { drawRequest, type DrawState } from "./drawApi";

const sounds={tap:"tap",ok:"otp_ok",bell:"bell_new",win:"rank",next:"step_next",slide:"swipe_card"} as const;
export default function DrawRoom({state,hidden,onClose}:{state:DrawState;hidden:boolean;onClose:(dest?:string)=>void}){
 const c=usePalette();
 const reduce=useReducedMotionSetting(),enabled=useSoundEnabled(),play=useSound();
 const close=useRef(onClose);
 useLayoutEffect(()=>{close.current=onClose});
 const endDraw=useCallback((dest?:string)=>close.current(dest),[]);
 const sound=useCallback((key:string)=>{if(Object.hasOwn(sounds,key))play(sounds[key as keyof typeof sounds])},[play]);
 return <Modal visible animationType={reduce?"none":"slide"} onRequestClose={()=>endDraw()} statusBarTranslucent>
   <SafeAreaView style={[s.page,{backgroundColor:c.heroFrom}]}>
    <Pressable onPress={()=>endDraw()} accessibilityRole="button" accessibilityLabel="عودة من القرعة" style={({pressed})=>[s.back,pressed&&{opacity:.63}]}>
     <ArrowRight color={c.heroAccent} size={23}/><Txt tone="onHero" kind="heading">قرعة المبيعات</Txt>
    </Pressable>
    <View style={s.body}><DrawSurface state={state} drawRequest={drawRequest} sound={sound} mute={!enabled} reduce={reduce} hidden={hidden} endDraw={endDraw}/></View>
    <ToastLayer />
   </SafeAreaView>
 </Modal>;
}
const s=StyleSheet.create({page:{flex:1},back:{minHeight:52,flexDirection:"row-reverse",alignItems:"center",paddingHorizontal:16,gap:12},body:{flex:1,overflow:"hidden"}});
