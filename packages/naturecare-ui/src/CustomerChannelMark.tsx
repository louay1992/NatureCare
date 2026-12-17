// «من تطبيق الزبون» (server 20261216140000: orders.entry_channel = 'customer'): the customer confirmed this order herself
// from the NatureCare store. Three forms, one look, in the information colours of the app's theme:
//   - "chip" on a roomy order card: a small bag and «من تطبيق الزبون».
//   - "icon" beside the name on compact and dense cards: the bag alone in a 24 box, its words read by screen readers.
//   - "notice" in the order: the larger bag, the words, and why it matters (the address and phone are the customer's).
// The bag is drawn from views (a body and its handle), not an emoji or an icon font, so it looks the same on every phone.
//
// Motion map: when the mark appears, the bag rises 3 points into place and fades in, 280ms (duration.enter, ease.out),
// once, on the native driver (transform and opacity only); play false waits until the card is on screen. Reduced motion:
// the bag is in place from the start. Nothing loops: where an order came from is a fact, not a wait.
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { duration, ease, native } from "./motion";
import { meaningColors, useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { CUSTOMER_CHANNEL, CUSTOMER_CHANNEL_HINT } from "./channel";

function Bag({ size, ink, paper, play }: { size: number; ink: string; paper: string; play: boolean }) {
  const reduced = useReduceMotion();
  const shown = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || !play) { shown.setValue(1); return; }
    shown.setValue(0);
    const run = Animated.timing(shown, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [reduced, play, shown]);
  const line = size >= 24 ? 2 : 1.5, body = Math.round(size * 0.62), handle = Math.round(size * 0.36);
  return (
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, alignItems: "center", justifyContent: "flex-end", opacity: shown,
        transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [3, 0] }) }] }}>
      <View style={{ width: handle, height: handle * 0.8, marginBottom: -line, borderWidth: line, borderBottomWidth: 0, borderColor: ink,
        borderTopLeftRadius: handle, borderTopRightRadius: handle }} />
      <View style={{ width: body + 4, height: body, borderWidth: line, borderColor: ink, backgroundColor: paper,
        borderRadius: Math.max(2, size * 0.12), borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
    </Animated.View>
  );
}

export function CustomerChannelMark({ customer, variant = "chip", hint = CUSTOMER_CHANNEL_HINT, play = true, testID }: {
  /** isCustomerChannel(order); nothing renders when false. */
  customer: boolean;
  variant?: "chip" | "icon" | "notice";
  /** The notice's second line. */
  hint?: string;
  /** False while the card is off screen, so its bag waits to be seen. */
  play?: boolean;
  testID?: string;
}) {
  const theme = useUITheme();
  if (!customer) return null;
  const { ink, fill } = meaningColors(theme, "info");
  if (variant === "icon") {
    return (
      <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={CUSTOMER_CHANNEL}
        style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Bag size={18} ink={ink} paper={fill} play={play} />
      </View>
    );
  }
  if (variant === "chip") {
    return (
      <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={CUSTOMER_CHANNEL}
        style={{ ...rtlRow, alignSelf: "flex-end", alignItems: "center", gap: 5, maxWidth: "100%", minHeight: 26, paddingHorizontal: 9,
          paddingVertical: 2, borderRadius: theme.radius.sm, backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
        <Bag size={15} ink={ink} paper={fill} play={play} />
        <T bold size={12} color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{CUSTOMER_CHANNEL}</T>
      </View>
    );
  }
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={`${CUSTOMER_CHANNEL}. ${hint}`}
      style={{ ...rtlRow, alignItems: "center", gap: 12, padding: theme.density === "compact" ? 12 : 14, borderRadius: theme.radius.md,
        backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
      <Bag size={28} ink={ink} paper={fill} play={play} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T bold size={15} color={ink}>{CUSTOMER_CHANNEL}</T>
        <T size={13} color={theme.ink}>{hint}</T>
      </View>
    </View>
  );
}
