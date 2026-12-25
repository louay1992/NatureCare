// One chat message (spec C1.5; generic for team chat, customer chat and groups, 1.9): her own on the brand colour at the
// end of the row, the peer's on the soft surface at the start, a tighter gap inside a run from the same sender. The text
// is right-to-left with digit runs and Latin kept in their own direction (writingDirection), selectable, never a link.
// A new message arrives once: it fades in and rises 6 px over duration.enter on the out curve; reduced motion shows it.
import React, { useEffect, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { landRun } from "../readableFade";
import { duration, ease, native } from "../motion";
import { T, rtlRow } from "../internal";
import { useReduceMotion, useUITheme } from "../theme";

export function ChatBubble({ mine, body, header, footer, grouped = false, arrive = false, pending = false, wide = false, testID }: {
  mine: boolean; /** Empty: only what the header holds (a product's card sent without words). */ body: string; header?: ReactNode; footer?: ReactNode; grouped?: boolean;
  /** A message that just came in (the newest), animated once. */
  arrive?: boolean;
  /** A send in flight: a little softer until the server has it. */
  pending?: boolean;
  /** Something stands beside it (a reply button): the row around them sets the width. */
  wide?: boolean;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [enter] = useState(() => new Animated.Value(arrive && !reduced ? 0 : 1));
  useEffect(() => {
    if (!arrive || reduced) return undefined;
    const run = Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => enter.setValue(1), duration.enter);
  }, [arrive, reduced, enter]);
  const corner = theme.radius.lg;
  return (
    <Animated.View testID={testID} style={{
      alignSelf: mine ? "flex-end" : "flex-start", maxWidth: wide ? "100%" : "90%", marginBottom: grouped ? 4 : 16,
      backgroundColor: mine ? theme.brandFill ?? theme.brand : theme.surfaceAlt, opacity: pending ? 0.78 : 1,
      paddingHorizontal: 14, paddingVertical: 9, borderRadius: corner, gap: 6,
      ...(mine ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }),
    }}>
      <Animated.View style={{ gap: 6, opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
        {header}
        {!!body && <T selectable color={mine ? theme.onBrand : theme.ink} style={{ writingDirection: "rtl" }}>{body}</T>}
        {footer ? <View style={[rtlRow, { flexWrap: "wrap", gap: 6 }]}>{footer}</View> : null}
      </Animated.View>
    </Animated.View>
  );
}
