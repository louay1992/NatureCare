import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { PrefAction } from "@naturecare/ui";
import { Icon, Text, useTheme } from "./primitives";
import { matchesEntry } from "../domain/directory";

type Entry = React.ReactElement<React.ComponentProps<typeof PrefAction>>;
const groups=["العمل","العمليات المالية","السجلات"];
function section(id?:string) {
  switch(id) {
    case "hub-withdrawals":case "hub-invest-deposits":case "hub-payment-requests":
    case "hub-shipping-accounts":case "hub-round":case "hub-peer":return 1;
    case "hub-stock-invoices":case "hub-profits":case "hub-incentives":case "hub-log":
    case "hub-wages":case "hub-statement":case "hub-bell":case "hub-updates":return 2;
    default:return 0;
  }
}

/** One destination, one row. Only the parent's already authorised entries can appear. */
export function WorkSections({children,query,search}:{children:React.ReactNode;query:string|null;search:(value:string|null)=>void}) {
  const {s,colors}=useTheme();
  const finding=query!==null;
  const [tab,choose]=useState(0);
  const items=React.Children.toArray(children).filter((node):node is Entry=>React.isValidElement(node));
  const pending=items.filter(x=>Number(x.props.badge)>0);
  const tasks=pending.reduce((n,x)=>n+(x.props.badge||0),0);
  const q=finding?query:"";
  const shown=items.filter(({props:p})=>finding?matchesEntry(q,p.title,p.detail,groups[section(p.testID)])
    :tab===-2?!!p.badge:section(p.testID)===tab);
  return <View style={{gap:10,marginTop:-4}}>
    {finding?<View style={[s.input,s.row,{gap:8,paddingVertical:0}]}>
      <Icon name="search" size={18}/>
      <TextInput autoFocus testID="section-query" accessibilityLabel="ابحث في الأقسام" value={query} onChangeText={search}
        placeholder="ابحث عن إجراء أو سجل" placeholderTextColor={colors.muted} style={{textAlign:"right",minHeight:48,color:colors.text,flex:1}}/>
      <Pressable accessibilityLabel={query?"مسح البحث":"إغلاق البحث"} accessibilityRole="button" onPress={()=>search(query? "" : null)} style={s.iconButton}><Icon name="x"/></Pressable>
    </View>:<>
      {(tasks>0||tab===-2)&&<>
       <View style={s.row}>
        <Text style={{flex:1,fontWeight:"700"}}>بانتظارك</Text>
        <Pressable accessibilityRole="button" accessibilityState={{selected:tab===-2}} onPress={()=>choose(tab===-2?0:-2)}
          style={[s.row,{minHeight:48}]}>
         <Text style={{fontSize:14,fontWeight:"700",color:colors.primary}}>{tab===-2?"عرض الأقسام":"كل المهام · "+tasks}</Text><Icon name="leftArrow" size={14}/>
        </Pressable>
       </View>
       {tasks>0&&tab!==-2&&<View style={[s.row,{backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:16,gap:0,marginTop:-6,paddingVertical:7}]}>
        {pending.slice(0,3).map(({props:p},i)=><Pressable key={p.testID||p.title} onPress={p.onPress} accessibilityRole="button"
         accessibilityLabel={p.title+"، "+p.badge} disabled={p.disabled} style={{flex:1,minHeight:54,alignItems:"center",justifyContent:"center",borderLeftWidth:i<Math.min(pending.length,3)-1?1:0,borderColor:colors.border}}>
          <View style={s.row}>{p.icon}<Text style={{paddingHorizontal:6,borderRadius:8,fontSize:13,fontWeight:"700",backgroundColor:i?colors.soft:colors.accent,color:i?colors.text:colors.onAccent}}>{p.badge}</Text></View>
          <Text style={{fontSize:13,textAlign:"center",fontWeight:"700"}}>{p.testID==="hub-invest-deposits"?"إيداعات":p.testID==="hub-peer"?"تحويل وارد":p.title}</Text>
        </Pressable>)}
       </View>}
      </>}
      <View style={[s.row,{gap:3,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,padding:3,borderRadius:16}]}>
       {groups.map((label,i)=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:tab===i}} onPress={()=>choose(i)}
         style={{flex:i===1?1.35:1,alignItems:"center",justifyContent:"center",borderRadius:11,minHeight:48,backgroundColor:tab===i?colors.action:"transparent"}}>
         <Text style={{color:tab===i?"#fff":colors.muted,fontWeight:"700",fontSize:13,textAlign:"center"}}>{label}</Text>
       </Pressable>)}
      </View>
    </>}
    {shown.length?<View style={{paddingHorizontal:12,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,borderRadius:17}}>
      {shown.map(({props:p},i)=><Pressable key={p.testID||p.title} disabled={p.disabled} onPress={p.onPress} accessibilityRole="button" accessibilityLabel={p.title+(p.badge?"، "+p.badge:"")} testID={p.testID} accessibilityHint={p.detail}
        style={({pressed})=>[s.row,{minHeight:60,paddingVertical:6,borderTopWidth:i?1:0,borderColor:colors.border,backgroundColor:pressed?colors.soft:"transparent"}]}>
        <View style={{backgroundColor:colors.soft,width:37,height:37,borderRadius:12,alignItems:"center",justifyContent:"center"}}>{p.icon}</View>
        <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:15}}>{p.title}</Text>{!!p.detail&&<Text style={[s.muted,{fontSize:13}]}>{p.detail}</Text>}</View>
        {!!p.badge&&<Text style={{fontWeight:"700",fontSize:13,borderRadius:8,paddingHorizontal:6,backgroundColor:colors.soft}}>{p.badge}</Text>}
        <Icon name="leftArrow" size={14}/>
      </Pressable>)}
    </View>:<Text style={s.muted}>{tab===-2&&!finding?"أنهيت كل المهام":"لا نتائج. جرّب اسم الإجراء أو جزءاً منه."}</Text>}
  </View>;
}
