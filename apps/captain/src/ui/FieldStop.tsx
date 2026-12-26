import { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Order, Stock, Status } from "../domain/types";
import { adminPayment, adminPaymentNote, awaitingPayment, canChangePayment, cashDue, money, paymentLabels, walletPaid } from "../domain/model";
import { Button, Card, Icon, Sheet, Text, useMotion, useTheme } from "./primitives";
import { orderPhoto } from "../domain/field-stop";
import { CashCheck, ProductCheck } from "./OrderChecks";

type Stop = { order:Order; stock:Stock[]; currency:string; onClose:()=>void };

// A separate opaque surface. No sharing, phone, address, notes, earnings, order history or editing.
function CustomerView({order:o,stock,currency,onClose}:Stop) {
  const {s,colors}=useTheme(), motion=useMotion(), insets=useSafeAreaInsets();
  const images=useMemo(()=>new Map(stock.map(row=>[row.product_id,row])),[stock]);
  const [failed,setFailed]=useState<string[]>([]);
  const discount=Number(o.items_total)+Number(o.delivery_fee)-Number(o.total);
  return <Modal visible animationType={motion?"fade":"none"} onRequestClose={onClose}>
    <View testID="customer-display" accessibilityViewIsModal style={{flex:1,paddingHorizontal:18,
      paddingTop:Math.max(28,insets.top+10),paddingBottom:Math.max(16,insets.bottom),gap:12,backgroundColor:colors.bg}}>
      <Text style={s.pageTitle}>ملخّص الطلب</Text>
      <ScrollView contentContainerStyle={{gap:10}}>
        {o.order_items.map(i=>{
          const photo=orderPhoto(i,images.get(i.product_id));
          const uri=photo&&!photo.mismatch&&photo.uri;
          return <Card key={i.id} style={[s.row,{gap:10,flexWrap:"wrap"}]}>
            {uri&&!failed.includes(i.id)?<Image style={{width:56,height:56,borderRadius:12}} source={{uri}} resizeMode="contain"
              onError={()=>setFailed(old=>old.concat(i.id))}/>:<Icon name="box" size={28}/>}
            <View style={{flex:1,minWidth:95}}>
              <Text style={{fontWeight:"700"}}>{i.products.name}</Text>
              <Text style={s.muted}>{i.qty} × {money(i.unit_price,currency)}</Text>
            </View>
            <Text style={{fontWeight:"700"}}>{money(i.qty*i.unit_price,currency)}</Text>
          </Card>;
        })}
        <Text>المنتجات  {money(o.items_total,currency)}</Text>
        <Text>التوصيل  {money(o.delivery_fee,currency)}</Text>
        {discount>0&&<Text>الحسم  {money(discount,currency)}</Text>}
      </ScrollView>
      <Text style={{fontSize:21,fontWeight:"700"}}>الإجمالي  {money(o.total,currency)}</Text>
      <Text>{adminPayment(o)?adminPaymentNote(o):walletPaid(o)||cashDue(o)===0?"لا مبلغ عند الاستلام":awaitingPayment(o)?"بانتظار التحقق من الدفع":paymentLabels[o.payment_method||"cash"]}</Text>
      <Button label="عودة للكابتن" outline onPress={onClose}/>
    </View>
  </Modal>;
}
export function AtDoor({order:o,stock,currency,onClose,blocked,locked,onPrimary,onPayment,onNote,simulation=false}: Stop & {
  blocked:boolean;locked:boolean;onPrimary:()=>void;onPayment:()=>void;onNote:()=>void;simulation?:boolean;
}){
  const {s,colors}=useTheme();
  const [display,setDisplay]=useState(false);
  const due=cashDue(o), paid=due===0, pending=awaitingPayment(o), started=o.status==="in_delivery";
  const method=walletPaid(o)?"مدفوع من الرصيد":paymentLabels[o.payment_method||"cash"];
  const cash=!paid&&!pending&&(!o.payment_method||o.payment_method==="cash");
  return <Sheet title={"عند الباب · #"+o.order_no} edge onClose={onClose}
    footer={<Button testID="door-primary" label={!started?"بدء التوصيل":pending?adminPayment(o)?"متابعة الدفع للإدارة":"التحقق من الدفع":"مراجعة التسليم"} icon="checkc"
      disabled={locked||blocked} onPress={onPrimary}/>}>
    {simulation&&<Text style={{color:colors.warning,fontWeight:"700"}}>محاكاة محلية فقط · لا ترسل أي مبلغ</Text>}
    <Card testID="door-visit" style={{gap:7,backgroundColor:colors.navy}}>
      <View style={[s.row,{flexWrap:"wrap",gap:6}]}>
        <Text style={{color:"#fff",flexGrow:1,fontWeight:"700"}}>{o.customer_name}</Text>
        <Text style={{color:"#fff"}}>{method}</Text>
      </View>
      <Text style={{color:"#fff"}}>{blocked?"التحصيل متوقّف":adminPayment(o)?adminPaymentNote(o):pending?"بانتظار التحقق من الحوالة":paid?"لا تحصّل مبلغاً":"المطلوب من الزبون"}</Text>
      {!blocked&&pending&&adminPayment(o)&&<Text style={{color:"#fff",fontWeight:"700"}}>الإجمالي {money(o.total,currency)}</Text>}
      {!blocked&&!pending&&<Text testID="door-amount" style={{color:"#fff",fontWeight:"700",fontSize:32,lineHeight:44,fontVariant:["tabular-nums"]}}>{money(due,currency)}</Text>}
      {!!o.customer_address&&<Text style={{color:"#fff"}}>{o.customer_address}</Text>}
    </Card>
    {locked&&<Text accessibilityRole="alert" style={s.muted}>بانتظار الاتصال أو اكتمال العملية الحالية. لم يُسجَّل التسليم.</Text>}
    {blocked&&<Text accessibilityRole="alert" style={{color:colors.red}}>راجع التأكيد والتعديلات وتوفّر المنتجات قبل المتابعة.</Text>}
    {!blocked&&cash&&<CashCheck order={o} currency={currency} inline suggest/>}
    <Card style={{gap:7}}>
      <ProductCheck compact key={JSON.stringify([o.id,o.order_items.map(i=>[i.id,i.product_id,i.qty])])} order={o} stock={stock} currency={currency} blocked={blocked}>
        <Text style={{fontWeight:"700",flex:1,alignSelf:"center"}}>مطابقة المنتجات</Text>
      </ProductCheck>
      {o.order_items.map(i=><View key={i.id} style={s.row}>
        <Text style={{flex:1}}>{i.products.name}</Text><Text style={{fontWeight:"700"}}>× {i.qty}</Text>
      </View>)}
    </Card>
    <View style={[s.row,{flexWrap:"wrap",gap:6}]}>
      <Button testID="door-quote" style={{flexGrow:1}} label="عرض للزبون" icon="eye" outline disabled={blocked} onPress={()=>setDisplay(true)}/>
      {canChangePayment(o)&&<Button label="الدفع" icon="wallet" outline disabled={locked||blocked} onPress={onPayment}/>}
      {started&&!simulation&&<Button label="ملاحظة" icon="note" outline disabled={locked} onPress={onNote}/>}
    </View>
    {display&&!blocked&&<CustomerView order={o} stock={stock} currency={currency} onClose={()=>setDisplay(false)}/>}
  </Sheet>;
}

export function CallReturn({order:o,onClose,canPlan,locked,onStatus,onTiming,blocked}:{
  order:Order;onClose:()=>void;canPlan:boolean;locked:boolean;blocked:boolean;
  onStatus:(k:Status)=>void;onTiming:(kind:"call"|"postpone"|"plan")=>void;
}){
  const {s,colors}=useTheme();
  const started=o.status==="in_delivery";
  return <Sheet title={"نتيجة الاتصال · #"+o.order_no} edge onClose={onClose}
    footer={<Button label="رجوع دون تغيير" outline onPress={onClose}/>}>
    <Text testID="call-review" style={s.heading}>{o.customer_name}</Text>
    <Text style={s.muted}>{locked?"القراءة فقط الآن. لم تتغيّر حالة الطلب.":"اختر ما حصل لتراجعه قبل الحفظ."}</Text>
    {blocked&&<Text style={{color:colors.red}}>راجع تأكيد الزبون قبل التوصيل.</Text>}
    {([
      ["checkc",started?"ردّ · حدّد موعد الوصول":"ردّ · بدء التوصيل",()=>started?onTiming("plan"):onStatus("in_delivery"),blocked],
      ["phone","لم يتم الرد",()=>onStatus("no_answer"),false],
      ["phoneoff","الهاتف مغلق",()=>onStatus("closed"),false],
      ...(canPlan?[
        ["hourglass","ذكّرني بالاتصال",()=>onTiming("call"),false],
        ["clock","تأجيل إلى موعد آخر",()=>onTiming("postpone"),false],
      ]:[]),
    ] as [string,string,()=>void,boolean][]).map(([icon,label,press,disabled])=>
      <Pressable key={label} accessibilityRole="button" disabled={locked||disabled} onPress={press}
        style={({pressed})=>[s.row,{backgroundColor:pressed?colors.soft:colors.card,paddingHorizontal:14,minHeight:54,
          borderRadius:15,gap:12,opacity:locked||disabled?0.5:1}]}>
        <Icon name={icon} size={20}/><Text style={{flex:1,fontWeight:"700"}}>{label}</Text><Icon name="leftArrow" size={14}/>
      </Pressable>)}
  </Sheet>;
}
