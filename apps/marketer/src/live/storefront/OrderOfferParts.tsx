import { RewardVoucherReceipt } from "../plus/RewardVoucherReceipt";
import type { RewardVoucherReceipt as Receipt } from "../plus/rewardVoucherModel";
// The order discount and free delivery of a basket tier in the marketer app (stage C2, server 20261207150000), built on the
// kit's OrderTiers, OrderOfferReached and OrderOfferNext:
// - CartOrderTiers: the catalogue's live tiers in the cart, before any quote.
// - OrderOfferRows: the discount and the waived delivery under the delivery fee of a quote or an order, as the server
//   returned them (the total is already net).
// - QuoteOrderOffer: on the review's quote, the tier it took («حصل الطلب على عرض …») or what still reaches the next one.
// Motion: the kit's arrivals when a new quote brings them (reduced motion respected); the reached tier plays a «success»
// haptic as it lands.
import React from "react";
import { View } from "react-native";
import { BadgePercent } from "lucide-react-native";
import { OrderOfferNext, OrderOfferReached, OrderTiers, orderOfferRows, readOrderOffer, readOrderOfferNext, type OrderTier } from "@naturecare/ui";
import { Row } from "../../design/kit";
import { useKitHaptics } from "../../design/Feedback";
import { formatMoney } from "../../design/format";

function percentIcon(size: number) {
  return function drawPercent(color: string) { return <BadgePercent size={size} color={color} strokeWidth={2} aria-hidden />; };
}

/** The live tiers in the cart: the progress comes with the review's quote. */
export function CartOrderTiers({ tiers, hideAmounts = false }: { tiers: readonly OrderTier[]; hideAmounts?: boolean }) {
  return <OrderTiers tiers={tiers} money={hideAmounts ? () => "••••" : formatMoney} voice="her" icon={percentIcon(17)} testID="cart-order-tiers"
    note="يظهر العرض الذي يبلغه الطلب في مراجعته بعد اختيار المنطقة." />;
}

/** The tier's rows under the delivery fee (nothing without one). */
export function OrderOfferRows({ source, money, testID = "order-offer-rows" }: { source: unknown; money: (n: number) => string; testID?: string }) {
  const reward = (source as { reward_voucher?: Receipt } | null)?.reward_voucher;
  if (reward) return <RewardVoucherReceipt value={reward} money={money} />;
  const rows = orderOfferRows(readOrderOffer(source));
  return <>{rows.map((row) => <View key={row.key} testID={`${testID}-${row.key}`}><Row label={row.label} value={money(-row.amount)} tone="success" /></View>)}</>;
}

/** On the review's quote: the tier it took, or what still reaches the next one. `arrive`: a new quote brought it. */
export function QuoteOrderOffer({ quote, arrive = false }: { quote: { offer?: unknown; offer_next?: unknown; discount?: number; delivery_discount?: number }; arrive?: boolean }) {
  const haptic = useKitHaptics();
  const taken = readOrderOffer(quote);
  const next = readOrderOfferNext(quote.offer_next);
  return <>
    {taken.offer && <OrderOfferReached key={taken.offer.id} offer={taken.offer} money={formatMoney} arriveOnMount={arrive} onHaptic={haptic} icon={percentIcon(18)}
      testID="quote-order-offer" />}
    {next && <OrderOfferNext key={next.id} next={next} money={formatMoney} arriveOnMount={arrive} icon={percentIcon(18)} testID="quote-order-next" />}
  </>;
}
