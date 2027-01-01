import React, { useState } from "react";
import { Platform, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { Check, ChevronLeft, Search, X, type LucideIcon } from "lucide-react-native";
import { ActionPressable } from "../../../design/ActionPressable";
import { useCorners, useJasmine, usePalette, useTextScale } from "../../../design/Theme";
import { Txt } from "../../../design/kit";
import { font, touch } from "../../../design/tokens";
import { JasmineIcon, type JasmineMark } from "../../../design/JasmineIcon";
import { useReducedMotionSetting } from "../../../design/motion";
import { pressFeedback } from "../../../design/press";
import { programmeDateOnly } from "../../storefront/pointsHistory";
import { rtlRow } from "../../storefront/controls";

export const bold = { fontFamily:font.bold };
export const line = { ...rtlRow,gap:6 };
export const wrap = { ...line,flexWrap:"wrap" as const };
export const fill = { flex:1,minWidth:0 };
export const split = { ...line,justifyContent:"space-between" as const };
export const stack = { gap:10 };
export const center = { textAlign:"center" as const };
export function dateRange({from,to}:{from:string;to:string}) {
  return from===to?programmeDateOnly(from):programmeDateOnly(from)+" – "+programmeDateOnly(to);
}
export function Separator({strong=false}:{strong?:boolean}) {
  const c=usePalette();
  return <View aria-hidden style={{width:1,height:22,backgroundColor:strong?c.lineStrong:c.line}}/>;
}

export const actionSize = Platform.OS==="android"?touch:44;

export function Tile({children,style}:{children:React.ReactNode;style?:StyleProp<ViewStyle>}) {
  const c=usePalette(),r=useCorners();
  return <View style={[{backgroundColor:c.surface,borderWidth:1,borderColor:c.line,borderRadius:r.lg,overflow:"hidden"},style]}>{children}</View>;
}
export function Press({children,label,press,selected,disabled,style,id}:{
  children:React.ReactNode; label:string; press:()=>void; selected?:boolean; disabled?:boolean; style?:StyleProp<ViewStyle>; id?:string;
}) {
  const reduced=useReducedMotionSetting(),jade=useJasmine();
  return <ActionPressable accessibilityRole="button" accessibilityLabel={label} testID={id}
    accessibilityState={{ selected,disabled }} disabled={disabled} onPress={press}
    style={({pressed})=>[{minHeight:actionSize,justifyContent:"center",alignItems:"center"},style,
      disabled&&{opacity:0.48},pressFeedback(pressed,{reduced,scale:jade?0.985:0.97})]}>
    {children}
  </ActionPressable>;
}
export function Chip({title,press,active=false,icon:Icon,wide,testID,disabled,label}:{
  title:string;press:()=>void;active?:boolean;icon?:LucideIcon;wide?:boolean;testID?:string;disabled?:boolean;label?:string;
}) {
  const c=usePalette(),r=useCorners();
  return <Press id={testID} label={label||title} selected={active} press={press} disabled={disabled}
    style={{...line,borderRadius:r.md,borderWidth:1,borderColor:active?c.brand:c.line,
      flexGrow:wide?1:0,maxWidth:"100%",paddingHorizontal:10,backgroundColor:active?c.brand:c.surface}}>
    {Icon&&<Icon size={17} color={active?c.onBrand:c.brand} aria-hidden/>}
    <Txt kind="small" tone={active?"onBrand":"brand"} style={[bold,center,{flexShrink:1}]}>{title}</Txt>
  </Press>;
}
export function Choice({title,sub,press,active,value,icon:Icon,first=false,testID}:{
  title:string;sub?:string;press:()=>void;active?:boolean;value?:string;icon?:LucideIcon;first?:boolean;testID?:string;
}) {
  const c=usePalette();
  const End=active?Check:ChevronLeft;
  return <Press label={[title,sub,value].filter(Boolean).join("، ")} press={press} selected={active} id={testID}
    style={{...line,backgroundColor:active?c.brandSoft:c.surface,borderTopColor:c.line,borderTopWidth:first?0:1,paddingHorizontal:12,paddingVertical:10}}>
    {Icon&&<Icon color={c.brand} size={20} aria-hidden/>}
    <View style={fill}><Txt kind="small" tone="brand" style={bold}>{title}</Txt>{!!sub&&<Txt kind="caption" tone="soft">{sub}</Txt>}</View>
    {!!value&&<Txt kind="small" tone="brand" style={[bold,{maxWidth:"41%"}]} numeric>{value}</Txt>}
    <End size={16} color={active?c.brand:c.inkFaint} aria-hidden/>
  </Press>;
}
export function SearchBox({value,label,update,id,short}:{value:string; label:string; short?:string; update:(v:string)=>void; id?:string}) {
  const c=usePalette(),r=useCorners(),scale=useTextScale();
  const [focus,setFocus]=useState(false);
  return <View style={[fill,line,{backgroundColor:c.surface,borderWidth:1,borderColor:focus?c.brand:c.lineStrong,
    borderRadius:r.md,paddingRight:12,paddingLeft:value?0:8,minHeight:46}]}>
    <Search color={c.inkSoft} size={17} aria-hidden/>
    <TextInput accessibilityLabel={label} value={value} placeholder={short||label} placeholderTextColor={c.inkFaint}
      style={[fill,{fontFamily:font.regular,fontSize:Math.max(16,Math.round(16*scale)),textAlign:"right",color:c.ink,minHeight:44,paddingVertical:0}]}
      onChangeText={update} maxLength={80} onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}
      autoComplete="off" autoCorrect={false} returnKeyType="search" testID={id}/>
    {!!value&&<Press label="مسح البحث" press={()=>update("")} style={{width:actionSize}}><X size={17} color={c.brand} aria-hidden/></Press>}
  </View>;
}
export function Tool({name,icon:Icon,label,press,id}:{name:JasmineMark;icon:LucideIcon;label:string;press:()=>void;id:string}) {
  const jade=useJasmine(),c=usePalette();
  return <Press label={label} press={press} id={id} style={fill}>
    {jade?<JasmineIcon size={30} name={name}/>:<View style={{borderRadius:20,padding:5,backgroundColor:c.brandSoft}}>
      <Icon size={22} color={c.brand} aria-hidden/>
    </View>}
    <Txt kind="small" tone="brand" style={[center,bold]}>{label}</Txt>
  </Press>;
}
export function Hint({children}:{children:React.ReactNode}) {
  return <Txt tone="soft" kind="caption">{children}</Txt>;
}

// Keep the sheet mounted for its own exit animation before switching screens.
export function useFinishSheet(close:()=>void) {
  const closeRef=React.useRef<(()=>void)|null>(null);
  const after=React.useRef<(()=>void)|null>(null);
  const onClose=()=>{
    const next=after.current;
    after.current=null;
    close();
    next?.();
  };
  const finish=(callback:()=>void)=>{
    if(after.current) return;
    after.current=callback;
    if (closeRef.current) closeRef.current();
    else onClose();
  };
  return {sheet:{closeRef,onClose},finish};
}
