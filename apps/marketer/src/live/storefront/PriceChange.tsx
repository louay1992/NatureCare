// The price that moved between her review and her confirmation: the price she agreed to beside the new one, line by line,
// then its effect on the total and on her profit, and a new yes before anything is sent (owner, 22 December 2026,
// section 2). The rows are the kit's before-and-after line; what each role sees comes from her own quote only.
import React from "react";
import { useWindowDimensions, View } from "react-native";
import { BalanceShift, StateGlyph } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { useTextScale } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import type { PriceChange as Change, PriceRow } from "./reconfirm";

const pieces = (n: number) => (n === 1 ? "قطعة" : n === 2 ? "قطعتان" : n <= 10 ? `${n} قطع` : `${n} قطعة`);

/** The before-and-after rows alone. `money` prints what the customer pays, `profit` what is hers (hidden when she hides
 *  her amounts); `total` names who pays it. */
export function PriceChangeRows({ change, total, money = formatMoney, profit, testID = "price-change" }: {
  change: Change; total: string; money?: (n: number) => string; profit?: (n: number) => string; testID?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const stacked = width < 360 || fontScale * textScale > 1.15;
  const value = (row: PriceRow, n: number | null, none: string) => (n == null ? none : row.unit === "count" ? pieces(n) : money(n));
  const { total: t, profit: p } = change;
  return (
    <View style={{ gap: space.sm }} testID={`${testID}-rows`}>
      {change.rows.map((row) => <BalanceShift key={row.key} stacked={stacked} label={row.label} testID={`${testID}-${row.key}`}
        before={value(row, row.before, "لا يوجد")} after={value(row, row.after, "لم يعد")} />)}
      {t.after != null && t.before === t.after && <Txt kind="small" tone="soft" testID={`${testID}-total`}>{total} كما هو: {money(t.after)}</Txt>}
      {t.after != null && t.before !== t.after && <BalanceShift stacked={stacked} label={total} testID={`${testID}-total`} before={t.before == null ? "—" : money(t.before)} after={money(t.after)} />}
      {/* Her profit is said even when it did not move: it is the first thing a new price makes her ask. */}
      {p && profit && (p.before === p.after
        ? <Txt kind="small" tone="soft" testID={`${testID}-profit`}>ربحك من الطلب كما هو: {profit(p.after)}</Txt>
        : <BalanceShift stacked={stacked} label="ربحك من الطلب" testID={`${testID}-profit`} before={profit(p.before)} after={profit(p.after)} tone={p.after > p.before ? "up" : "plain"} />)}
    </View>
  );
}

/** The question itself, right above the button that sends: the send waits until she agrees. */
export function PriceChangeCard({ change, total, money = formatMoney, profit, busy, accept, note, testID = "price-change" }: {
  /** Why something left her order, in words. */
  note?: string;
  change: Change; total: string; money?: (n: number) => string; profit?: (n: number) => string; busy: boolean; accept: () => void; testID?: string;
}) {
  return (
    <Card tone="gold" style={{ gap: space.md }}>
      <View testID={testID} accessibilityLiveRegion="polite" style={{ gap: space.md }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <StateGlyph meaning="attention" size={28} />
          <Txt kind="heading" style={{ flex: 1 }} accessibilityRole="header">تغيّر السعر منذ راجعتِه</Txt>
        </View>
        <Txt kind="small">لم يُرسل الطلب. هذا ما تغيّر، ويلزم أن توافقي عليه قبل الإرسال.</Txt>
        {!!note && <Txt kind="small">{note}</Txt>}
        <PriceChangeRows change={change} total={total} money={money} profit={profit} testID={testID} />
      </View>
      <Button title="أوافق على السعر الجديد" disabled={busy} onPress={accept} />
    </Card>
  );
}
