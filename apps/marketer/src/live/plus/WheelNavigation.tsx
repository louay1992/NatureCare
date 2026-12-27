import React from "react";
import { View } from "react-native";
import { Disc3, History, Info, TrendingUp, Trophy } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { formatQty } from "../../design/format";
import { programmeDate } from "../storefront/pointsHistory";
import { useWheelColors } from "./WheelStage";
import { wheelPercent } from "./wheelSectors";
import { turnShares, wheelChanceStep, wheelOdds } from "./wheelJourney";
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
  const { s, gold, pearl } = useWheelColors();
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
  const { s, gold } = useWheelColors();
  return <ActionPressable testID="wheel-rules" accessibilityRole="button" accessibilityHint="عرض شروط احتساب الطلبات"
    onPress={onPress} disabled={disabled} style={({pressed})=>[s.row,{minHeight:48,opacity:pressed?.7:1,justifyContent:"center"}]}>
    <Info color={gold} size={16} aria-hidden/>
    <Txt kind="caption" style={[s.white,s.center,{flexShrink:1}]}>فقط الطلبات المُنشأة من {programmeDate(at)} بتوقيت دمشق</Txt>
  </ActionPressable>;
}

export function WheelChance({wheel:w}:{wheel:WheelState}){
  const { s, gold } = useWheelColors();
  const used=w.used??0;
  const step=wheelChanceStep(w.bloom?.turn_odds,used);
  if(!step || (w.sold_out && w.spins<2))return null;
  return <View testID="wheel-chance" style={{marginHorizontal:8,marginTop:8,gap:4}}>
    <Txt kind="small" style={[s.white,s.center,s.bold]}>{step.message}</Txt>
    <View style={[s.row,{justifyContent:"center",flexWrap:"wrap",gap:6}]}>
      <Txt kind="small" style={[s.white,s.bold]}>الدورة {formatQty(used+1)} · {wheelPercent(step.current)}</Txt>
      <TrendingUp color={gold} size={18} style={{transform:[{scaleX:-1}]}} aria-hidden/>
      <Txt kind="small" style={[s.gold,s.bold]}>الدورة {formatQty(used+2)} · {wheelPercent(step.next)}</Txt>
    </View>
  </View>;
}

export function WheelTurn({wheel:w}:{wheel:WheelState}){
  const { s } = useWheelColors();
  if(!w.bloom||!w.spins||!w.next_request)return null;
  const used=w.used??0;
  const rates=w.bloom.turn_odds?.[used];
  if(rates){
    const r=turnShares(rates);
    const labels=[r.grand>0&&"الكبرى "+wheelPercent(r.grand),r.choice>0&&"اختاري هديتكِ "+wheelPercent(r.choice),r.ordinary>0&&"العادية "+wheelPercent(r.ordinary)];
    return <Txt testID="wheel-turn" kind="small" style={[s.soft,s.center,{marginTop:4}]}>
      {"الدورة "+formatQty(used+1)+" · "+labels.filter(Boolean).join(" · ")}
    </Txt>;
  }
  const odds=wheelOdds(w.prizes);
  const chance=w.prizes.reduce((n,p,i)=>n+(p.role==="grand"||p.role==="choice"?odds[i]:0),0);
  const role=w.bloom.special_role==="choice"?"اختيار هدية":"الجائزة الكبرى";
  return <Txt testID="wheel-turn" kind="small" style={[s.gold,s.center,s.bold,{marginTop:4}]}>
    {"الدورة "+formatQty((w.used??0)+1)+(chance>0?" · "+role+" بفرصة "+wheelPercent(chance):"")}
  </Txt>;
}

export function WheelSchedule({wheel:w}:{wheel:WheelState}){
  const { s } = useWheelColors();
  const rates=w.bloom?.turn_odds;
  if(!rates?.length)return null;
  return <View style={s.panel} testID="wheel-schedule">
    <Txt kind="heading" style={s.gold}>فرصكِ في كل دورة</Txt>
    <WheelChance wheel={w}/>
    <Txt kind="caption" style={s.soft}>إذا كانت العادية 0٪، تضمنين جائزة خاصة عند استحقاق تلك الدورة وحجزها.</Txt>
    <View style={s.row}>{["الدورة","الكبرى","اختيار هدية","العادية"].map(label=>
      <Txt key={label} kind="caption" style={[s.flex,s.bold,s.center,s.white]}>{label}</Txt>)}</View>
    {rates.map((row,i)=>{
      const r=turnShares(row);
      const current=i===(w.used??0)&&!!w.spins;
      return <View key={i} style={[s.row,{paddingVertical:8,borderRadius:12,backgroundColor:current?"#FFFFFF19":"transparent"}]}>
        {[formatQty(i+1),wheelPercent(r.grand),wheelPercent(r.choice),wheelPercent(r.ordinary)].map((value,k)=>
          <Txt key={k} kind="small" style={[s.flex,s.center,current?s.gold:s.white,current&&s.bold]}>{value}</Txt>)}
      </View>;
    })}
  </View>;
}
