// The captain logo, animated from the shared NatureCare emblem, then handed over to the delivery-bike logo (or the
// console's). It assembles once by default; `mode="wait"` keeps a calm loop (the bike breathes) while the app checks the
// session or loads; `intro={false}` starts with the bike in place, for the screen right after the native splash; `once`
// plays the assembly once per session for a place. `variant` (save | fetch | done) picks one of the short shipping
// states drawn from the same emblem (no image hand-over). Static with reduced motion (the kit follows both the app and
// the system setting).
import React, { useEffect, useState } from "react";
import { Animated, AppState, Easing, Platform, View } from "react-native";
import { useAnimatedValue } from "./animation";
import { useMotion, useTheme } from "./primitives";
import { AnimatedLogo as KitLogo } from "@naturecare/ui";
import { useBrandSource } from "../services/branding";

export function AnimatedLogo({ size = 112, testID, active = true, mode = "intro", variant, label, onDone, intro, once }: {
  size?: number; testID?: string; active?: boolean; mode?: "intro" | "wait";
  variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void; intro?: boolean; once?: string;
}) {
  const image = useBrandSource();
  const motion = useMotion();
  const [awake,setAwake] = useState(AppState.currentState!=="background");
  useEffect(()=>{
    const sub = AppState.addEventListener("change",state=>setAwake(state==="active"));
    return ()=>sub.remove();
  },[]);
  const running = active && (variant==="done" || awake) && motion;
  const logo = <KitLogo size={size} mode={mode} active={running} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
    variant={variant} onDone={onDone} intro={intro} once={once} />;
  if (mode!=="wait" || variant || !motion || !running || size<44) return logo;
  return <View style={{width:size,height:size}}>
    {logo}
    <DeliveryTrail size={size}/>
  </View>;
}

// A short gold route travels from right to left beneath the bike. Keep the native splash mark
// exactly in place, never delay the next screen and never flash a loader for a fast session check.
function DeliveryTrail({ size }: { size: number }) {
  const x = useAnimatedValue(0);
  useEffect(()=>{
    const trace = Animated.loop(Animated.timing(x,{toValue:1,duration:1700,easing:Easing.inOut(Easing.cubic),
      useNativeDriver:Platform.OS!=="web",isInteraction:false}));
    const start = setTimeout(()=>trace.start(),400);
    return ()=>{ clearTimeout(start); trace.stop(); };
  },[x]);
  const {colors}=useTheme();
  return <View pointerEvents="none" style={{position:"absolute",bottom:-7,left:0,width:size,height:5}}>
    <View style={{position:"absolute",top:1,height:1,left:"10%",right:"10%",backgroundColor:colors.accent,opacity:.32}}/>
    {[.08,.88].map(pos=><View key={pos} style={{position:"absolute",top:-1,left:size*pos,width:5,height:5,borderRadius:3,borderWidth:1,borderColor:colors.accent}}/>)}

    {[0,1,2].map(i=><Animated.View key={i} style={{position:"absolute",height:3,width:i?4:9,borderRadius:2,backgroundColor:colors.accent,
      opacity:x.interpolate({inputRange:[0,.16,.78,1],outputRange:[0,1-i*.23,1-i*.23,0]}),
      transform:[{translateX:x.interpolate({inputRange:[0,1],outputRange:[size*.73+i*6,size*.08+i*6]})}]}}/>)}
  </View>;
}
