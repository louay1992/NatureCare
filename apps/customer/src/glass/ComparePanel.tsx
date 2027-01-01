// Native uses the same SKU selection and offers as the web panel. Every action still reaches the real cart reducer.
import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { lineKey } from "../cart";
import { money, piecesText } from "../format";
import { Sheet } from "../Sheet";
import { useComparison, useCompareRequest, type CompareProps, type Comparison } from "./CompareFlow";
import { giftText, rates, resolve, sizeLabel, type Proposal } from "./ComparePricing";
export { openAlternatives, openBudget, openCompare, useCompareVisible } from "./CompareFlow";

export function ComparePanel(props:CompareProps) {
  const request = useCompareRequest(props.store.store.code);
  return request ? <Window key={request.key} props={props} request={request}/> : null;
}

const button = (label:string, run?:() => void, key?:string) =>
  <Pressable key={key ?? label} accessibilityRole="button" disabled={!run} accessibilityState={{disabled:!run}}
    style={[style.button,!run && style.unavailable]} onPress={run}><Text style={style.label}>{label}</Text></Pressable>;
function Window({props,request}:{props:CompareProps;request:Comparison["req"]}) {
  const c = useComparison(props,request);
  const { decision, origin, context, qty, slot, ready, offers } = c;
  const budget = request.view === "budget";
  const unit = rates(c.pair);
  const price = (label:string, plan:Proposal | null) => button(label + " · " + (plan ? money(plan.quote.total) : "غير متاح")
    + (plan && !plan.sameGifts ? " · بعد التعديل " + giftText(plan.quote) : ""),plan ? () => c.apply(plan) : undefined);
  return <Sheet open close={c.back} title={c.title} tall>
    <View style={style.stack}>
      {!!c.message && <Text accessibilityLiveRegion="polite" style={style.text}>{c.message}</Text>}
      {!!c.error && <Text accessibilityRole="alert" style={style.text}>{c.error}</Text>}
      {button(c.destination,c.location)}
      {button(ready && origin.valid ? "سلّتي · " + money(origin.total) : "سلّتي",c.cart)}
      {c.reversible && button("تراجع",c.revert)}
      {slot !== null ? <>
        <TextInput style={style.input} accessibilityLabel="ابحث بالاسم أو الخيار" placeholder="ابحث بالاسم أو الخيار"
          value={c.query} onChangeText={c.setQuery}/>
        {c.options.slice(0,c.limit).map(item => button(item.label + " · " + (item.price == null ? "غير متاح" : money(item.price)),
          () => c.choose(slot,item),item.key))}
        {c.options.length > c.limit && button("عرض المزيد",()=>c.more(c.limit+16))}
      </> : request.view === "compare" ? <>
        {decision && <>
          <Text style={style.text}>في السلّة · {decision.source.name} · {piecesText(decision.source.qty)}</Text>
          <Text style={style.text}>الجديد · {decision.item.label} · {piecesText(qty)}</Text>
          {price("استبدل",decision.swap)}{price("احتفظ بالاثنين",decision.both)}
        </>}
        {c.rows.length > 0 && <View style={style.row}>
          {button("إنقاص",qty > 1 ? () => c.changeQty(qty-1) : undefined)}
          <Text style={style.text}>{piecesText(qty)}</Text>
          {button("زيادة",qty < Math.max(...c.rows.map(r => r.item.limit)) ? () => c.changeQty(qty+1) : undefined)}
        </View>}
        {c.rows.map(({item,plan},i) => <View style={style.card} key={item.key}>
          <Text style={style.text}>{item.label} · {item.price == null ? "—" : money(item.price)}</Text>
          {!!unit && <Text style={style.text}>{unit[i]}</Text>}
          {decision?.item !== item && price("أضف",plan)}
          {button("تفاصيل المنتج",()=>c.detail(item))}
          {button("تبديل المنتج أو اللون",()=>c.picker(i))}
          {button("إزالة من المقارنة",()=>c.remove(i))}
        </View>)}
        {c.pair.length < 2 && button(c.pair.length ? "اختر الثاني" : "اختر المنتج الأول",()=>c.picker(c.pair.length))}
      </> : <>
        {budget && <>
          <TextInput keyboardType="number-pad" placeholder="ميزانيتي بالليرة السورية" accessibilityLabel="ميزانيتي بالليرة السورية"
            value={c.budget} onChangeText={c.setBudget} style={style.input}/>
          {context.cart.lines.map(l => button((c.held.includes(lineKey(l)) ? "مثبّت · " : "تثبيت · ")
            + (resolve(context.store,l)?.label ?? l.name) + " · " + piecesText(l.qty),()=>c.toggleHold(lineKey(l)),lineKey(l)))}
        </>}
        {offers.slice(0,c.shown).map(({plan,source,reason}) => <View key={source.key+"|"+plan.target.key} style={style.card}>
          <Text style={style.text}>{reason} · {source.label} إلى {plan.target.label} {sizeLabel(plan.target)}</Text>
          <Text style={style.text}>الإجمالي · {money(plan.quote.total)} · {giftText(plan.quote)}</Text>
          {c.reviewing && c.reviewing.signature === plan.signature && c.reviewing.before === context.cart ?
            price(plan.from ? "تأكيد التبديل" : "تأكيد الإضافة",c.reviewing) : button("مراجعة",()=>c.review(plan))}
        </View>)}
        {offers.length > c.shown && button("عرض المزيد",()=>c.show(c.shown+4))}
        {!offers.length && ready && <Text style={style.text}>{budget && !c.ceiling ? "أدخل ميزانيتك" : "لا يوجد بديل مناسب حالياً."}</Text>}
      </>}
    </View>
  </Sheet>;
}
const style = StyleSheet.create({
  stack:{ gap:12, padding:14 }, row:{flexDirection:"row",gap:12,alignItems:"center",justifyContent:"center",flexWrap:"wrap"},
  text:{ textAlign:"right",color:"#153d2b",fontSize:16,lineHeight:26 },
  card:{ borderRadius:22,padding:14,gap:10,backgroundColor:"#f4f8ef" },
  button:{ backgroundColor:"#145035",paddingHorizontal:16,paddingVertical:10,borderRadius:20,minHeight:48,justifyContent:"center" },
  label:{ color:"white",fontSize:16,lineHeight:25,textAlign:"center" }, unavailable:{ backgroundColor:"#546b5c" },
  input:{ fontSize:16,backgroundColor:"white",minHeight:50,textAlign:"right",borderRadius:16,paddingHorizontal:14,color:"#153d2b" },
});
