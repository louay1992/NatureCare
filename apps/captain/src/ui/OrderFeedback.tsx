import React, { useEffect } from "react";
import { Animated, Platform, View } from "react-native";
import { ease } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { Icon, useMotion } from "./primitives";

const native = Platform.OS !== "web";

/** One short, interruptible motion only on change. Never blocks a press or a write. */
export function OrderCue({ active, children, chevron = false }: {
  active: boolean; children: React.ReactNode; chevron?: boolean;
}) {
  const motion = useMotion();
  const v = useAnimatedValue(active ? 1 : 0);
  useEffect(() => {
    const target = active ? 1 : 0;
    if (!motion) {
      v.setValue(target);
      return;
    }
    const run = Animated.timing(v,{toValue:target,duration:active?220:160,easing:ease.out,
      useNativeDriver:native,isInteraction:false});
    run.start();
    return () => run.stop();
  }, [active, motion, v]);
  return <Animated.View pointerEvents="none" style={chevron ? {
    transform:[{rotate:v.interpolate({inputRange:[0,1],outputRange:["0deg","180deg"]})}],
  } : {
    transform:[{scale:v.interpolate({inputRange:[0,.52,1],outputRange:[1,1.14,1]})}],
  }}>{children}</Animated.View>;
}

/** A short three-beat acknowledgement on save. It conveys waiting, never a success or a percentage. */
export function SavingCue({ color }: { color:string }) {
  const motion = useMotion();
  const v = useAnimatedValue(0);
  useEffect(() => {
    if (!motion) return;
    const run = Animated.timing(v,{toValue:1,duration:1000,easing:t=>t,
      isInteraction:false,useNativeDriver:native});
    run.start();
    return () => run.stop();
  }, [motion, v]);
  if (!motion) return <Icon name="hourglass" size={18} color={color}/>;
  return <View style={{flexDirection:"row-reverse",gap:3,alignItems:"center",height:18}}>
    {[0,1,2].map(n=><Animated.View key={n} style={{
      width:5,height:5,borderRadius:3,backgroundColor:color,
      transform:[{translateY:v.interpolate({inputRange:[n*.18,.18+n*.18,.36+n*.18],outputRange:[0,-5,0],extrapolate:"clamp"})}],
    }}/>)}
  </View>;
}
