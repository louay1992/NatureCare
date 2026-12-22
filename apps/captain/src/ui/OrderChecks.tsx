import React, { useMemo, useState } from "react";
import { Image, Pressable, TextInput, View } from "react-native";
import { amount, cashDue, money } from "../domain/model";
import type { Order, Stock } from "../domain/types";
import { Button, Icon, Text, useTheme } from "./primitives";

export function ProductCheck({ order, stock }: {order:Order; stock:Stock[]}) {
  const {s,colors} = useTheme();
  const [index,setIndex] = useState<number|null>(null);
  const [failed,setFailed] = useState("");
  const [checked,setChecked] = useState<string[]>([]);
  // IDs, never a loose name or the picture of the enclosing box. No read per order line.
  const visible = index!==null;
  const images = useMemo(()=>!visible ? null : new Map(stock.map(row=>[row.product_id,row.image])),[stock,visible]);
  const lines=order.order_items;
  const item=index===null?null:lines[index];
  const src=item?.product_id && images?.get(item.product_id);
  if(!lines.length)return null;
  if(!item||index===null)return <Button testID="order-eye" outline icon="eye" label="صور المنتجات ومطابقتها" onPress={()=>setIndex(0)}/>;
  const done=checked.includes(item.id);
  return <View style={{gap:6}}>
    <View style={[s.row,{gap:8}]}>
      <Text style={{flex:1,fontWeight:"700"}}>{item.products.name} × {item.qty}</Text>
      <Text>{index+1} من {lines.length}</Text>
      <Button testID="order-inspection-close" outline label="إغلاق الصور" onPress={()=>setIndex(null)}/>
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
}

export function CashCheck({ order,currency }:{order:Order;currency:string}){
  const [raw,setRaw]=useState("");
  const [show,setShow]=useState(false);
  const {s,colors}=useTheme();
  const diff=amount(raw), due=cashDue(order);
  return <View style={{gap:6}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:show}} onPress={()=>setShow(!show)}
      style={[s.row,{minHeight:48,gap:8,paddingHorizontal:9,borderRadius:12,backgroundColor:colors.soft}]}>
      <Icon name="cash" size={18} color={colors.primary}/>
      <Text style={{fontWeight:"700",flex:1}}>احسب الباقي</Text>
      <Text style={{color:colors.primary}}>{show?"طيّ":"فتح"}</Text>
    </Pressable>
    {show&&<>
      <TextInput value={raw} onChangeText={setRaw} keyboardType="number-pad" accessibilityLabel="النقد الذي أعطاك الزبون" placeholder="النقد الذي أعطاك الزبون" placeholderTextColor={colors.muted} style={s.input}/>
      <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",color:diff!==null&&diff<due?colors.red:colors.text}}>
        {diff===null?"أدخل المبلغ للحساب فقط":diff<due?"ناقص "+money(due-diff,currency):diff===due?"المبلغ مطابق":"أعد للزبون "+money(diff-due,currency)}
      </Text>
    </>}
  </View>;
}
