// One reading of the same ledger on «المالية» and «أرباحي من الفريق». The
// outstanding amount is a snapshot, irrespective of the selected period.
import React, { useState } from "react";
import { View } from "react-native";
import { Clock3, Wallet } from "lucide-react-native";
import { PartsBar } from "@naturecare/ui";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import type { EarningsSplit } from "./data";
import { earningsRows, periodNet } from "./earningsView";
import { Line, money } from "./parts";

export function EarningsSummary({ split, hidden, detail = false }: {
  split: EarningsSplit; hidden: boolean; detail?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const c = usePalette();
  const corners = useCorners();
  const [mine, ...others] = earningsRows(split);
  const net = periodNet(mine);
  const mask = (value: number) => hidden ? "••••" : money(value);
  const description = (r: typeof mine) =>
    `${r.label}، متوقّع الآن لكل الفترات ${mask(r.expected)}، أُضيف خلال الفترة ${mask(r.credited)}، رُدّ خلالها ${mask(r.reversed)}`;
  return <>
    <View style={[rtlRow, { columnGap: space.sm, rowGap: space.xs, flexWrap: "wrap" }]}>
      <Wallet size={19} color={c.brand} aria-hidden />
      <Txt kind="body" style={{ fontFamily: font.bold, flexGrow: 1 }}>صافي حصتي في الفترة</Txt>
      <Txt kind="heading" numeric tone={hidden ? "ink" : net < 0 ? "danger" : "brand"} style={{ flexShrink: 1 }}>{mask(net)}</Txt>
    </View>
    <View testID={detail ? "earnings-totals-net" : "earnings-net"} accessible accessibilityLabel={description(mine)} style={{ gap: space.sm }}>
      <Line label="أُضيف إلى رصيدي" value={mask(mine.credited)} />
      <Line label="رُدّ مع المرتجعات" value={mask(mine.reversed)} tone={!hidden && mine.reversed ? "danger" : undefined} />
      <View style={{ padding: space.sm, borderRadius: corners.md, gap: space.xs, backgroundColor: c.brandSoft }}>
        <View style={[rtlRow, { flexWrap: "wrap", gap: space.xs }]}>
          <Clock3 size={17} color={c.brand} aria-hidden />
          <Txt kind="small" tone="brand" style={{ fontFamily: font.bold, flexGrow: 1 }}>متوقّع الآن · كل الفترات</Txt>
          <Txt kind="body" numeric style={{ fontFamily: font.bold, flexShrink: 1 }}>{mask(mine.expected)}</Txt>
        </View>
        <Txt kind="caption" tone="soft">بانتظار التسليم أو تحصيل مبلغ الشحن. لا يدخل في الصافي.</Txt>
      </View>
    </View>
    {others.length > 0 && <Disclosure title="توزيع حصة الإشراف" open={open} onToggle={() => setOpen(!open)}
      preview={`صافي النائبة في الفترة · ${mask(periodNet(split.deputy))}`}>
      <View style={{ gap: space.sm }}>
        {!hidden && mine.credited >= 0 && split.deputy.credited > 0 && (
          <PartsBar testID={detail ? "earnings-screen-split" : "earnings-split"} label={`أُضيف من الإشراف ${money(split.gross.credited)}`} parts={[
            { key: "me", label: "أُضيف لي", value: mine.credited, text: money(mine.credited), tone: "paid" },
            { key: "deputy", label: "أُضيف للنائبة", value: Number(split.deputy.credited), text: money(split.deputy.credited), tone: "held" },
          ]} />
        )}
        {others.map((row) => <View key={row.key} accessible accessibilityLabel={description(row)}
          testID={detail ? `earnings-totals-${row.key}` : undefined} style={{ gap: space.xs }}>
          <Txt kind="small" style={{ fontFamily: font.bold }}>{row.label}</Txt>
          <Line label="المُضاف خلال الفترة" value={mask(row.credited)} />
          <Line label="المردود خلال الفترة" value={mask(row.reversed)} />
          <Line label="متوقّع الآن · كل الفترات" value={mask(row.expected)} />
        </View>)}
      </View>
    </Disclosure>}
  </>;
}
