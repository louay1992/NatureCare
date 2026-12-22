// The order discount and free delivery of a basket tier, drawn the same way in both apps (stage C2, server
// 20261207150000; pure rules in ./orderOffer):
// - OrderTiers: before any quote (the cart), the live tiers of the customer channel: each benefit («خصم 10% + توصيل
//   مجاني») with its threshold in console prices, and the rule that offer products do not count.
// - OrderOfferReached: on a quote or an order that took a tier: what the customer gets («حصل الطلب على عرض «…»: خصم 10%
//   + توصيل مجاني»). The amounts themselves are the app's own rows under the delivery fee (orderOfferRows).
// - OrderOfferNext: on a quote that can still reach a tier: «بقي 100 للحصول على خصم 10% + توصيل مجاني», a bar of the
//   counted value toward it and the counted value in console prices. Amounts are never worked out here.
//
// Motion map (values from ./motion; opacity and transform on the native driver, the bar's width through GoalBar):
//   - OrderOfferReached arriving with a quote (`arriveOnMount`): fades in (280ms, ease.out) while it settles from 0.96 to
//     1 (ease.pop), a small «you got it» moment; the app plays a «success» haptic through onHaptic as it lands.
//   - OrderOfferNext arriving with a quote: fades in and rises 8px (280ms, ease.out); its bar glides to the counted share
//     (GoalBar). A later quote glides the bar from where it stands; the words change in place (announced, polite).
//   - OrderTiers never moves on its own.
// Reduced motion: drawn in place, no scale or rise; the haptic and the announced words remain.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { landRun } from "./readableFade";
import { GoalBar } from "./GoalBar";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import { orderOfferBenefit, orderOfferNextText, orderOfferNote, orderTierText, type OrderOffer, type OrderOfferNext as NextStep, type OrderTier } from "./orderOffer";

/** The live tiers in the cart: no quote yet, so the progress waits for the review. */
export function OrderTiers({ tiers, money, title = "عرض السلة", note, voice = "her", icon, testID, style }: {
  tiers: readonly OrderTier[]; money: (n: number) => string; title?: string;
  /** Where the progress will show, in the app's words. */
  note?: string;
  voice?: "her" | "him";
  icon?: (color: string) => ReactNode;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  if (!tiers.length) return null;
  return (
    <View testID={testID ?? "order-tiers"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.success, 0.45),
      backgroundColor: withAlpha(theme.success, 0.06), padding: theme.density === "compact" ? 10 : 12, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 6 }}>
        {icon?.(theme.success)}
        <T size={14} bold color={theme.success} style={{ flex: 1 }} accessibilityRole="header">{title}</T>
      </View>
      {tiers.slice(0, 3).map((tier) => (
        <View key={tier.id} accessible accessibilityRole="text" accessibilityLabel={`${orderOfferBenefit(tier, money)}، ${orderTierText(tier, money)}`}
          testID={`order-tier-${tier.id}`} style={{ gap: 2 }}>
          <T size={13.5} bold numberOfLines={2}>{orderOfferBenefit(tier, money)}</T>
          <T size={12} color={theme.inkSoft}>{orderTierText(tier, money)}</T>
        </View>
      ))}
      <T size={12} color={theme.inkSoft}>{[orderOfferNote(voice), note].filter(Boolean).join(" ")}</T>
    </View>
  );
}

function useArrival(arriveOnMount: boolean, onLand?: () => void) {
  const reduced = useReduceMotion();
  const shown = useRef(new Animated.Value(arriveOnMount && !reduced ? 0 : 1)).current;
  useEffect(() => {
    if (!arriveOnMount) return;
    if (reduced) { shown.setValue(1); onLand?.(); return; }
    const run = Animated.timing(shown, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => { shown.setValue(1); onLand?.(); }, duration.enter);
    // Once, when the quote that brought it mounts the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { shown, reduced };
}

/** The tier a quote or an order took, and what it gives. `arriveOnMount`: a new quote brought it. */
export function OrderOfferReached({ offer, money, arriveOnMount = false, onHaptic, icon, testID, style }: {
  offer: OrderOffer; money: (n: number) => string; arriveOnMount?: boolean; onHaptic?: HapticHandler;
  icon?: (color: string) => ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const { shown, reduced } = useArrival(arriveOnMount, () => onHaptic?.("success"));
  const words = `حصل الطلب على عرض «${offer.title}»: ${orderOfferBenefit(offer, money)}`;
  const scale = reduced ? 1 : shown.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });
  return (
    <Animated.View testID={testID ?? "order-offer-reached"} accessible accessibilityRole="text" accessibilityLabel={words} accessibilityLiveRegion="polite"
      style={[{ ...rtlRow, gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: theme.radius.sm, backgroundColor: theme.successSoft,
        opacity: shown, transform: [{ scale }] }, style]}>
      {icon?.(theme.success)}
      <T size={13} bold color={theme.success} style={{ flex: 1, minWidth: 0 }}>{words}</T>
    </Animated.View>
  );
}

/** What still reaches the next tier on a quote. `arriveOnMount`: a new quote brought it. */
export function OrderOfferNext({ next, money, arriveOnMount = false, icon, testID, style }: {
  next: NextStep; money: (n: number) => string; arriveOnMount?: boolean;
  icon?: (color: string) => ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const { shown, reduced } = useArrival(arriveOnMount);
  const counted = Math.max(next.min_total - next.missing, 0);
  const share = next.min_total > 0 ? Math.min(counted / next.min_total, 1) : 0;
  const words = orderOfferNextText(next, money);
  const rise = reduced ? 0 : shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return (
    <Animated.View testID={testID ?? "order-offer-next"} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderStyle: "dashed",
      borderColor: withAlpha(theme.success, 0.55), backgroundColor: withAlpha(theme.success, 0.05), padding: theme.density === "compact" ? 10 : 12, gap: 8,
      opacity: shown, transform: [{ translateY: rise }] }, style]}>
      <View style={{ ...rtlRow, gap: 8 }} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
        accessibilityLabel={`${words}، ${money(counted)} من ${money(next.min_total)} بأسعار اللوحة`}>
        {icon?.(theme.success)}
        <T size={13.5} bold color={theme.success} style={{ flex: 1, minWidth: 0 }}>{words}</T>
      </View>
      <GoalBar confirmed={share} marks={[]} height={8} label={`${money(counted)} من ${money(next.min_total)} بأسعار اللوحة`} />
      <T size={12} color={theme.inkSoft}>{`${money(counted)} من ${money(next.min_total)} بأسعار اللوحة · منتجات العروض الأخرى لا تُحسب`}</T>
    </Animated.View>
  );
}
