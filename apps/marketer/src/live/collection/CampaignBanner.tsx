import { landRun } from "@naturecare/ui";
import { useStableCallback } from "../stable";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, Gift, Leaf, Package } from "lucide-react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import { Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { rtlRow } from "../storefront/controls";
import { useOfferTime } from "../storefront/useHomeRails";
import type { Catalog } from "../model";
import { campaigns, type Campaign } from "./campaigns";

const honey = require("../../../assets/collection/honey.webp");
const duo = require("../../../assets/collection/skincare.webp");
export function CampaignBanner({ catalog, height, open }:{catalog:Catalog; height:number; open:(banner:Campaign)=>void}){
  const at=useOfferTime();
  const deck=useMemo(()=>campaigns(catalog,at),[catalog,at]);
  const [selected,setSelected]=useState(0);
  const current=Math.min(selected,deck.length-1);
  const [width,setWidth]=useState(0);
  const [offset]=useState(()=>new Animated.Value(0));
  const reduced=useReducedMotionSetting(), busy=useRef(false);
  const stop=useRef<(() => void) | null>(null);
  useEffect(()=>()=>{ stop.current?.(); offset.stopAnimation(); },[offset]);
  const move=useStableCallback((step:number)=>{
    if (busy.current || deck.length<2) return;
    const next=(current+step+deck.length)%deck.length;
    if (reduced || !width) {setSelected(next);offset.setValue(0);return;}
    busy.current=true;
    const spring=Animated.spring(offset,{toValue:step*width,useNativeDriver:true,mass:.78,stiffness:235,damping:26,overshootClamping:true});
    stop.current=landRun(spring,()=>{
      busy.current=false;
      setSelected(next);offset.setValue(0);
    },550);
  });
  const draggable=useStableCallback(()=>deck.length>1&&!busy.current);
  const position=useStableCallback((dx:number)=>{if(!reduced)offset.setValue(Math.max(-width,Math.min(width,dx)));});
  const release=useStableCallback((dx:number,vx:number)=>move(Math.abs(dx)>width*.19||Math.abs(vx)>.45 ? Math.sign(dx || vx) : 0));
  const [drag]=useState(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>draggable()&&Math.abs(g.dx)>7&&Math.abs(g.dx)>1.4*Math.abs(g.dy),
    onPanResponderMove:(_,g)=>position(g.dx),
    onPanResponderRelease:(_,g)=>release(g.dx,g.vx),
    onPanResponderTerminate:()=>move(0),
  }));
  const short=height<95, wide=width>=600;
  const metaSize=wide?Math.min(17,Math.max(14,width*.018)):width<320?11.5:12.3;
  if(!deck.length)return null;
  return <View testID="products-banner" style={[styles.banner,{height}]} onLayout={e=>setWidth(e.nativeEvent.layout.width)} {...drag.panHandlers}>
    {[-1,0,1].map(step=>{
      if(step && (deck.length<2 || !width))return null;
      const b=deck[(current+step+deck.length)%deck.length];
      const Icon=b.art==="honey"?Gift:b.kind==="collection"||b.art==="snail"?Package:Leaf;
      const ink=b.art==="snail"?"#193817":b.art==="toner"?"#3d2850":"#472f11";
      const back=b.art==="snail"?"#d2dabe":b.art==="toner"?"#e5d7f0":"#ffead6";
      const dx=Animated.subtract(offset,step*width);
      return <Animated.View key={step} pointerEvents={step?"none":"auto"} accessibilityElementsHidden={!!step} aria-hidden={!!step}
        importantForAccessibility={step?"no-hide-descendants":"auto"}
        style={[StyleSheet.absoluteFill,styles.page,{backgroundColor:back,transform:[{translateX:dx}]}]}>
        <Pressable onPress={()=>{if(!busy.current)open(b);}} accessibilityRole="button" accessibilityLabel={[b.eyebrow,b.title,b.action].join("، ")}
          style={({pressed})=>[styles.cover,{paddingHorizontal:wide?"6%":width<330?11:17,paddingBottom:short?5:7},pressed&&{opacity:.9}]}>
          <Animated.View style={[StyleSheet.absoluteFill,{transform:[{translateX:Animated.multiply(dx,-.18)}]}]}>
            {b.art ? <Image source={b.art==="honey"?honey:duo} contentFit="fill" style={{width:wide?height*3:"100%",height:b.art==="honey"?"100%":"200%",top:b.art==="toner"?"-100%":0}}/>
              : b.image && <CatalogueImage source={b.image} contentFit="contain" cachePolicy="memory-disk" style={styles.art} />}
            {wide && b.art && <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill} start={{x:0,y:.5}} end={{x:1,y:.5}}
              locations={[.5,Math.min(.86,height*3/width)]} colors={[back+"00",back]}/>}
          </Animated.View>
          <Animated.View style={[styles.copy,{gap:short?1:wide?10:4,transform:[{translateX:Animated.multiply(dx,.09)}]}]}>
            {!short && <View style={rtlRow}><Icon size={wide?19:15} color={ink} aria-hidden /><Txt numberOfLines={1} style={[styles.meta,{color:ink,fontSize:metaSize,lineHeight:wide?24:17}]}>{b.eyebrow}</Txt></View>}
            <Txt numberOfLines={short?1:2} style={{color:ink,fontFamily:font.bold,fontSize:short?14.5:Math.min(33.6,Math.max(15,width*.0495)),letterSpacing:-.35,lineHeight:short?21:Math.min(44,Math.max(22,width*.067))}}>{b.title}</Txt>
            <View style={rtlRow}><Txt numberOfLines={1} style={[styles.meta,{color:ink,fontSize:metaSize,lineHeight:wide?24:17}]}>{b.action}</Txt><ArrowLeft size={15} color={ink} aria-hidden /></View>
          </Animated.View>
        </Pressable>
      </Animated.View>;
    })}
    {deck.length>1 && <View style={styles.dots}>{deck.map((b,i)=>
      <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={b.title} aria-selected={current===i} accessibilityState={{selected:current===i}}
        style={({pressed})=>[styles.dot,pressed&&{opacity:.55}]} onPress={()=>{if(i!==current) move((i-current+deck.length)%deck.length===1?1:-1);}}>
        <View style={{width:current===i?18:5,height:5,borderRadius:5,backgroundColor:current===i?"#293628c7":"#44251040"}} />
      </Pressable>)}</View>}
  </View>;
}
const styles=StyleSheet.create({
  banner:{borderRadius:20,overflow:"hidden",marginBottom:3,backgroundColor:"#ffead3"},
  page:{overflow:"hidden",backgroundColor:"#ffead3"},
  cover:{flex:1,paddingHorizontal:"4.4%",alignItems:"flex-end",justifyContent:"center"},
  art:{width:"40%",height:"94%",marginTop:3,marginLeft:5},
  copy:{width:"58%",alignItems:"flex-end"},
  meta:{fontFamily:font.bold,fontSize:12,lineHeight:17,marginHorizontal:4,flexShrink:1},
  dots:{...rtlRow,position:"absolute",bottom:0,right:"47%"},
  dot:{width:24,height:26,justifyContent:"center",alignItems:"center"},
});
