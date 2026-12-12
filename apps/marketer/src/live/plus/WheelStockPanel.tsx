import React from "react";
import { View } from "react-native";
import { Gift, ShoppingBag, Truck } from "lucide-react-native";
import { Badge, Button, Card, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { formatQty } from "../../design/format";
import { programmeDate } from "../storefront/pointsHistory";
import { rtlRow } from "../storefront/controls";
import type { RewardVoucherProps } from "./RewardVouchers";
import { WheelPrizeArt } from "./WheelPrizeArt";
import { available, type WheelStock } from "./wheelStock";

type Props = RewardVoucherProps & {
  now: number; stock: WheelStock[]; money: (amount: number) => string; claim: (voucher: WheelStock) => void;
};

export function WheelStockPanel({ stock, channel, selected, disabled, now, money, claim, onWheelSale, onSelect }: Props) {
  if (!stock.length) return null;
  const units = stock.reduce((n, row) => n + (available(row, now) ? row.terms.units : 0), 0);
  return <View style={{ gap: space.sm }} testID="wheel-product-stock">
    <View style={{ ...rtlRow, alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
      <WheelPrizeArt prize={{ kind: "product_delivery" }} size={46} />
      <View style={{ flex: 1, minWidth: 140 }}>
        <Txt kind="heading">مخزون منتجات القرص</Txt>
        <Txt kind="small" tone="brand">القطع المتاحة الآن · {formatQty(units)}</Txt>
      </View>
    </View>
    {stock.map(v => {
      const active = available(v, now);
      const sale = v.id + ":sale", gift = v.id + ":gift";
      const using = selected === sale || selected === gift;
      const { units, product_id, sale_profit } = v.terms;
      return <Card key={v.id} tone={using ? "gold" : "plain"} style={{ gap: space.sm }}>
        <Txt kind="heading">{v.product_name ?? "منتج الجائزة"} × {formatQty(units)}</Txt>
        <Badge tone={active ? "success" : "neutral"} title={active ? "متاحة" : v.claim_id ? "طلب استلام مسجّل" : v.order_id ? "مستخدمة في طلب" : "منتهية"} />
        <Txt kind="small" tone="soft">{active ? "استخدميها قبل" : "نهاية المهلة"} {programmeDate(v.expires_at)} بتوقيت دمشق</Txt>
        {active && <>
          <Txt kind="small" tone="success">ربح إضافي عند البيع · {money(sale_profit)} للقطعة</Txt>
          <Txt kind="caption" tone="soft">اختيار واحد لكامل الكمية. يُضاف ربح البيع عند التسليم ويُعكس عند المرتجع. لا يجتمع المنتج مع العروض.</Txt>
          {channel === "customer" && onSelect ? <>
            <Txt kind="caption">البيع بسعر السلة. الهدية تُضاف مجاناً فوق المشتريات. تبقى أجرة الطلب كالمعتاد.</Txt>
            {onWheelSale && <Button testID="wheel-stock-sell" icon={ShoppingBag} title={selected === sale ? "تم اختيار البيع" : "بيعي المنتج مع الطلب"} disabled={disabled || selected === sale}
              onPress={() => onWheelSale({ product_id, qty: units, profit: 0 }, sale)} />}
            <Button testID="wheel-stock-gift" icon={Gift} title={selected === gift ? "تم اختيار الهدية" : "أضيفي هدية للزبونة"} variant="secondary"
              disabled={disabled || selected === gift} onPress={() => onSelect(gift)} />
            {using && <Button variant="ghost" title="إلغاء الاختيار وإبقاء المشتريات" disabled={disabled} onPress={() => onSelect(null)} />}
          </> : <>
            <Txt kind="small">للبيع أو الإهداء افتحي «استخدام قسيمة جائزة» في طلب الزبونة. للاستلام مباشرةً، المنتج والتوصيل مجاناً.</Txt>
            <Button testID="wheel-stock-claim" title="اطلبي استلام الجائزة" icon={Truck} disabled={disabled} onPress={() => claim(v)} />
          </>}
        </>}
        {!!v.claim_id && <Txt kind="small" tone="brand">تابعي طلب الاستلام في «استبدالاتي».</Txt>}
      </Card>;
    })}
  </View>;
}
