import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Banknote, CheckCircle2, ChevronDown, Circle, Layers, Percent, Sparkles } from "lucide-react-native";
import { ActionPressable as Press } from "../../design/ActionPressable";
import { Button, Field, Txt } from "../../design/kit";
import { usePalette, useTextScale } from "../../design/Theme";
import { formatAmount, formatMoney } from "../../design/format";
import { font, radius } from "../../design/tokens";
import type { Product } from "../model";
import { rtlRow, Sheet } from "./controls";
import { fold } from "./catalogue";
import { quoteUnit, tierAt, tierLabel, type Choice, type Method, type PlanBook, type LocalPlan } from "./galleryPlans";
import { valueLabel } from "./PricingCard";

export const headings = {help:"ساعدني في التسعير", manual:"شرائح السعر", templates:"قوالبي", audit:"مراجعة أسعاري"};
export const methods = {percent:"شرائح مئوية", amount:"شرائح مبلغ ثابت"};
export const bold = {fontFamily:font.bold} as const;
export const wrap = [rtlRow,{gap:6,flexWrap:"wrap" as const}];

export function MethodSwitch({ method, change }: { method: Method; change:(next:Method)=>void }) {
  const c = usePalette();
  return <View style={[rtlRow,{backgroundColor:c.ivory,padding:3,borderRadius:radius.md,alignItems:"stretch"}]}>
    {(["percent","amount"] as const).map(k=>{
      const active=k===method;
      const Icon=k==="percent"?Percent:Banknote;
      return <Press key={k} accessibilityRole="radio" accessibilityState={{checked:active}} testID={"method-"+k}
        onPress={()=>change(k)} style={[rtlRow,{flex:1,minHeight:46,justifyContent:"center",paddingHorizontal:4,
          borderRadius:radius.md,backgroundColor:active?c.surface:undefined,borderWidth:1,borderColor:active?c.fieldLine:"transparent",gap:5}]}>
        <Icon size={18} color={active?c.brand:c.inkSoft} />
        <Txt kind="small" style={[bold,{textAlign:"center",flexShrink:1}]} tone={active?"brand":"soft"}>{methods[k]}</Txt>
      </Press>;
    })}
  </View>;
}

export function PlanOptions({ choice, book, slot, choose, example, width, hidden, compact, pick }: {
  choice:Choice; book:PlanBook; slot:number; choose:(id:number)=>void; example?:Product; width:number;
  hidden:boolean; compact?:boolean; pick:()=>void;
}) {
  const c = usePalette();
  const scale = useTextScale();
  const plans = book[choice.method];
  const values = plans.map(plan => !hidden && example ? formatAmount(quoteUnit(example,{method:choice.method,plan}).amount) : "");
  const stacked = width<345 || scale>1.1 || plans.some((p,i)=>p.name.length>10 || values[i].length>7);
  return <>
    {!compact && (example ? <Press testID="comparison-product" accessibilityRole="button" onPress={pick}
      style={[rtlRow,{minHeight:44,justifyContent:"space-between",gap:6,flexWrap:"wrap"}]}>
      <View style={[rtlRow,{gap:4,flexShrink:1}]}>
        <Txt kind="small" tone="soft">ربحكِ على</Txt><Txt kind="small" tone="brand" style={[bold,{flexShrink:1}]} numberOfLines={2}>{example.name}</Txt>
        <ChevronDown size={16} color={c.brand} />
      </View>
      {!hidden && <Txt kind="caption" tone="soft">سعر الشركة <Txt kind="small" style={bold}>{formatAmount(example.price)}</Txt></Txt>}
    </Press>: <Txt kind="small" tone="soft">اختاري منتجاً قابلاً للتعديل لمقارنة الربح.</Txt>)}
    <View style={[!stacked && rtlRow,{gap:6,alignItems:"stretch"}]}>
      {plans.map((p,i)=>{
        const active=slot===i;
        const Mark=active?CheckCircle2:Circle;
        return <Press key={i} testID={"pricing-plan-"+i} onPress={()=>choose(i)}
          accessibilityRole="radio" accessibilityState={{checked:active}}
          style={[stacked && rtlRow,{flex:stacked?undefined:1,minHeight:compact||stacked?46:68,padding:5,
            justifyContent:stacked?"space-between":"center",alignItems:"center",gap:3,borderWidth:1,
            borderColor:active?c.brand:c.lineStrong,backgroundColor:active?c.brand:c.surface,borderRadius:radius.md}]}>
          <View style={[rtlRow,{gap:4,flexShrink:1}]}>
            <Mark size={15} color={active?c.onBrand:c.fieldLine} />
            <Txt kind="small" tone={active?"onBrand":"ink"} style={[bold,{flexShrink:1,textAlign:"center"}]}>{p.name}</Txt>
          </View>
          {!!values[i] && !compact && <Txt tone={active?"onBrand":"ink"} style={[bold,{fontSize:19}]}>{values[i]} <Txt kind="caption" tone={active?"onBrand":"soft"}>ل.س</Txt></Txt>}
        </Press>;
      })}
    </View>
    {!compact && <Txt kind="caption" tone="soft" style={{textAlign:"center",marginTop:4}}>
      {choice.method==="percent"?"نسبة ربح كل قطعة تتغيّر حسب سعر الشركة.":"لكل شريحة مبلغ ربح ثابت يُضاف لكل قطعة."}</Txt>}
  </>;
}

export function PanelTitle({help, open, text}: {help:boolean;open:()=>void;text:string}) {
  const Icon=help?Sparkles:Layers;
  const c=usePalette();
  return <View style={[wrap,{justifyContent:"space-between"}]}>
    <View style={[rtlRow,{gap:5}]}><Icon color={c.goldInk} size={21} /><Txt kind="heading">{text}</Txt></View>
    <Press accessibilityRole="button" onPress={open} testID="view-tiers" style={[rtlRow,{minHeight:44,gap:4}]}>
      <Layers size={16} color={c.brand} /><Txt kind="small" tone="brand" style={bold}>عرض الشرائح</Txt>
    </Press>
  </View>;
}

export function ComparePicker({ items, choose, close }: {items:Product[]; choose:(id:string)=>void;close:()=>void}) {
  const [query,find]=useState("");
  const [page,move]=useState(0);
  const results=useMemo(()=>{ const q=fold(query);return q?items.filter(p=>fold(p.name).includes(q)):items; },[items,query]);
  return <Sheet title="منتج المقارنة" onClose={close}>
    <Txt kind="small">قارني ربح قطعة واحدة. لن يتغيّر تحديدكِ.</Txt>
    <Field label="بحث في منتجات المقارنة" value={query} onChangeText={s=>{find(s);move(0);}} />
    {results.slice(page*8,page*8+8).map(p=><Button variant="secondary" key={p.id} title={p.name+" · "+formatMoney(p.price)} onPress={()=>choose(p.id)}/>)}
    {!results.length && <Txt>لا توجد نتائج</Txt>}
    {results.length>8 && <View style={wrap}>
      <Button title="السابق" variant="ghost" disabled={!page} onPress={()=>move(page-1)} />
      <Button title="التالي" variant="ghost" disabled={page*8+8>=results.length} onPress={()=>move(page+1)} />
    </View>}
  </Sheet>;
}

export function TierList({ choice, tier, edit, copy, close, save, example }: {
  choice:Choice; tier?:number; edit?:(index:number)=>void; copy:()=>void; close:()=>void; save:()=>void; example?:Product;
}) {
  const c=usePalette();
  const {plan}=choice;
  const highlight=tier??(example?tierAt(plan,example.price):-1);
  return <Sheet title={"شرائح "+plan.name} onClose={close} footer={<View style={wrap}>
    {!edit && <Button small title="تعديل نسخة خاصة" onPress={copy}/>}
    <Button small title="حفظ كقالب" variant="secondary" onPress={save} />
  </View>}>
    <Txt>{methods[choice.method]} · سعر الشركة للقطعة بالليرة السورية</Txt>
    <Txt kind="small" tone="soft">{edit?"اختاري شريحة لتعديل ربحها.":"تشمل كل شريحة حدّها الأعلى. تبدأ التالية فوقه مباشرة."}</Txt>
    {!!example && <Txt tone="brand">{example.name} · {formatMoney(example.price)}</Txt>}
    {plan.values.map((value,i)=>{
      const active=highlight===i;
      return <Press key={i} disabled={!edit} accessibilityRole={edit?"button":undefined} onPress={()=>edit?.(i)}
        style={[wrap,{backgroundColor:active?c.brandSoft:c.surface,borderRadius:radius.md,padding:9,minHeight:48,justifyContent:"space-between"}]}>
        <Txt style={active && bold} tone={active?"brand":"ink"}>{active?"✓ ":""}{tierLabel(plan,i)}</Txt>
        <Txt tone="brand" style={bold}>{valueLabel(choice,value)}</Txt>
      </Press>;
    })}
  </Sheet>;
}

export function Templates({ items, current, choose, remove }: {
  items?:LocalPlan[]; current?:LocalPlan; choose:(t:LocalPlan)=>void; remove:(t:LocalPlan)=>void;
}) {
  const [confirm,ask]=useState<string>();
  const c=usePalette();
  return <View style={{gap:6}}>
    <Txt kind="heading">قوالبي</Txt>
    <Txt kind="small" tone="soft">شرائح محفوظة على هذا الجهاز. اختاري القالب ثم راجعي المنتجات.</Txt>
    {items?.map(t=><View key={t.name} style={{backgroundColor:c.ivory,borderRadius:radius.md,padding:8}}>
      <Txt style={bold}>{t.name} · {methods[t.method]}</Txt>
      <View style={wrap}>
        <Button small variant="secondary" title={current===t?"مُختار":"استخدام القالب"} onPress={()=>choose(t)} />
        <Button small variant="ghost" title={confirm===t.name?"تأكيد الحذف":"حذف"} onPress={()=>{
          if(confirm===t.name){remove(t);ask(undefined);}else ask(t.name);
        }}/>
        {confirm===t.name && <Button small variant="ghost" title="إلغاء" onPress={()=>ask(undefined)}/>}
      </View>
    </View>)}
    {!items?.length && <Txt kind="small">{items?"احفظِي أول قالب من «عرض الشرائح» في ساعدني أو شرائح السعر.":"جارٍ فتح القوالب…"}</Txt>}
  </View>;
}
