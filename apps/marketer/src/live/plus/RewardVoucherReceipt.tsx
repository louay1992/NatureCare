import React from "react";
import { View } from "react-native";
import { Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import type { RewardVoucherReceipt as Receipt } from "./rewardVoucherModel";
export function RewardVoucherReceipt({ value, money }: { value?: Receipt | null; money: (n: number) => string }) {
 if (!value) return null;
 return <View style={{ gap: space.xs }} testID="reward-voucher-receipt">
  <Txt kind="small" tone="brand">قسيمة جائزة من NatureCare</Txt>
  <Txt kind="caption" tone="soft">أساس المنتجات دون الربح والتوصيل: {money(value.basis)}. التمويل من الشركة.</Txt>
  {value.discount > 0 && <Row label="خصم جائزة NatureCare" value={money(-value.discount)} tone="success" />}
  {value.delivery_discount > 0 && <Row label="توصيل مجاني بجائزة NatureCare" value={money(-value.delivery_discount)} tone="success" />}
 </View>;
}
