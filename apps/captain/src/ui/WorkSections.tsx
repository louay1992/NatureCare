import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { PrefAction, PrefGroup } from "@naturecare/ui";
import { Icon, Sheet, Text, useTheme } from "./primitives";
import { ascii, amount, money } from "../domain/model";

type Entry = React.ReactElement<React.ComponentProps<typeof PrefAction>>;
const normalize=(q:string)=>q.replace(/[\u064B-\u065F]/g,"").replace(/[إأآ]/g,"ا").trim().toLowerCase();
const groups=["العمل","المال","السجلات"];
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
export function WorkSections({children}:{children:React.ReactNode}) {
  const {s,colors}=useTheme();
  const [query,search]=useState("");
  const [tab,choose]=useState(-1);
  const items=React.Children.toArray(children).filter((node):node is Entry=>React.isValidElement(node));
  const pending=items.filter(x=>x.props.badge);
  const q=normalize(query);
  const shown=items.filter(({props:p})=>q?normalize(p.title+" "+(p.detail??"")).includes(q)
    :tab===-2?!!p.badge:tab===-1||section(p.testID)===tab);
  return <View style={{gap:10}}>
    {!!pending.length&&<Pressable accessibilityRole="button" accessibilityState={{selected:tab===-2}}
      onPress={()=>{choose(tab===-2?-1:-2);search("");}} style={[s.row,{backgroundColor:colors.soft,minHeight:50,gap:8,borderRadius:16,paddingHorizontal:12}]}>
      <Icon name="hourglass" size={18}/><Text style={{flex:1,fontWeight:"700"}}>{pending.length===1?"مهمة بانتظارك":pending.length===2?"مهمتان بانتظارك":"مهام بانتظارك · "+pending.length}</Text>
      <Text style={{color:colors.primary}}>{tab===-2?"عرض الكل":"عرض المهام"}</Text>
    </Pressable>}
    <View style={[s.input,s.row,{gap:8,paddingVertical:0}]}>
      <Icon name="search" size={18}/>
      <TextInput testID="section-query" accessibilityLabel="ابحث في الأقسام" value={query} onChangeText={search}
        placeholder="ابحث عن إجراء أو سجل" placeholderTextColor={colors.muted} style={{textAlign:"right",minHeight:44,color:colors.text,flex:1}}/>
      {!!query&&<Pressable accessibilityLabel="مسح البحث" accessibilityRole="button" onPress={()=>search("")} style={s.iconButton}><Icon name="x"/></Pressable>}
    </View>
    <View style={[s.row,{gap:4}]}>{["الكل",...groups].map((label,i)=>{
      const active=tab===i-1&&!q;
      return <Pressable key={label} accessibilityRole="button" accessibilityState={{selected:active}} onPress={()=>{search("");choose(i-1);}}
        style={{flex:1,alignItems:"center",justifyContent:"center",borderRadius:13,minHeight:44,backgroundColor:active?colors.primary:colors.card}}>
        <Text style={{color:active?"#fff":colors.text,fontWeight:"700",fontSize:14}}>{label}</Text>
      </Pressable>;
    })}</View>
    {!shown.length&&<Text style={s.muted}>لا نتائج. جرّب اسم الإجراء أو جزءاً منه.</Text>}
    {groups.map((title,i)=>{
      const rows=shown.filter(x=>section(x.props.testID)===i);
      return rows.length?<PrefGroup key={title} title={title} order={i}>{rows}</PrefGroup>:null;
    })}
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
    <Pressable accessibilityRole="button" testID="cash-match" onPress={()=>setOpen(true)} style={[s.row,{minHeight:44,gap:6,paddingHorizontal:10}]}>
      <Icon name="cash" size={18} color="#fff"/><Text style={{fontWeight:"700",color:"#fff"}}>مطابقة النقد</Text>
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
