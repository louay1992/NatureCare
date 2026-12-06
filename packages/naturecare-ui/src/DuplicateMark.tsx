// A repeated order (server 20261206110000): another order not delivered yet has the same customer phone and the same
// products. Two forms, one look, in the attention colours of the app's theme:
//   - "chip" on an order card: the glyph and «مكرر #202».
//   - "notice" at the top of the order: «طلب مكرر على النظام برقم #202», one line of what to do, and for each other order
//     the app can open (it is on this device), a button «فتح الطلب #202».
// Screen readers hear the whole sentence with plain numbers in both forms.
//
// Motion map (values from ./motion):
//   - The glyph is two order sheets. When the mark appears, the back sheet slides out from behind the front one, up and
//     towards the reading start, and fades to 0.55: 280ms (duration.enter, ease.out), once, on the native driver
//     (transform and opacity only). The chip's glyph is smaller and plays the same way.
//   - Nothing loops: the mark is a fact about the order, not a wait.
//   - Reduced motion: both sheets sit in place from the start.
import React, { useEffect, useRef } from "react";
import { Animated, Pressable, View } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow, touch } from "./internal";
import { duplicateShort, duplicateSentence, duplicateSpoken } from "./duplicate";

function Sheets({ size, ink, paper, play }: { size: "small" | "large"; ink: string; paper: string; play: boolean }) {
  const reduced = useReduceMotion();
  const w = size === "small" ? 10 : 18, h = size === "small" ? 12 : 22, step = size === "small" ? 3 : 5, line = size === "small" ? 1.5 : 2;
  const out = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || !play) { out.setValue(1); return; }
    out.setValue(0);
    const run = Animated.timing(out, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [reduced, play, out]);
  const sheet = { position: "absolute" as const, width: w, height: h, borderRadius: size === "small" ? 2.5 : 4, borderWidth: line, borderColor: ink, backgroundColor: paper };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: w + step, height: h + step }}>
      {/* The back sheet: top right (the reading start); it leaves the front sheet's place. */}
      <Animated.View style={[sheet, { top: 0, right: 0, opacity: out.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }),
        transform: [{ translateX: out.interpolate({ inputRange: [0, 1], outputRange: [-step, 0] }) }, { translateY: out.interpolate({ inputRange: [0, 1], outputRange: [step, 0] }) }] }]} />
      <View style={[sheet, { bottom: 0, left: 0, paddingTop: h * 0.28, paddingHorizontal: w * 0.2, gap: line + 1 }]}>
        <View style={{ height: line, borderRadius: line, backgroundColor: ink, opacity: 0.6, width: "100%" }} />
        <View style={{ height: line, borderRadius: line, backgroundColor: ink, opacity: 0.6, width: "60%", alignSelf: "flex-end" }} />
      </View>
    </View>
  );
}

const HINT = "رقم الزبون نفسه والمنتجات نفسها في طلب آخر لم يُسلَّم بعد. تأكّد من الزبون قبل التوصيل.";

export function DuplicateMark({ orders, variant = "chip", hint = HINT, canOpen, onOpen, play = true, testID }: {
  /** The other orders' numbers (duplicateNumbers(order)); nothing renders when empty. */
  orders: readonly number[];
  variant?: "chip" | "notice";
  /** The notice's line of what to do (each app addresses its own reader). */
  hint?: string;
  /** The notice offers «فتح الطلب #n» for each number this returns true for (the order is on this device). */
  canOpen?: (orderNo: number) => boolean;
  onOpen?: (orderNo: number) => void;
  /** False while the card is off screen, so its glyph waits to be seen. */
  play?: boolean;
  testID?: string;
}) {
  const theme = useUITheme();
  if (!orders.length) return null;
  const ink = theme.warning, fill = theme.warningSoft;
  if (variant === "chip") {
    return (
      <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={duplicateSpoken(orders)}
        style={{ ...rtlRow, alignSelf: "flex-end", gap: 6, maxWidth: "100%", minHeight: 26, paddingHorizontal: 9, paddingVertical: 2,
          borderRadius: theme.radius.sm, backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
        <Sheets size="small" ink={ink} paper={fill} play={play} />
        <T bold size={12} color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{duplicateShort(orders)}</T>
      </View>
    );
  }
  const openable = onOpen ? orders.filter((n) => canOpen?.(n) ?? false) : [];
  return (
    <View testID={testID} accessibilityRole="summary"
      style={{ ...rtlRow, alignItems: "flex-start", gap: 12, padding: theme.density === "compact" ? 12 : 14, borderRadius: theme.radius.md,
        backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
      <View style={{ paddingTop: 3 }}><Sheets size="large" ink={ink} paper={theme.surface} play={play} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <T bold size={15} color={ink} accessibilityRole="header" accessibilityLabel={duplicateSpoken(orders)}>{duplicateSentence(orders)}</T>
        <T size={13} color={theme.ink}>{hint}</T>
        {openable.length > 0 && (
          <View style={{ ...rtlRow, flexWrap: "wrap", gap: 8, paddingTop: 6 }}>
            {openable.map((n) => (
              <Pressable key={n} testID={testID ? `${testID}-open-${n}` : undefined} accessibilityRole="button" accessibilityLabel={"فتح الطلب " + n}
                onPress={() => onOpen?.(n)} hitSlop={4}
                style={({ pressed }) => ({ ...rtlRow, minHeight: touch, paddingHorizontal: 14, borderRadius: theme.radius.sm, borderWidth: 1, borderColor: ink,
                  backgroundColor: pressed ? fill : theme.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <T bold size={13} color={ink}>{"فتح الطلب #" + n}</T>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
