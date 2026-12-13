import { wheelSaleBonus } from "./wheelStock";
import React from "react";
import { View } from "react-native";
import { Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import type { RewardVoucherReceipt as Receipt } from "./rewardVoucherModel";
export function RewardVoucherReceipt({ value, money }: { value?: Receipt | null; money: (n: number) => string }) {
 if (!value) return null;
 // Funded from the supervisor's balance, not the company's: its own words, apart from the Plus prize vouchers.
 if (value.source === "supervisor") return <View style={{ gap: space.xs }} testID="supervisor-voucher-receipt">
  <Txt kind="small" tone="brand">{`قسيمة من مشرفتكِ${value.supervisor ? " " + value.supervisor : ""}`}</Txt>
  <Txt kind="caption" tone="soft">على ثمن المنتجات {money(value.basis)}، بتمويل من رصيد المشرفة. الأرباح محسوبة قبل الخصم.</Txt>
  {value.discount > 0 && <Row label="خصم قسيمة المشرفة" value={money(-value.discount)} tone="success" />}
 </View>;
 const bonus = wheelSaleBonus(value);
 if (value.kind === "product_delivery") return <View style={{ gap: space.xs }} testID="reward-voucher-receipt">
  <Txt kind="small" tone="brand">{bonus ? "بيع من مخزون القرص" : "هدية من مخزون القرص"}</Txt>
  {bonus > 0 && <Row label="ربح القرص الإضافي عند التسليم" value={money(bonus)} tone="success" />}
  <Txt kind="caption" tone="soft">{bonus ? "تدفع الشركة الربح الإضافي دون رفع مبلغ التحصيل." : "قطعة الهدية دون ربح أو تحصيل. تبقى أجرة الطلب كالمعتاد."}</Txt>
 </View>;
 return <View style={{ gap: space.xs }} testID="reward-voucher-receipt">
  <Txt kind="small" tone="brand">قسيمة جائزة من NatureCare</Txt>
  <Txt kind="caption" tone="soft">أساس المنتجات دون الربح والتوصيل: {money(value.basis)}. التمويل من الشركة.</Txt>
  {value.discount > 0 && <Row label="خصم جائزة NatureCare" value={money(-value.discount)} tone="success" />}
  {value.delivery_discount > 0 && <Row label="توصيل مجاني بجائزة NatureCare" value={money(-value.delivery_discount)} tone="success" />}
 </View>;
}
