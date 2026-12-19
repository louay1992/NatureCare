import React, { memo, useState } from "react";
import { View } from "react-native";
import { CheckCircle2, ChevronLeft, ChevronDown, Circle, Package } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Button, Txt } from "../../design/kit";
import { usePalette, useTextScale } from "../../design/Theme";
import { formatAmount, formatMoney } from "../../design/format";
import { font, radius } from "../../design/tokens";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import { cents } from "../model";
import { rtlRow } from "./controls";
import { cardImage } from "./productsHome";
import { quoteUnit, tierLabel, type Choice, type PriceRow } from "./galleryPlans";
import { reasons } from "./PricingReview";
import { usePriceRules } from "./PriceAdvice";
import { grades, assess } from "./priceGuidance";

export function valueLabel(choice: Choice, value: number) {
  return choice.method === "amount" ? formatMoney(value) : formatAmount(value)+"٪";
}

function Equation({ base, gain, narrow, hidden }: { base:number; gain:number; narrow:boolean; hidden:boolean }) {
  const c = usePalette();
  const values = [base, gain, cents(base+gain)].map(v => hidden ? "•••" : formatAmount(v));
  const stacked = narrow || values.some(v => v.length > 7);
  return <View style={[!stacked && rtlRow,{borderTopColor:c.line,borderTopWidth:1,paddingTop:6,gap:2}]}>
    {["سعر الشركة","ربحكِ","سعر الزبون"].map((label,i) =>
      <React.Fragment key={i}>
        {!!i && !stacked && <Txt tone="soft">{i === 1 ? "+" : "="}</Txt>}
        <View style={[stacked ? [rtlRow,{justifyContent:"space-between",flexWrap:"wrap"}] : {flex:1,alignItems:"center"},
          {borderRadius:9,backgroundColor:i === 1 ? c.successSoft : undefined, paddingHorizontal:stacked?5:0}]}>
          <Txt kind="caption" tone={i ? "brand" : "soft"} style={{fontFamily:i ? font.bold : font.regular}}>{stacked && i ? (i===1?"+ ":"= ") : ""}{label}</Txt>
          <Txt numeric tone={i ? "brand" : "ink"} style={{fontSize:17,fontFamily:font.bold}}>{values[i]}</Txt>
        </View>
      </React.Fragment>)}
  </View>;
}

export const PricingCard = memo(function PricingCard({ row, choice, previous, hidden, grid, width, focus, selecting,
  selected, replace, toggle, compare }: {
  row:PriceRow; choice?:Choice; previous?:Choice; hidden:boolean; grid:boolean; width:number; focus:boolean;
  selecting:boolean; selected:boolean; replace:(id:string)=>void; toggle:(id:string)=>void; compare?:(id:string)=>void;
}) {
  const c = usePalette();
  const scale = useTextScale();
  const [open, expand] = useState(false);
  const { product:p, quote:q, reason } = row;
  const uri = cardImage(p);
  const amount = q?.amount ?? (reason === "locked" ? row.previous : null);
  const delta = previous && q ? cents(q.amount - quoteUnit(p,previous).amount) : undefined;
  const warning = assess(usePriceRules(),p,q?.amount);
  const mark = selecting && selected;
  const Arrow = selecting ? (selected ? CheckCircle2 : Circle) : open ? ChevronDown : ChevronLeft;
  const small = grid || width < 355 || scale > 1.1;
  const equation = amount != null && <Equation base={p.price} gain={amount} narrow={grid || scale>1.1} hidden={hidden} />;
  return <View style={{width:grid?(width-34)/2:undefined,marginBottom:10,borderRadius:radius.lg,borderWidth:1,
    backgroundColor:c.surface,borderColor:mark?c.brand:c.line,overflow:"hidden"}}>
    <ActionPressable testID={"pricing-card-"+p.id} accessibilityRole={selecting?"checkbox":"button"}
      accessibilityState={selecting?{checked:selected}:{expanded:open}}
      onPress={() => selecting?toggle(p.id):expand(!open)}
      style={({pressed})=>({padding:10,gap:6,opacity:pressed?0.78:1})}>
      <View style={[!grid && rtlRow,{gap:10,alignItems:"stretch"}]}>
        <View style={{backgroundColor:c.ivory,width:grid?undefined:small?58:82,alignItems:"center",justifyContent:"center",
          borderRadius:radius.md,minHeight:grid?100:small?65:92}}>
          {uri ? <CatalogueImage source={uri} resolution="thumb" contentFit="contain" recyclingKey={uri}
            cachePolicy="memory-disk" style={{width:"92%",height:grid?98:small?60:89}} /> : <Package size={32} color={c.inkSoft} />}
        </View>
        <View style={{flex:grid?undefined:1,gap:5,justifyContent:"center"}}>
          <View style={[rtlRow,{gap:4}]}>
            <Txt style={{flex:1,fontFamily:font.bold}} numberOfLines={open?undefined:2}>{p.name}</Txt>
            <Arrow size={19} color={mark?c.brand:c.inkSoft} />
          </View>
          {choice && q && !hidden && <View style={[rtlRow,{gap:5,flexWrap:"wrap"}]}>
            <Txt kind="caption" tone="brand" style={{fontFamily:font.bold,backgroundColor:c.brandSoft,paddingHorizontal:6,borderRadius:7}}>
              {valueLabel(choice,q.rate)}</Txt>
            <Txt kind="caption" tone="soft">شريحة {tierLabel(choice.plan,q.index)}</Txt>
          </View>}
          {reason && <Txt kind="small" tone={reason==="locked"?"gold":"soft"}>{reasons[reason]}</Txt>}
          {!small && equation}
        </View>
      </View>
      {small && equation}
      {amount == null && !hidden && <Txt kind="small" tone="soft">سعر الشركة {formatMoney(p.price)}</Txt>}
      {!hidden && delta != null && <Txt kind="caption" tone="soft">
        {delta ? (delta>0?"زاد السعر ":"انخفض السعر ")+formatMoney(Math.abs(delta))+" عن المعاينة السابقة":"السعر مطابق للمعاينة السابقة"}</Txt>}
      {!hidden && q?.capped && <Txt kind="small" tone="warning">المطلوب {formatMoney(q.requested)} · طُبّق سقف المنتج</Txt>}
      {!hidden && warning && warning.grade!=="normal" && <Txt kind="small" tone={warning.grade==="high"?"warning":"danger"}>
        {grades[warning.grade]} · {warning.rate}٪</Txt>}
    </ActionPressable>
    {open && !hidden && !selecting && <View style={{padding:10,paddingTop:0,gap:5}}>
      {q && choice && <Txt kind="small">سعر القطعة {formatMoney(p.price)} ضمن شريحة {tierLabel(choice.plan,q.index)} ل.س.
        {choice.method==="percent"?" نسبة الربح ":" ربح كل قطعة "}{valueLabel(choice,q.rate)}.</Txt>}
      {row.previous != null && <Txt kind="small">ربحكِ المحفوظ {formatMoney(row.previous)}</Txt>}
      {row.previous != null && (reason==="locked" || q) && <Button small variant="secondary"
        title={reason==="locked"?"استبدال ربح هذه القطعة":"حماية الربح المحفوظ"} onPress={() => replace(p.id)} />}
      {compare && q && <Button small variant="ghost" disabled={focus} title={focus?"منتج المقارنة":"قارني الخطط على هذا المنتج"} onPress={() => compare(p.id)} />}
    </View>}
  </View>;
});
