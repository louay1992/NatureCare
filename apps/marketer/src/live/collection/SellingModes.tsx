import { useStableCallback } from "../stable";
import { useJasmine , useTextScale } from "../../design/Theme";
import { JasmineIcon } from "../../design/JasmineIcon";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { ArrowLeftRight, ClipboardList, Grid2X2, Heart, Tags, Zap, EyeOff } from "lucide-react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { font, shadow } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { Txt } from "../../design/kit";
import { rtlRow, Sheet } from "../storefront/controls";
import { useCollection } from "./CollectionContext";
import { useCollectionPalette } from "./collectionPalette";
import type { Product } from "../model";

export function SellingModes({ children }: { children?: React.ReactNode }) {
  const jasmine = useJasmine();
  const view = useCollection(), c = useCollectionPalette(), reduced = useReducedMotionSetting();
  const {width,height} = useWindowDimensions(), scale = useTextScale();
  const short = height <= 660 && width < 500 && scale <= 1;
  const tight = width < 375, wide = width >= 600;
  const w = wide ? 234 : tight ? 166 : 184;
  const fast = !!view?.fast;
  const at = useSharedValue(fast ? 1 : 0);
  useEffect(() => {
    const next = fast ? 1 : 0;
    at.set(reduced ? next : withTiming(next,{ duration:350,easing:Easing.bezier(.2,.82,.22,1.08) }));
  }, [fast, reduced, at]);
  const slide = useAnimatedStyle(() => ({ transform:[{translateX: -at.get()*(w/2-3)}] }));
  if (!view) return children;
  return <View style={[styles.strip,{paddingTop:width>=990?0:short?3:7,paddingBottom:width>=990?12:short?3:8, flexWrap: "wrap"}]}>
    <View testID="selling-modes" accessibilityRole="tablist" accessibilityLabel="عرض المنتجات" style={[rtlRow,{borderRadius:14,backgroundColor:c.brandSoft,width:w,minHeight:short?39:44}]}>
      <Animated.View pointerEvents="none" style={[styles.pill,{backgroundColor:c.surface,width:w/2-3},slide]} />
      {([false,true] as const).map(value=>{
        const Icon = value?Zap:Grid2X2, color = fast===value ? c.brand : c.inkSoft;
        return <Pressable key={String(value)} testID={value?"sale-fast":"sale-gallery"} accessibilityRole="tab"
          aria-selected={fast===value} accessibilityState={{selected:fast===value}} onPress={()=>view.setFast(value)}
          style={({pressed})=>[styles.mode, pressed && styles.down]}>
          {jasmine ? <JasmineIcon name={value?"fast":"grid"} size={tight?17:20} style={{opacity:fast===value?1:0.8}} /> : <Icon size={tight?14:16} color={color} aria-hidden />}
          <Txt numberOfLines={1} maxFontSizeMultiplier={1.12} style={[styles.label,{color,fontSize:tight?12:13}]}>{value?"بيع سريع":"المعرض"}</Txt>
        </Pressable>;
      })}
    </View>
    {children}
  </View>;
}

export function PricingEntry({waiting,hidden,showSettings,children}:{
  waiting:number; hidden?:boolean; showSettings?:()=>void;
  children?: (afterClose:(task:()=>void)=>void)=>React.ReactNode;
}) {
  const c = useCollectionPalette(), {width} = useWindowDimensions();
  const [open,setOpen]=useState(false);
  const close=useRef<(() => void) | null>(null), next=useRef<null|(()=>void)>(null);
  const afterClose=useStableCallback((task:()=>void)=>{next.current=task;close.current?.();});
  const jasmine = useJasmine();
  const Icon=hidden?EyeOff:Tags;
  const text=hidden?"المبالغ مخفيّة":"أسعار زبائني";
  return <>
    <Pressable testID="customer-pricing" accessibilityRole="button" accessibilityLabel={hidden?text:text+"، "+waiting+" بحاجة لتسعير"}
      onPress={()=>hidden?showSettings?.():setOpen(true)} style={({pressed})=>[rtlRow,{minHeight:39,gap:width<360?3:6},pressed&&styles.down]}>
      {jasmine ? <JasmineIcon name={hidden?"off":"tag"} size={width<360?17:21} /> : <Icon size={width<360?14:17} color={c.brand} aria-hidden />}
      <Txt numberOfLines={1} style={[styles.label,{color:c.brand,fontSize:width<360?11.5:13}]}>{text}</Txt>
      {!hidden && waiting>0 && <View style={[styles.count,{backgroundColor:c.goldSoft}]}><Txt numeric style={[styles.label,{fontSize:11.5,color:c.goldInk}]}>{waiting}</Txt></View>}
    </Pressable>
    {open && !hidden && <Sheet collectionHeader={{}} title="أسعار زبائني" closeRef={close} onClose={()=>{
      setOpen(false); const task=next.current; next.current=null; task?.();
    }}>{children?.(afterClose)}</Sheet>}
  </>;
}

export function Comparison({items}:{items:Product[]}) {
  const view=useCollection(), c=useCollectionPalette(), {height}=useWindowDimensions();
  if (!view || items.length<2) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel="قارني بين منتجين" testID="collection-compare" onPress={()=>view.compare(undefined,items)}
    style={({pressed})=>[rtlRow,{minHeight:height<=660?40:42,gap:5,paddingHorizontal:5},pressed&&styles.down]}>
    <ArrowLeftRight color={c.brand} size={16} aria-hidden />
    <Txt style={[styles.label,{color:c.brand}]}>قارني</Txt>
  </Pressable>;
}

export function Shortcuts(){
  const jasmine = useJasmine();
  const view=useCollection(), c=useCollectionPalette(), {width,height}=useWindowDimensions();
  const short=height<=660 && width<500;
  if(!view) return null;
  return <View style={[styles.strip,{marginTop:short?3:width>=990?5:6,marginBottom:short?0:1,paddingVertical:short?2:3,borderColor:c.line,borderTopWidth:1,borderBottomWidth:1,flexWrap:"wrap"},width>=535 && {justifyContent:"flex-start",gap:35}]}>
    {([[ClipboardList,"طلب من رسالة",view.message],[Heart,"المفضّلة",view.favorites],[Tags,"العروض",view.offers]] as const).map(([Icon,title,act],i)=>
      <Pressable key={title} accessibilityRole="button" onPress={act} style={({pressed})=>[rtlRow,{minHeight:short?38:42,gap:5},!i&&{borderRadius:12,paddingHorizontal:width<360?8:12,backgroundColor:c.brand},pressed&&styles.down]}>
        {jasmine && Icon === Heart ? <JasmineIcon name="heart" size={20}/> : <Icon size={width<360?15:17} color={i?c.brand:c.onBrand} aria-hidden />}
        <Txt style={[styles.label,{color:i?c.brand:c.onBrand,fontSize:width<360?12:13}]}>{title}</Txt>
      </Pressable>)}
  </View>;
}

const styles=StyleSheet.create({
  strip:{...rtlRow,justifyContent:"space-between",gap:3},
  mode:{...rtlRow,flex:1,minHeight:39,justifyContent:"center",gap:5},
  down:{opacity:.64},
  pill:{position:"absolute",right:3,top:3,bottom:3,borderRadius:11,...shadow.card},
  count:{paddingHorizontal:4,minWidth:22,minHeight:20,borderRadius:7,alignItems:"center",justifyContent:"center"},
  label:{fontSize:13,lineHeight:20,fontFamily:font.bold},
});
