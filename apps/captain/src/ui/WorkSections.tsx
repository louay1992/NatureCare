import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { PrefAction } from "@naturecare/ui";
import { Icon, Sheet, Text, useTheme } from "./primitives";
import { ascii, amount, money } from "../domain/model";

type Entry = React.ReactElement<React.ComponentProps<typeof PrefAction>>;
const normalize=(q:string)=>q.replace(/[\u064B-\u065F]/g,"").replace(/[إأآ]/g,"ا").trim().toLowerCase();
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
export function WorkSections({children,finding,closeSearch}:{children:React.ReactNode;finding:boolean;closeSearch:()=>void}) {
  const {s,colors}=useTheme();
  const [query,search]=useState("");
  const [tab,choose]=useState(0);
  const items=React.Children.toArray(children).filter((node):node is Entry=>React.isValidElement(node));
  const pending=items.filter(x=>Number(x.props.badge)>0);
  const tasks=pending.reduce((n,x)=>n+(x.props.badge||0),0);
  const q=finding?normalize(query):"";
  const shown=items.filter(({props:p})=>finding?normalize(p.title+" "+(p.detail??"")).includes(q)
    :tab===-2?!!p.badge:section(p.testID)===tab);
  return <View style={{gap:10}}>
    {finding?<View style={[s.input,s.row,{gap:8,paddingVertical:0}]}>
      <Icon name="search" size={18}/>
      <TextInput autoFocus testID="section-query" accessibilityLabel="ابحث في الأقسام" value={query} onChangeText={search}
        placeholder="ابحث عن إجراء أو سجل" placeholderTextColor={colors.muted} style={{textAlign:"right",minHeight:48,color:colors.text,flex:1}}/>
      <Pressable accessibilityLabel="مسح البحث" accessibilityRole="button" onPress={()=>{search("");closeSearch()}} style={s.iconButton}><Icon name="x"/></Pressable>
    </View>:<>
      {!!tasks&&<>
       <View style={s.row}>
        <Text style={{flex:1,fontWeight:"700"}}>بانتظارك</Text>
        <Pressable accessibilityRole="button" accessibilityState={{selected:tab===-2}} onPress={()=>choose(tab===-2?0:-2)}
          style={[s.row,{minHeight:48}]}>
         <Text style={{fontSize:14,fontWeight:"700",color:colors.primary}}>{tab===-2?"عرض الأقسام":"كل المهام · "+tasks}</Text><Icon name="chev" size={14}/>
        </Pressable>
       </View>
       <View style={[s.row,{backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:16,gap:0,marginTop:-6,paddingVertical:7}]}>
        {pending.slice(0,3).map(({props:p},i)=><Pressable key={p.testID||p.title} onPress={p.onPress} accessibilityRole="button"
         accessibilityLabel={p.title+"، "+p.badge} disabled={p.disabled} style={{flex:1,minHeight:54,alignItems:"center",justifyContent:"center",borderLeftWidth:i<Math.min(pending.length,3)-1?1:0,borderColor:colors.border}}>
          <View style={s.row}>{p.icon}<Text style={{paddingHorizontal:6,borderRadius:8,fontSize:13,fontWeight:"700",backgroundColor:i?colors.soft:colors.accent,color:i?colors.text:colors.onAccent}}>{p.badge}</Text></View>
          <Text style={{fontSize:13,textAlign:"center",fontWeight:"700"}}>{p.testID==="hub-invest-deposits"?"إيداعات":p.testID==="hub-peer"?"تحويل وارد":p.title}</Text>
        </Pressable>)}
       </View>
      </>}
      <View style={[s.row,{gap:3,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,padding:3,borderRadius:16}]}>
       {groups.map((label,i)=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:tab===i}} onPress={()=>choose(i)}
         style={{flex:i===1?1.35:1,alignItems:"center",justifyContent:"center",borderRadius:11,minHeight:48,backgroundColor:tab===i?colors.primary:colors.card}}>
         <Text style={{color:tab===i?"#fff":colors.muted,fontWeight:"700",fontSize:13,textAlign:"center"}}>{label}</Text>
       </Pressable>)}
      </View>
    </>}
    {shown.length?<View style={{paddingHorizontal:12,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,borderRadius:17}}>
      {shown.map(({props:p},i)=><Pressable key={p.testID||p.title} disabled={p.disabled} onPress={p.onPress} accessibilityRole="button" accessibilityLabel={p.title+(p.badge?"، "+p.badge:"")} testID={p.testID}
        style={({pressed})=>[s.row,{minHeight:60,paddingVertical:6,borderTopWidth:i?1:0,borderColor:colors.border,backgroundColor:pressed?colors.soft:colors.card}]}>
        <View style={{backgroundColor:colors.soft,width:37,height:37,borderRadius:12,alignItems:"center",justifyContent:"center"}}>{p.icon}</View>
        <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14}}>{p.title}</Text>{!!p.detail&&<Text style={[s.muted,{fontSize:12}]}>{p.detail}</Text>}</View>
        {!!p.badge&&<Text style={{fontWeight:"700",fontSize:13,borderRadius:8,paddingHorizontal:6,backgroundColor:colors.soft}}>{p.badge}</Text>}
        <Icon name="chev" size={14}/>
      </Pressable>)}
    </View>:<Text style={s.muted}>{tab===-2&&!finding?"أنهيت كل المهام":"لا نتائج. جرّب اسم الإجراء أو جزءاً منه."}</Text>}
  </View>;
}

export function CashMatch({balance,currency,split,ledger}:{
  balance:number;currency:string;split:{delivery:number;shipping:number}|null;ledger:()=>void;
}) {
  const {s,colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState("");
  const [scope,setScope]=useState<"all"|"delivery"|"shipping">("all");
  const [notes,byNote]=useState(false);
  const [counts,setCounts]=useState<Record<string,string>>({});
  const expected=!split||scope==="all"?balance:split[scope];
  const counted=notes?(Object.values(counts).some(v=>v!=="")?Object.entries(counts).reduce((n,[v,count])=>n+Number(v)*Number(count),0):null):amount(value);
  const diff=counted==null?null:counted-expected;
  const clear=()=>{setValue("");setCounts({});};
  const close=()=>{setOpen(false);clear();setScope("all");byNote(false);};
  return <>
    <Pressable accessibilityRole="button" testID="cash-match" accessibilityLabel="مطابقة النقد" onPress={()=>setOpen(true)} style={[s.card,s.row,{flex:1,minHeight:65,padding:8,gap:6}]}>
      <View style={{backgroundColor:colors.soft,width:39,height:39,alignItems:"center",justifyContent:"center",borderRadius:13}}>
        <Icon name="cash" size={21}/></View>
      <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>طابق النقد</Text><Text style={{fontSize:12,color:colors.muted}}>عدّ وتحقّق</Text></View>
    </Pressable>
    {open&&<Sheet title="مطابقة النقد" onClose={close}>
      <Text style={s.muted}>أدخل نقد الشركة معك دون أجورك. هذه مقارنة فقط ولا تسجّل دفعة.</Text>
      {split&&<View style={[s.row,{gap:6}]}>
        {(["all","delivery","shipping"] as const).map(key=><Pressable key={key} accessibilityRole="button"
          accessibilityState={{selected:scope===key}} style={[s.chip,{flex:1,minHeight:44,backgroundColor:scope===key?colors.soft:colors.card,justifyContent:"center",alignItems:"center"}]}
          onPress={()=>{clear();setScope(key);}}>
          <Text style={{fontWeight:scope===key?"700":"400"}}>{key==="all"?"الكل":key==="delivery"?"التوصيل":"الشحن"}</Text>
        </Pressable>)}
      </View>}
      <Text style={{fontWeight:"700"}}>العهدة الحالية · {money(expected,currency)}</Text>
      <Pressable accessibilityRole="button" onPress={()=>byNote(!notes)} style={[s.row,{minHeight:44,gap:6}]}>
        <Icon name="cash" size={18}/><Text style={{color:colors.primary,fontWeight:"700"}}>{notes?"إدخال الإجمالي":"العدّ حسب فئة الورقة"}</Text>
      </Pressable>
      {notes?<View style={{gap:6}}>
        {[5000,2000,1000,500,200,100,50].map(v=><View key={v} style={[s.row,{gap:6}]}>
          <Text style={{flex:1}}>{money(v,currency)}</Text>
          <TextInput style={[s.input,{flex:1}]} accessibilityLabel={"عدد أوراق "+v} value={counts[v]??""}
            placeholder="0" placeholderTextColor={colors.muted} maxLength={7} keyboardType="number-pad"
            onChangeText={t=>{const n=ascii(t);if(/^\d*$/.test(n))setCounts(prev=>({...prev,[v]:n}));}}/>
        </View>)}
        <Text>المجموع {money(counted??0,currency)}</Text>
      </View>:<TextInput style={s.input} accessibilityLabel="النقد المعدود" placeholder="النقد المعدود" placeholderTextColor={colors.muted}
        keyboardType="decimal-pad" maxLength={14} onChangeText={setValue} value={value}/>}
      {(notes?counted!==null:!!value.trim())&&<Text style={{fontWeight:"700",color:diff===0?colors.green:colors.warning}} accessibilityLiveRegion="polite">
        {diff===null||Number(counted)<0?"راجع المبلغ":diff===0?"مطابق تماماً":(diff>0?"زيادة ":"نقص ")+money(Math.abs(diff),currency)}
      </Text>}
      <Pressable accessibilityRole="button" onPress={()=>{close();ledger();}} style={[s.row,{minHeight:46,gap:8}]}>
        <Icon name="receipt" size={18}/><Text>مراجعة الحركات</Text>
      </Pressable>
    </Sheet>}
  </>;
}
