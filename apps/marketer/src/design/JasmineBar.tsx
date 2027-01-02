import React, { useEffect, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import {markerProgress} from "./interaction/trajectory";
import Animated, { withTiming, ReduceMotion, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { swipeSurface } from "@naturecare/ui";
import { JasmineIcon, type JasmineMark } from "./JasmineIcon";
import { usePalette, useTextScale, useThemeName } from "./Theme";
import { runOnUISync } from "react-native-worklets";
import { markerDrag } from "../live/storefront/navigationGeometry";
import { timing, useReducedMotionSetting } from "./motion";
import { font } from "./tokens";
import { useStableCallback } from "../live/stable";
import { Txt } from "./kit";

type Item = {
  icon: JasmineMark;
  label: string;
  onPress: () => void;
  longPress?: () => void;
  alert?: boolean;
  badge?: number;
  disabled?: boolean;
  testID?: string;
  spoken?: string;
};
type Props = {
  items: Item[];
  active: number;
  mode?: "compact" | "original" | "curve";
  swipeEnabled?: boolean;
};
const Wave = Animated.createAnimatedComponent(Path);

function path(value: number) {
  "worklet";
  const t = Math.min(4, Math.max(0, value)), a = 450 - t * 100;
  const l = Math.max(0, a - 74), r = Math.min(500, a + 74);
  const v = 1 - Math.min(1, Math.abs(t - 2)), y = 35.65 + v * v * 5.35;
  return `M0 43 H${l} C${a-35} 43 ${a-38} ${y} ${a} ${y} S${a+35} 43 ${r} 43 H500 V72 H0 Z`;
}

function Jewel({ index, at, compact, icon, alert, curve }: {
  index: number; at: SharedValue<number>; compact: boolean; icon: JasmineMark; alert?: boolean; curve: boolean;
}) {
  const central = index === 2;
  const motion = useAnimatedStyle(() => {
    const focus = 1 - Math.min(1, Math.abs(index - at.get()));
    return { transform: [{ translateY: -focus * (curve ? 3 : 1.6) }, { scale: 1 + 0.08 * focus }] };
  });
  const size = central ? compact ? 38 : 49 : compact ? 24 : 29;
  return <Animated.View testID={`nc101-jewel-${index}`} pointerEvents="none" style={[styles.jewel, { height: compact ? 34 : 44 }, motion]}>
    {central ? <LinearGradient colors={["#ffefbd","#aa742d","#ffe3a0"]} style={[styles.coin, { width:size,height:size,borderRadius:size/2 }]}>
      <LinearGradient colors={["#327355","#003f28","#06291f"]} style={[styles.core, {borderRadius:size/2}]}>
        <JasmineIcon name={icon} size={size*(icon==="add"?0.47:0.69)} />
      </LinearGradient>
    </LinearGradient> : <JasmineIcon name={icon} size={size} />}
    {alert && <View style={styles.alert} />}
  </Animated.View>;
}

/** One RTL track for both workspaces. The middle is a deliberate tap target,
 * never a destination of a drag (no order is started by crossing the bar). */
export function JasmineBar({ items, active, mode = "original", swipeEnabled = true }: Props) {
  const { width, height } = useWindowDimensions();
  const palette=usePalette(), night=useThemeName()==="night", scale=useTextScale();
  const compact = mode === "compact" || (width < 500 && height <= 660);
  const reduced=useReducedMotionSetting();
  const [span, setSpan] = useState(Math.min(width-18,620));
  const selected = active < 0 ? 2 : active;
  const at = useSharedValue(selected);
  const read = useStableCallback(()=>({ items, selected, span, swipeEnabled, reduced }));
  const block = useRef(false);
  const cancelTap = useStableCallback(()=>{block.current=true;});
  // In this design all five cells have equal width. Normalize the shared navigation
  // physics to five 74-unit cells so its central action remains independent at every width.
  const [drag]=useState(()=>markerDrag(()=>{
    const catchPosition=()=>{
      "worklet";
      cancelAnimation(at);
      return (4.5-at.get())*74;
    };
    return Platform.OS==="web" ? catchPosition() : runOnUISync(catchPosition);
  }));
  useEffect(() => {
    // A tap finishes exactly on the destination. A release already travelling there
    // keeps its own velocity, without a second animation on the next render.
    if (reduced || !drag.settlingTo((4.5-selected)*74)) at.set(reduced ? selected : withTiming(selected,{duration:315,easing:markerProgress,reduceMotion:ReduceMotion.System}));
  },[selected,at,reduced,drag,span]);
  const [pan]=useState(()=>{
    const time=(e:GestureResponderEvent)=>Number.isFinite(e.nativeEvent.timestamp)?e.nativeEvent.timestamp:Date.now();
    const ratio=()=>370/Math.max(1,read().span);
    const position=(x:number)=>Math.max(0,Math.min(4,4.5-x/74));
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture:(_,g)=>read().swipeEnabled && read().selected!==2 && Math.abs(g.dx)>8 && Math.abs(g.dx)>Math.abs(g.dy)*1.25,
      onPanResponderGrant:e=>{cancelTap();drag.grant(time(e));},
      onPanResponderMove:(e,g)=>at.set(position(drag.position(g.dx*ratio(),370,time(e)))),
      onPanResponderRelease:(e,g)=>{
        const s=read(), factor=ratio();
        const current=s.selected>2 ? s.selected-1 : s.selected;
        const result=drag.release(370,71,current,g.dx*factor,g.dy,g.vx*factor,time(e));
        const index=result.target==null ? s.selected : result.target>=2 ? result.target+1 : result.target;
        const target=s.items[index]?.disabled ? s.selected : index;
        if(target===s.selected)drag.settlingTo(-1);
        const velocity=target===index ? -result.velocity*1000/74 : 0;
        at.set(s.reduced?target:withSpring(target,{damping:22,stiffness:260,mass:0.82,velocity,overshootClamping:target===0||target===4}));
        if(target!==s.selected)s.items[target]?.onPress();
      },
      onPanResponderTerminate:()=>{const s=read();at.set(s.reduced?s.selected:timing(s.selected,210));},
    });
  });
  const wave=useAnimatedProps(()=>({d:path(at.get())}));
  const glow=useAnimatedStyle(()=>({transform:[{translateX:(4-at.get())*span/5}],opacity:Math.min(1,Math.abs(2-at.get()))}));
  const label=Math.max(10,Math.min(compact?11.5:12.5*scale,span/26));
  return <View accessibilityRole="tablist" style={styles.wrap}>
    <View testID="bottom-navigation" style={[styles.dock,swipeSurface,{height:compact?58:71}]} onLayout={e=>setSpan(e.nativeEvent.layout.width)} {...pan.panHandlers}>
      <View pointerEvents="none" style={[styles.plate,{borderColor:night?"#786742":"#deded3"}]}>
        <LinearGradient colors={night?["#30483a","#193529"]:["#fffefa","#faf7eb"]} style={StyleSheet.absoluteFill}/>
        <Animated.View testID="nc101-nav-light" style={[styles.light, {width:span/5},glow,Platform.OS!=="web" && {borderColor:"#e6c77846",borderWidth:1}]}><LinearGradient colors={["#f7d98600","#e7c56960"]} style={StyleSheet.absoluteFill}/></Animated.View>
        <Svg width="100%" height="100%" viewBox="0 0 500 71" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Wave testID="bottom-navigation-outline" animatedProps={wave} fill={night?"#032c20":palette.heroFrom} stroke="#d9b567" strokeWidth={1.45}/>
        </Svg>
        <Animated.View testID="jasmine-nav-marker" style={[styles.tick,{width:span/5},glow]}><View style={styles.dash}/></Animated.View>
      </View>
      <View style={styles.row}>
        {items.map((item,i)=><Pressable key={i} testID={item.testID} accessibilityLabel={item.spoken??item.label}
          accessibilityHint={item.alert?"توجد عناصر تحتاج متابعة":undefined}
          accessibilityRole={item.icon==="add"?"button":"tab"} disabled={item.disabled}
          accessibilityState={{disabled:item.disabled,selected:active===i}} aria-selected={active===i}
          onPressIn={()=>{block.current=false;}} onPress={()=>{if(!block.current)item.onPress();}} onLongPress={item.longPress}
          style={({pressed})=>[styles.cell,pressed&&styles.down,item.disabled&&styles.disabled]}>
          <Jewel index={i} at={at} compact={compact} icon={item.icon} alert={item.alert} curve={mode==="curve"}/>
          {!!item.badge && <View style={{position:"absolute",top:0,left:9,backgroundColor:"#ab361f",borderRadius:11,paddingHorizontal:4}}><Txt kind="caption" style={{color:"#fff",fontFamily:font.bold,fontSize:10,lineHeight:17}}>{item.badge>99?"99+":item.badge}</Txt></View>}
          <Txt kind="caption" numberOfLines={1} maxFontSizeMultiplier={1.08} adjustsFontSizeToFit style={{
            color:active===i?"#ffe4a3":"#fffdf5",fontFamily:active===i||i===2?font.bold:font.regular,
            fontSize:label,lineHeight:Math.round(label*1.6),textAlign:"center",
          }}>{item.label}</Txt>
        </Pressable>)}
      </View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap:{paddingHorizontal:9,paddingBottom:7,paddingTop:6,alignItems:"center"},
  dock:{width:"100%",maxWidth:620,direction:"ltr",borderRadius:23,shadowColor:"#132f20",shadowOpacity:0.15,shadowOffset:{width:0,height:4},shadowRadius:6},
  plate:{...StyleSheet.absoluteFill,overflow:"hidden",borderRadius:23,borderWidth:0.75},
  light:{position:"absolute",height:"64%",left:0,top:0,borderRadius:30,overflow:"hidden"},
  row:{flex:1,flexDirection:"row-reverse",direction:"ltr"},
  tick:{position:"absolute",top:"56%",left:0,alignItems:"center"},
  dash:{width:29,height:1.3,borderRadius:1,backgroundColor:"#ffe4a4"},
  cell:{flex:1,alignItems:"center",minWidth:0,justifyContent:"center",gap:1},
  jewel:{justifyContent:"center",alignItems:"center",marginTop:-4},
  coin:{padding:2,marginTop:-5,shadowColor:"#513503",shadowOffset:{width:0,height:2},shadowOpacity:0.34,shadowRadius:3,elevation:3},
  core:{flex:1,borderColor:"#e7c783",borderWidth:1,alignItems:"center",justifyContent:"center"},
  alert:{position:"absolute",top:6,right:-5,width:8,height:8,backgroundColor:"#d4a354",borderColor:"#fff4dc",borderWidth:1,borderRadius:4},
  down:{opacity:0.82,transform:[{scale:0.93}]},
  disabled:{opacity:0.65},
});
