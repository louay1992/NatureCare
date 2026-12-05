// What came back from a delivered order by partial returns, as the marketer sees it. The order stays delivered: only the
// returned pieces left it, with their share of her profit and points. Built from the shared kit (@naturecare/ui): the
// list tag is a MeaningBadge, the pieces a PartsBar, the receipts an EventTimeline and her profit a Waterfall.
import React from "react";
import { View } from "react-native";
import Animated, { FadeIn, FadeInDown, ReduceMotion } from "react-native-reanimated";
import { RotateCcw } from "lucide-react-native";
import { EventTimeline, MeaningBadge, PartsBar, Waterfall } from "@naturecare/ui";
import { Card, Row, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatDate, formatMoney, formatQty } from "../../design/format";
import { orderProfit, type Order } from "../model";
import { deliveredProfit, orderReturns } from "./orderHistory";
import { rtlRow } from "./controls";

const pieceWord = (n: number) => `${formatQty(n)} ${n === 1 ? "قطعة" : "قطع"}`;
export const pointWord = (n: number) => `${formatQty(n)} ${n === 1 ? "نقطة" : "نقاط"}`;
// «−11,000 ل.س» with a left-to-right mark first, so the sign stays before the digits (as the captain's finance screen).
export const minus = (text: string) => "\u200e−" + text;

export const returnTagLabel = (order: Order) => {
  const back = orderReturns(order);
  return back && order.status === "delivered" ? `مرتجع جزئي · ${pieceWord(back.pieces)}` : "";
};

/** In the orders list: the order is still delivered, and some of its pieces came back. */
export function OrderReturnTag({ order }: { order: Order }) {
  const label = returnTagLabel(order);
  if (!label) return null;
  return (
    <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={[rtlRow, { gap: space.xs }]}>
      <MeaningBadge label={label} meaning="attention" icon testID={"order-return-tag-" + order.id} />
    </Animated.View>
  );
}

/** In the order: what stayed with the customer, what came back, and each return receipt, newest first. */
export function OrderReturnsCard({ order, hideAmounts }: { order: Order; hideAmounts: boolean }) {
  const color = usePalette();
  const back = orderReturns(order);
  if (!back) return null;
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const full = order.status === "returned";
  const receipts = [...back.receipts].reverse();
  return (
    <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)}>
      <Card style={{ gap: space.md }}>
        <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]} testID="order-returns-card">
          <RotateCcw size={20} color={color.warning} />
          <Txt kind="heading" style={{ flex: 1 }}>{full ? "عاد الطلب كاملاً" : "قطع عادت من الطلب"}</Txt>
          <MeaningBadge label={pieceWord(back.pieces)} meaning="attention" />
        </View>
        <Txt kind="small" tone="soft">
          {full ? "عادت كل القطع على دفعات، فعُكست حصتها كلها من ربحك ونقاطك."
            : "بقي الطلب مسلّماً. عُكست حصة القطع المرتجعة فقط من ربحك ونقاطك، وبقي ربح القطع التي احتفظ بها الزبون."}
        </Txt>
        <PartsBar testID="order-returns-parts" label={`قطع الطلب ${pieceWord(back.kept + back.pieces)}`} parts={[
          { key: "kept", label: "بقيت مع الزبون", value: back.kept, text: pieceWord(back.kept), tone: "paid" },
          { key: "back", label: "عادت", value: back.pieces, text: pieceWord(back.pieces), tone: "returned" },
        ]} />
        <Row label="قيمة القطع المعادة للزبون" value={hide(back.value)} />
        {receipts.length > 0 && <View style={{ gap: space.sm }}>
          <Txt kind="small" tone="soft">{receipts.length === 1 ? "إيصال المرتجع" : `إيصالات المرتجع (${formatQty(receipts.length)})`}</Txt>
          <EventTimeline testID="order-returns-receipts" items={receipts.map((r) => ({
            key: r.id,
            title: `مرتجع ${pieceWord(Number(r.pieces))}`,
            meta: formatDate(r.at),
            note: [
              r.items.map((i) => `${i.name} × ${formatQty(Number(i.qty))}`).join("، "),
              `عُكس من ربحك ${hideAmounts ? "••••" : formatMoney(Number(r.profit))}`,
              Number(r.points) > 0 ? `ومن نقاطك ${pointWord(Number(r.points))}` : "",
            ].filter(Boolean).join(" · "),
            meaning: "attention" as const,
          }))} />
        </View>}
      </Card>
    </Animated.View>
  );
}

/** Her profit after the returns: what the order recorded, the returned pieces' share, and what she keeps. */
export function ReturnedProfit({ order, hideAmounts }: { order: Order; hideAmounts: boolean }) {
  const back = orderReturns(order);
  if (!back || order.status !== "delivered") return null;
  const recorded = orderProfit(order).profit, kept = deliveredProfit(order);
  // Hidden amounts hide the bars too: their lengths would tell the proportions.
  if (hideAmounts) return <>
    <Row label="ربح البنود قبل المرتجع" value="••••" tone="soft" />
    <Row label="حصة القطع المرتجعة" value="••••" tone="danger" />
  </>;
  return <Waterfall testID="order-returns-profit" steps={[
    { key: "recorded", label: "ربح البنود قبل المرتجع", value: recorded, text: formatMoney(recorded), kind: "start" },
    { key: "back", label: "حصة القطع المرتجعة", value: back.profit, text: minus(formatMoney(back.profit)), kind: "minus" },
    { key: "kept", label: "ربحك بعد المرتجع", value: kept, text: formatMoney(kept), kind: "total" },
  ]} />;
}
