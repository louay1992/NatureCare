import React, { useMemo, useState } from "react";
import { Image, Modal, Pressable, TextInput, View } from "react-native";
import { tenderOptions } from "../domain/field-stop";
import { amount, cashDue, money } from "../domain/model";
import type { Order, Stock } from "../domain/types";
import { Button, Icon, Sheet, Text, useTheme } from "./primitives";

// Keep the three frequent actions together without shrinking a full sentence on narrow phones.
export function OrderTool({ label, title, icon, onPress, disabled=false, primary=false, testID, expanded }:
  {label:string;title:string;icon:string;onPress:()=>void;disabled?:boolean;primary?:boolean;testID?:string;expanded?:boolean}) {
  const { colors }=useTheme();
  const ink=primary?"#fff":colors.primary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled,expanded}}
    testID={testID} disabled={disabled} onPress={onPress}
    style={({pressed})=>({flex:primary?1.35:1,minWidth:54,minHeight:56,paddingVertical:6,paddingHorizontal:3,
      borderRadius:15,gap:3,alignItems:"center",justifyContent:"center",backgroundColor:primary?colors.action:colors.soft,
      opacity:disabled?0.48:pressed?0.75:1})}>
    <Icon name={icon} color={ink} size={19}/>
    <Text style={{textAlign:"center",color:ink,fontWeight:"700",fontSize:14}}>{title}</Text>
  </Pressable>;
}

export function ProductCheck({ order, stock, children, onExit, compact }: {
  order:Order; stock:Stock[]; compact?:boolean; children?:React.ReactNode; onExit?:()=>void;
}) {
  const {s,colors} = useTheme();
  const [index,setIndex] = useState<number|null>(onExit&&order.order_items.length?0:null);
  const [failed,setFailed] = useState("");
  const [checked,setChecked] = useState<string[]>([]);
  // IDs, never a loose name or the picture of the enclosing box. No read per order line.
  const visible = index!==null;
  const images = useMemo(()=>!visible ? null : new Map(stock.map(row=>[row.product_id,row.image])),[stock,visible]);
  const lines=order.order_items;
  const item=index===null?null:lines[index];
  const src=item?.product_id && images?.get(item.product_id);
  if(!item||index===null)return <View style={[s.row,{gap:6,alignItems:"stretch",flexWrap:"wrap"}]}>
    {children}
    {compact&&!!lines.length?<Pressable testID="order-eye" accessibilityRole="button" accessibilityLabel="صور المنتجات ومطابقتها"
      style={[s.row,{minHeight:44,gap:5,borderRadius:12,paddingHorizontal:10,backgroundColor:colors.soft}]} onPress={()=>setIndex(0)}>
      <Icon name="eye" size={18}/><Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{checked.length?checked.length+" / "+lines.length:lines.length>1?"الصور":"الصورة"}</Text>
    </Pressable>:!!lines.length && <OrderTool testID="order-eye" icon="eye" label="صور المنتجات ومطابقتها"
      title={checked.length?"طابقت "+checked.length+" من "+lines.length:"الصور"} onPress={()=>setIndex(0)}/>}
  </View>;
  const done=checked.includes(item.id);
  const panel=<View style={{gap:6,backgroundColor:colors.card,padding:10,borderRadius:16}}>
    <View style={[s.row,{gap:8,flexWrap:"wrap"}]}>
      <Text style={{flex:1,fontWeight:"700"}}>{item.products.name} × {item.qty}</Text>
      <Text>{index+1} من {lines.length}</Text>
      <Button testID="order-inspection-close" outline label="إغلاق الصور" onPress={onExit??(()=>setIndex(null))}/>
    </View>
    {src && failed!==src ? <Image key={src} source={{uri:src}} accessibilityLabel={item.products.name}
      onError={()=>setFailed(src)} resizeMode="contain" style={{width:"100%",height:194,borderRadius:14,backgroundColor:colors.soft}}/> :
      <Text style={s.muted}>لا تتوفر صورة مؤكدة لهذا الصنف. طابق الاسم والكمية.</Text>}
    <View style={[s.row,{gap:4,flexWrap:"wrap"}]}>
      {lines.length>1&&<Button outline label="السابق" disabled={index===0} onPress={()=>setIndex(index-1)}/>}
      <Button style={{flexGrow:1}} label={done?"تراجع عن المطابقة":"طابقت القطع"} icon="checkc" outline={done} onPress={()=>{
        setChecked(xs=>done?xs.filter(k=>k!==item.id):[...xs,item.id]);
        if(!done && index+1<lines.length)setIndex(index+1);
      }}/>
      {lines.length>1&&<Button outline label="التالي" disabled={index===lines.length-1} onPress={()=>setIndex(index+1)}/>}
    </View>
    <Text style={s.muted}>طابقت {checked.length} من {lines.length} · فحص مؤقت لا يسجّل التسليم</Text>
  </View>;
  return compact?<Modal visible transparent onRequestClose={()=>setIndex(null)}>
    <Sheet title="صور المنتجات ومطابقتها" edge onClose={()=>setIndex(null)}>{panel}</Sheet>
  </Modal>:panel;
}

export function CashCheck({ order,currency,inline=false,suggest=false }:{order:Order;currency:string;inline?:boolean;suggest?:boolean}){
  const [raw,setRaw]=useState("");
  const [show,setShow]=useState(false);
  const {s,colors}=useTheme();
  const diff=amount(raw), due=cashDue(order);
  return <View style={{gap:6}}>
    {!inline&&<Pressable accessibilityRole="button" accessibilityState={{expanded:show}} onPress={()=>setShow(!show)}
      style={[s.row,{minHeight:48,gap:8,paddingHorizontal:9,borderRadius:12,backgroundColor:colors.soft}]}>
      <Icon name="cash" size={18} color={colors.primary}/>
      <Text style={{fontWeight:"700",flex:1}}>احسب الباقي</Text>
      <Text style={{color:colors.primary}}>{show?"طيّ":"فتح"}</Text>
    </Pressable>}
    {(inline||show)&&<>
      {suggest&&<View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
        {tenderOptions(due).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:diff===v}}
          onPress={()=>setRaw(String(v))} style={{flexGrow:1,alignItems:"center",justifyContent:"center",borderRadius:13,minHeight:44,paddingHorizontal:9,
            backgroundColor:diff===v?colors.action:colors.soft}}>
          <Text style={{fontWeight:"700",color:diff===v?"#fff":colors.primary}}>{v===due?"المبلغ نفسه":money(v,"")}</Text>
        </Pressable>)}
      </View>}
      <TextInput value={raw} onChangeText={setRaw} keyboardType="number-pad" accessibilityLabel="النقد الذي أعطاك الزبون" placeholder="النقد الذي أعطاك الزبون" placeholderTextColor={colors.muted} style={s.input}/>
      <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",color:diff!==null&&diff<due?colors.red:colors.text}}>
        {diff===null?"أدخل المبلغ للحساب فقط":diff<due?"ناقص "+money(due-diff,currency):diff===due?"المبلغ مطابق":"أعد للزبون "+money(diff-due,currency)}
      </Text>
    </>}
  </View>;
}
