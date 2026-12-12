import React from "react";
import { View } from "react-native";
import { Disc3, History, Info, Trophy } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { formatQty } from "../../design/format";
import { programmeDate } from "../storefront/pointsHistory";
import { gold, pearl, s } from "./WheelStage";
import { wheelPercent } from "./wheelSectors";
import { wheelOdds } from "./wheelJourney";
import type { WheelState } from "./rewardWheel";

const tabs=[
  {key:"wheel",title:"القرص",icon:Disc3,id:"wheel-home"},
  {key:"leaders",title:"الفائزات",icon:Trophy,id:"wheel-standings"},
  {key:"history",title:"سجلّي",icon:History,id:"wheel-journal"},
] as const;
export type WheelPage=typeof tabs[number]["key"] | "rules" | "odds";

export function WheelTabs({page,disabled,leaders,change}:{
  page:WheelPage;disabled:boolean;leaders:boolean;change:(page:WheelPage)=>void;
}){
  return <View style={[s.row,{gap:2,marginHorizontal:12,borderBottomWidth:1,borderBottomColor:"#FFFFFF21"}]}>
    {tabs.map(({key,title,icon:Icon,id})=>{
      if (!leaders&&key==="leaders")return null;
      const selected=page===key||key==="wheel"&&(page==="rules"||page==="odds");
      return <ActionPressable key={id} testID={id} accessibilityRole="button" accessibilityLabel={title}
        accessibilityState={{selected,disabled}} disabled={disabled} onPress={()=>change(key)}
        style={({pressed})=>[s.row,{minHeight:48,gap:4,flex:1,justifyContent:"center",borderBottomWidth:3,
          backgroundColor:pressed?"#FFFFFF18":"transparent",borderBottomColor:selected?gold:"transparent"}]}>
        <Icon size={17} color={selected?gold:pearl} aria-hidden/>
        <Txt kind="small" style={[selected?s.gold:s.white,s.bold,{flexShrink:1}]}>{title}</Txt>
      </ActionPressable>;
    })}
  </View>;
}

export function WheelCutoff({at,onPress,disabled}:{at:string;onPress:()=>void;disabled:boolean}){
  return <ActionPressable testID="wheel-rules" accessibilityRole="button" accessibilityHint="عرض شروط احتساب الطلبات"
    onPress={onPress} disabled={disabled} style={({pressed})=>[s.row,{minHeight:48,opacity:pressed?.7:1,justifyContent:"center"}]}>
    <Info color={gold} size={16} aria-hidden/>
    <Txt kind="caption" style={[s.white,s.center,{flexShrink:1}]}>فقط الطلبات المُنشأة من {programmeDate(at)} بتوقيت دمشق</Txt>
  </ActionPressable>;
}

export function WheelTurn({wheel:w}:{wheel:WheelState}){
  if(!w.bloom||!w.spins||!w.next_request)return null;
  const odds=wheelOdds(w.prizes);
  const chance=w.prizes.reduce((n,p,i)=>n+(p.role==="grand"||p.role==="choice"?odds[i]:0),0);
  const role=w.bloom.special_role==="choice"?"اختيار هدية":"الجائزة الكبرى";
  return <Txt testID="wheel-turn" kind="small" style={[s.gold,s.center,s.bold,{marginTop:4}]}>
    {"الدورة "+formatQty((w.used??0)+1)+(chance>0?" · "+role+" بفرصة "+wheelPercent(chance):"")}
  </Txt>;
}
