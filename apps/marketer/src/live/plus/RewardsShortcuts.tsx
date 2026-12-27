import React from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { formatQty, pointsCount } from "../../design/format";
import { Txt } from "../../design/kit";
import { themedStyles } from "../../design/Theme";
import { font, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { Mark } from "./unified/ActivityStrip";
import { activityRow,monthProgress,type ActivityKey } from "./unified/activities";
import type { DrawState } from "./unified/drawApi";

type Shortcut = ActivityKey|"level"|"points";
type Props = {
 available:number;levelName?:string|null;levelSelected?:boolean;wheelSpins?:number;wheelActive?:boolean;
 onWheel:()=>void;onLevel:()=>void;onPoints:()=>void;onMonthly?:()=>void;onDraw?:()=>void;state?:DrawState;hidden?:boolean;
};
export function RewardsShortcuts({available,levelName,levelSelected=false,wheelSpins,wheelActive,onWheel,onLevel,onPoints,onMonthly,onDraw,state,hidden}:Props){
 const s=useStyles(),row=activityRow(state);
 const points=hidden?"••••":pointsCount(available);
 const wheelDetail=hidden?"••••":!wheelActive?"عرض القرص":!wheelSpins?"لا دورات متاحة":wheelSpins===1?"دورة متاحة":wheelSpins===2?"دورتان متاحتان":formatQty(wheelSpins)+" دورات متاحة";
 const n=state?.waiting??0;
 return <View style={s.row} testID="rewards-shortcuts">
  {row.draw&&onDraw&&<ShortcutButton kind="draw" title="القرعة" detail={hidden?"••••":n===0?(state?.count?"أودعتِ الكل":"تابعي القرعة"):n===2?"كوبونان":formatQty(n)+" كوبون"} onPress={onDraw}/>}
  {(row.wheel||(!state?.activities&&wheelActive))&&<ShortcutButton kind="wheel" title="قرص الجوائز" detail={wheelDetail} onPress={onWheel}/>}
  {row.month&&onMonthly&&<ShortcutButton kind="month" title="النشاط الشهري" label="النشاط الشهري" detail={hidden?"••••":monthProgress(state?.activities)} onPress={onMonthly}/>}
  <View accessibilityRole="tablist" accessibilityLabel="المستوى" style={s.levelTab}>
    <ShortcutButton kind="level" title="مستواي" detail={levelName||"عرض المستوى"} label="مستواي" selected={levelSelected}
    hint={levelName?`${levelName}، يفتح تفاصيل مستواكِ`:"يفتح تفاصيل مستواكِ"} onPress={onLevel}/>
  </View>
  <ShortcutButton kind="points" title="رصيد النقاط" detail={hidden?"••••":formatQty(available)} label={`نقاطكِ المتاحة للاستبدال ${points}`} hint="يفتح تفاصيل نقاط الاستبدال" onPress={onPoints}/>
 </View>
}
function ShortcutButton({kind,title,detail,hint,label=`${title}، ${detail}`,selected,onPress}:{
 kind:Shortcut;title:string;detail:string;hint?:string;label?:string;selected?:boolean;onPress:()=>void;
}){
 const s=useStyles();
 const {width}=useWindowDimensions();
 return <Pressable testID={kind==="month"?"monthly-activity-entry":`rewards-shortcut-${kind}`} accessibilityRole={kind==="level"?"tab":"button"}
   accessibilityLabel={label} accessibilityHint={hint} accessibilityState={selected===undefined?undefined:{selected}} aria-selected={selected}
   onPress={onPress} style={({pressed})=>[s.button,kind==="month"&&{flex:1.21},selected&&s.selected,pressed&&s.pressed]}>
    <Mark kind={kind} size={Math.min(65,Math.max(50,Math.round(width*.16)))}/><Txt kind="caption" style={s.label}>{title}</Txt><Txt kind="caption" tone="soft" style={s.detail}>{detail}</Txt>
 </Pressable>
}
const useStyles=themedStyles((c,corners)=>StyleSheet.create({
 row:{...rtlRow,alignItems:"stretch",gap:2,marginHorizontal:-3,marginTop:-8},levelTab:{flex:1,minWidth:touch},
 button:{flex:1,minWidth:touch,minHeight:touch,alignItems:"center",borderRadius:corners.md,gap:2,paddingVertical:1},
 selected:{backgroundColor:c.brandSoft},pressed:{backgroundColor:c.brandSoft,opacity:.83},
 label:{fontFamily:font.bold,textAlign:"center",fontSize:11,maxWidth:"100%"},detail:{textAlign:"center",fontSize:11}
}));
