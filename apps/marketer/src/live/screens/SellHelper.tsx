import React, { useState } from "react";
import { Platform, Share, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { client } from "../api";
import type { Product } from "../model";
import { sellable, sellingCopy, suggestedProfit } from "../storefront/needs";
import { useAvailabilityCatalogue } from "../storefront/availabilityService";

type Props = {
  product: Product; related: { complements: Product[]; alternatives: Product[] }; similar: Product[];
  now: number | undefined; disabled: boolean; hidden: boolean; amount?: number;
  apply: (amount: string) => void; open: (item: Product) => void;
  studio?: (id: string, profit: string) => void;
};

export function SellHelper({ product, related, similar, now, disabled, hidden, amount, apply, open, studio }: Props) {
  const [expanded,setExpanded]=useState(false);
  const [lead,setLead]=useState("name");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const labels=useAvailabilityCatalogue();
  const toggle=<Button variant="secondary" title={expanded?"إغلاق مساعد البيع":"ساعديني أبيع"} onPress={()=>setExpanded(!expanded)} />;
  if(!expanded)return toggle;
  const suggestion=suggestedProfit(product);
  const valid=!disabled && sellable(product,now,labels);
  const priced=valid && amount!=null && amount>=0 && amount<=product.max_profit;
  const price=priced&&!hidden?"سعر القطعة "+formatMoney(product.price+amount)+" قبل التوصيل":"";
  const {post,whatsapp}=sellingCopy({name:product.name,warnings:product.warnings},lead,price);
  const faq=[["شو طريقة الاستخدام؟",product.usage],["شو المكوّنات؟",product.ingredients],["في تحذيرات؟",product.warnings]];
  const alternatives=related.alternatives.filter(p=>sellable(p,now,labels));
  const cheaper=[...alternatives,...similar].filter(p=>p.id!==product.id && p.price<product.price && sellable(p,now,labels))
    .sort((a,b)=>a.price-b.price)[0];
  const complements=related.complements.filter(p=>sellable(p,now,labels));
  async function refine(){
    setBusy(true);setMessage("");
    try{
      const {data,error}=await client.functions.invoke("catalogue-companion",{body:{mode:"sell",product:product.id}});
      if(error||!["name","price","availability"].includes(data?.choice))throw Error();
      setLead(data.choice);setMessage("رتّبنا النصّين من بيانات المشاركة المسموحة. راجعيهما قبل الإرسال.");
    }catch{setLead("name");setMessage("التحليل غير متاح حالياً. اعتمدنا الاسم والسعر الظاهر والتحذيرات فقط.");}
    finally{setBusy(false);}
  }
  async function share(channel:"post"|"whatsapp"){
    if(!valid || !sellable(product,Date.now(),labels)) {setMessage("تغيّر التوفّر أو انتهى العرض. حدّثي المنتج أولاً.");return;}
    const text=channel==="post"?post:whatsapp;
    try{
      if(Platform.OS==="web"){
        if(navigator.share)await navigator.share({text});
        else {await navigator.clipboard.writeText(text);setMessage("نُسخ النص.");}
      }else await Share.share({message:text});
    }catch{setMessage("لم تكتمل المشاركة. بإمكانك تحديد النص ونسخه.");}
  }
  return <View style={{gap:10}} testID="sell-helper">
    {toggle}
    {!valid && <Txt tone="warning">تحقّقي من التوفّر والسعر قبل مشاركة المنتج.</Txt>}
    {valid && !hidden && <View style={{gap:6}}>
      <Txt kind="heading">تسعير مقترح للقطعة</Txt>
      <Txt>نصف السقف · ربحك {formatMoney(suggestion)} وسعر الزبون {formatMoney(product.price+suggestion)}</Txt>
      <Button variant="secondary" title="استخدام الربح المقترح" onPress={()=>apply(String(suggestion))} />
    </View>}
    {valid && <>
      <Txt kind="heading">منشور للترويج</Txt>
      <Txt selectable>{post}</Txt>
      <Button variant="ghost" title={busy?"نرتّب النصّين…":"ترتيب النصّين بالذكاء الاصطناعي"} disabled={busy} onPress={()=>void refine()} />
      <Button variant="secondary" title="مشاركة المنشور" onPress={()=>void share("post")} />
      <Txt kind="heading">رسالة واتساب</Txt>
      <Txt selectable>{whatsapp}</Txt>
      <Button variant="secondary" title="مشاركة الرسالة" onPress={()=>void share("whatsapp")} />
      {studio && !hidden && priced && <Button title="تصميم إعلان بهذا السعر" onPress={()=>studio(product.id,String(amount))} />}
      {!!message && <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">{message}</Txt>}
    </>}
    <Txt kind="heading">أسئلة الزبونة</Txt>
    <Txt kind="caption" tone="soft">راجعي هذه البيانات قبل الإجابة. تبقى تفاصيل الاستخدام والمكوّنات خارج نصّي المشاركة.</Txt>
    {faq.map(([title,value])=><View key={title}>
      <Txt kind="small" tone="brand">{title}</Txt>
      <Txt>{value?.trim()||"غير مذكور في الكتالوج. اسألي الإدارة قبل الإجابة."}</Txt>
    </View>)}
    {!hidden && <><Txt kind="heading">بديل أرخص لهذا المنتج</Txt>
      {cheaper?<Button variant="secondary" title={(alternatives.includes(cheaper)?"بديل معتمد · ":"من الصنف نفسه · ")+cheaper.name+" · "+formatMoney(cheaper.price)} onPress={()=>open(cheaper)} />
      :<Txt kind="small" tone="soft">لا يوجد خيار أرخص معروف حالياً.</Txt>}</>}
    {alternatives.filter(p=>hidden||p!==cheaper).slice(0,3).map(p=><Button variant="ghost" key={"a"+p.id} title={"بديل · "+p.name} onPress={()=>open(p)} />)}
    {complements.slice(0,3).map(p=><Button variant="ghost" key={"c"+p.id} title={"منتج مكمّل · "+p.name} onPress={()=>open(p)} />)}
  </View>;
}
