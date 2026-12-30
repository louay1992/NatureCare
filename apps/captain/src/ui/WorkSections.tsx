import React, { useCallback, useState } from "react";
import { Modal, Pressable, TextInput, View } from "react-native";
import { NoteCounter, PrefAction, Segmented } from "@naturecare/ui";
import { usePackHaptic } from "./Packs";
import { Icon, Sheet, Text, useTheme } from "./primitives";
import { cashNotes, notesTotal } from "../domain/round-count";
import { actualCount } from "../domain/round-review";
import { money } from "../domain/model";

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

export function CashMatch({balance,currency,split,ledger,onRound}:{
  balance:number;currency:string;split:{delivery:number;shipping:number}|null;ledger:()=>void;
  /** The count of his round alone, where the parts that are not in his hand stand apart. */
  onRound:()=>void;
}) {
  const {s,colors}=useTheme();
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState("");
  const [scope,setScope]=useState<"all"|"delivery"|"shipping">("all");
  const [notes,byNote]=useState(false);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const haptic=usePackHaptic();
  // What the clearing took away stays at hand until he counts again.
  const [cleared,setCleared]=useState<{value:string;counts:Record<string,number>}|null>(null);
  const onNote=useCallback((note:number,n:number)=>{setCleared(null);setCounts(({[note]:_was,...rest})=>n?{...rest,[note]:n}:rest);},[]);
  const expected=!split||scope==="all"?balance:split[scope];
  const counted=notes?notesTotal(counts)||null:actualCount(value);
  const diff=counted==null?null:(Math.round(counted*100)-Math.round(expected*100))/100;
  const verdict=(notes?counted===null:!value.trim())?"":diff===null?"راجع المبلغ":diff===0?"مطابق تماماً":(diff>0?"زيادة ":"نقص ")+money(Math.abs(diff),currency);
  const clear=()=>{setValue("");setCounts({});};
  const wipe=()=>{
    if(cleared){setValue(cleared.value);setCounts(cleared.counts);setCleared(null);return;}
    if(!value&&!Object.keys(counts).length)return;
    setCleared({value,counts});clear();
  };
  const close=()=>{setOpen(false);clear();setCleared(null);setScope("all");byNote(false);};
  return <>
    <Pressable accessibilityRole="button" testID="cash-match" accessibilityLabel="مطابقة النقد" onPress={()=>setOpen(true)} style={[s.card,s.row,{flex:1,minHeight:65,padding:8,gap:6}]}>
      <View style={{backgroundColor:colors.soft,width:39,height:39,alignItems:"center",justifyContent:"center",borderRadius:13}}>
        <Icon name="calc" size={21}/></View>
      <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>طابق النقد</Text><Text style={{fontSize:12,color:colors.muted}}>عدّ وتحقّق</Text></View>
    </Pressable>
    {open&&<Modal visible transparent onRequestClose={close}>
      {/* What must be with him, and how far he is from it, stay in view while he counts. */}
      <Sheet edge title="مطابقة النقد" onClose={close} footer={<View style={{gap:8}}><View testID="cash-match-verdict" accessibilityLiveRegion="polite" style={[s.row,{gap:10,flexWrap:"wrap"}]}>
        <Text style={{flexGrow:1,fontSize:15,fontWeight:"700",color:verdict?diff===0?colors.green:colors.warning:colors.muted,fontVariant:["tabular-nums"]}}>{verdict||"لم تعدّ بعد"}</Text>
        <Text style={[s.muted,{fontSize:13,fontVariant:["tabular-nums"]}]}>المطلوب {money(expected,currency)}</Text>
      </View><View style={[s.row,{gap:8}]}>
        <Pressable accessibilityRole="button" onPress={()=>{close();ledger();}} style={[s.row,{flex:1.55,minHeight:50,gap:6,backgroundColor:colors.action,borderRadius:14,justifyContent:"center"}]}>
          <Icon name="receipt" size={17} color="#fff"/><Text style={{fontWeight:"700",color:"#fff"}}>راجع الحركات</Text>
        </Pressable>
        <Pressable accessibilityRole="button" testID="cash-match-clear" onPress={wipe} style={[s.row,{flex:1,minHeight:50,gap:6,backgroundColor:colors.soft,borderRadius:14,justifyContent:"center"}]}>
          <Icon name={cleared?"undo":"refresh"} size={17}/><Text style={{fontWeight:"700",color:colors.primary}}>{cleared?"تراجع":"مسح"}</Text>
        </Pressable>
      </View></View>}>
      <View style={[s.row,{backgroundColor:colors.soft,borderRadius:12,padding:9,gap:7}]}>
        <Icon name="info" size={15}/>
        <Text style={{fontSize:13,flex:1,color:colors.primary}}>أدخل نقد الشركة الذي معك فقط، بعد فصل أجورك وأموالك الشخصية.{split?" اختر العهدة التي تعدّها.":""}</Text>
      </View>
      {split&&<Segmented label="العهدة" value={scope} maxInTrack={3} onChange={(v)=>{clear();setCleared(null);setScope(v);}}
        options={[{key:"all",label:"العهدتان"},{key:"delivery",label:"التوصيل"},{key:"shipping",label:"الشحن"}]}/>}
      <Segmented label="طريقة العد" value={notes?"notes":"sum"} onChange={v=>byNote(v==="notes")}
        options={[{key:"sum",label:"مبلغ واحد"},{key:"notes",label:"حسب الفئات"}]}/>
      <Text style={{fontWeight:"700"}}>النقد الموجود</Text>
      {notes?<View style={{gap:6}}>
        <View style={[s.card,{paddingVertical:2}]}><NoteCounter testID="cash-note" notes={cashNotes} counts={counts} onChange={onNote} format={n=>money(n,"")} onHaptic={haptic}/></View>
        <Text>المجموع {money(counted??0,currency)}</Text>
      </View>:<TextInput style={s.input} accessibilityLabel="النقد المعدود" placeholder="النقد المعدود" placeholderTextColor={colors.muted}
        keyboardType="decimal-pad" maxLength={14} onChangeText={v=>{setCleared(null);setValue(v);}} value={value}/>}
      <Text style={[s.muted,{fontSize:13}]}>للمقارنة فقط، ولا تُجرى تسوية تلقائياً. المطلوب هنا كل ما عليك للإدارة، ومنه ما ليس في يدك: ما دفعه الزبائن إلى حسابك بشام كاش، وما سدّدته وينتظر التأكيد، وتحصيل شحن لم تستلمه.</Text>
      <Pressable testID="cash-match-round" accessibilityRole="button" onPress={()=>{close();onRound();}} style={({pressed})=>[s.row,{minHeight:48,gap:8,opacity:pressed?.65:1}]}>
        <Icon name="lock" size={17} color={colors.primary}/><Text style={{flex:1,fontWeight:"700",fontSize:14,color:colors.primary}}>عدّ نقد جولتك من «إغلاق الجولة»</Text><Icon name="leftArrow" size={14} color={colors.primary}/>
      </Pressable>
      </Sheet>
    </Modal>}
  </>;
}
