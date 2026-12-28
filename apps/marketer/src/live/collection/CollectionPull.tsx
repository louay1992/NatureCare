import React, { useEffect, useRef, useState } from "react";
import { Platform, View, type GestureResponderEvent } from "react-native";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { Image } from "expo-image";
import { useReducedMotionSetting } from "../../design/motion";
import { shadow } from "../../design/tokens";
import { useCollectionPalette } from "./collectionPalette";
import { useStableCallback } from "../stable";

const Ring = Animated.createAnimatedComponent(Circle);
const mark = require("../../../assets/collection/sprout.webp");

// Observe the gesture without taking the scroll responder away from rails,
// zoom or price fields. Android also supplies its native refresh callback.
export function CollectionPull({ enabled, atTop, refresh, children }: {
  enabled: boolean; atTop: () => boolean; refresh?: () => Promise<void>;
  children: (busy: boolean, start: () => void) => React.ReactNode;
}) {
  const c = useCollectionPalette(), reduced = useReducedMotionSetting();
  const finger = useRef<{x:number;y:number;progress:number} | null>(null);
  const busy = useRef(false), [refreshing, setRefreshing] = useState(false);
  const progress = useSharedValue(0), bounce = useSharedValue(0);
  const clear = useStableCallback(() => {
    finger.current = null;
    if (!busy.current) progress.set(reduced ? 0 : withTiming(0,{duration:210}));
  });
  const start = useStableCallback(() => {
    if (!enabled || !refresh || busy.current) return;
    busy.current = true;
    finger.current = null;
    setRefreshing(true);
    progress.set(1);
    if (!reduced) bounce.set(withSequence(withTiming(-1,{duration:65}),withTiming(1,{duration:185}),withTiming(0,{duration:240})));
    const done = () => {
      busy.current = false;
      setRefreshing(false);
      clear();
    };
    void Promise.allSettled([refresh(),new Promise(resolve=>setTimeout(resolve,reduced?0:455))]).then(done);
  });
  useEffect(() => { if (!enabled) clear(); }, [enabled,clear]);
  const position = useAnimatedStyle(() => {
    const p = progress.get();
    return {opacity:Math.min(1,p*2.1),transform:[{translateY:reduced?12:-60+80*Math.min(1,p)+Math.min(18,18*Math.max(0,p-1))}]};
  });
  const leaf = useAnimatedStyle(() => {
    const p = Math.min(1,progress.get()), b = bounce.get();
    return {transform:[{rotate:reduced?"0deg":String(-70+70*p+b*17)+"deg"},{scale:reduced?1:.52+.48*p+.16*b}]};
  });
  const ring = useAnimatedProps(() => ({strokeDashoffset:151*(1-Math.min(1,progress.get()))}));
  const begin = (e:GestureResponderEvent) => {
    const t=e.nativeEvent.touches;
    if (busy.current || !enabled || !atTop() || t.length!==1) return clear();
    finger.current={x:t[0].pageX,y:t[0].pageY,progress:0};
  };
  const drag = (e:GestureResponderEvent) => {
    const from=finger.current, t=e.nativeEvent.touches;
    if(!from)return;
    if(!atTop() || t.length!==1)return clear();
    const x=Math.abs(t[0].pageX-from.x), y=t[0].pageY-from.y;
    if(y<0 || x>Math.max(8,y*.9))return clear();
    if(y<8 && !from.progress)return;
    from.progress=Math.max(0,(y-6)/86);
    progress.set(from.progress);
  };
  return <View style={{flex:1}} onTouchStart={enabled?begin:undefined} onTouchMove={enabled?drag:undefined}
    onTouchCancel={clear} onTouchEnd={()=>{ if((finger.current?.progress??0)>=1)start(); else clear(); }}>
    {children(refreshing,start)}
    {enabled && <Animated.View pointerEvents="none" testID="collection-refresh" accessible={refreshing} accessibilityLabel="تحديث المنتجات"
      style={[{position:"absolute",top:0,alignSelf:"center",width:54,height:54,borderRadius:27,backgroundColor:c.surface,alignItems:"center",justifyContent:"center",...shadow.card},position]}>
      <Svg width={54} height={54} style={{position:"absolute",transform:[{rotate:"-90deg"}]}}>
        <Ring cx={27} cy={27} r={24} stroke={c.gold} fill="none" strokeWidth={2} strokeDasharray={[151,151]} animatedProps={ring}/>
      </Svg>
      <Animated.View style={leaf}><Image source={mark} style={{width:36,height:36}} contentFit="contain"/></Animated.View>
    </Animated.View>}
  </View>;
}

export const platformRefresh = Platform.OS !== "web";
