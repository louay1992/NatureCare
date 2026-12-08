// Page dots for the apps' galleries (the product photo deck, the rewards cards; reference 2.50 «Dots», owner's brief of
// 7 December 2026). One dot per item, first on the right; the item in front stretches into a short bar in the brand
// colour inside a slot of fixed width, so nothing beside the row moves. Given the gallery's fractional `position`, the
// bar follows her drag from dot to dot (the dot she leaves shrinks as the next one grows); a tap on a dot moves the
// gallery there. Zero or one item: no dots. A long gallery shows a window of dots around the item in front, its edge
// dots smaller where more items lie beyond, and the place in words («3 من 12»).
//
// Motion: width and colour of absolute, childless pills (nothing is laid out again), on the UI thread. Without a
// position the active dot eases in 220 ms; reduced motion changes it at once (with a position it is her own drag, so
// it still follows). Needs Reanimated; imported from its own path (`@naturecare/ui/src/PageDots`), like SwipeDeck.
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow } from "./internal";
import { BAR, DOT, DOT_SLOT, dotPlace, dotScale, dotStretch, dotWindow, DOTS_MAX } from "./dots";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export type PageDotsProps = {
  count: number;
  /** The item in front, as the gallery holds it (its settled index). */
  index: number;
  /** The gallery's fractional position, when it has one: the bar then follows the drag. */
  position?: SharedValue<number>;
  /** A tap on a dot (the gallery moves there). Without it the dots only show the place. */
  onPick?: (index: number) => void;
  /** What a screen reader says for a dot, e.g. «صورة 3 من 7». */
  labelOf: (index: number) => string;
  /** The bar's colour (the brand) and the other dots' colour; the theme's when omitted. */
  color?: string;
  idle?: string;
  max?: number;
  reduced?: boolean;
  testID?: string;
};

export function PageDots({ count, index, position, onPick, labelOf, color, idle, max = DOTS_MAX, reduced: reducedProp, testID }: PageDotsProps) {
  const theme = useUITheme();
  const kitReduced = useReduceMotion();
  const reduced = reducedProp ?? kitReduced;
  if (count < 2) return null;
  const on = color ?? theme.brand, off = idle ?? theme.line;
  const { start, end, compact } = dotWindow(count, index, max);
  const dots = [];
  for (let at = start; at < end; at++) {
    dots.push(
      <Pressable key={at} disabled={!onPick} onPress={() => onPick?.(at)} accessibilityRole="button" accessibilityLabel={at === index ? `${labelOf(at)}، الحالية` : labelOf(at)}
        accessibilityState={{ selected: at === index }} testID={testID ? `${testID}-${at}` : undefined}
        hitSlop={{ top: 12, bottom: 12 }} style={({ pressed }) => [styles.slot, pressed && styles.pressed]}>
        <Dot at={at} active={at === index} position={position} color={on} idle={off} reduced={reduced} scale={dotScale(at, start, end, count)} />
      </Pressable>,
    );
  }
  return (
    <View style={styles.row} testID={testID} accessibilityLabel={compact ? dotPlace(index, count) : undefined}>
      <View style={styles.dots}>{dots}</View>
      {compact && <Text accessible={false} importantForAccessibility="no" style={[styles.place, { color: theme.inkSoft, fontFamily: theme.font.regular }]}>{dotPlace(index, count)}</Text>}
    </View>
  );
}

function Dot({ at, active, position, color, idle, reduced, scale }: {
  at: number; active: boolean; position?: SharedValue<number>; color: string; idle: string; reduced: boolean; scale: number;
}) {
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    if (position) return;
    on.set(reduced ? (active ? 1 : 0) : withTiming(active ? 1 : 0, { duration: 220, easing: EASE_OUT }));
  }, [active, on, position, reduced]);
  const style = useAnimatedStyle(() => {
    const t = position ? dotStretch(at, position.get()) : on.get();
    return {
      width: (DOT + (BAR - DOT) * t) * scale,
      height: DOT * scale,
      borderRadius: (DOT * scale) / 2,
      backgroundColor: interpolateColor(t, [0, 1], [idle, color]),
      opacity: 0.6 + 0.4 * t,
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  row: { ...rtlRow, alignItems: "center", justifyContent: "center", gap: 8, minHeight: 20 },
  dots: { ...rtlRow, alignItems: "center", justifyContent: "center" },
  // Slots give way on a narrow frame (down to 14) rather than push the buttons beside them off the card.
  slot: { width: DOT_SLOT, minWidth: 14, flexShrink: 1, height: 20, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute" },
  pressed: { opacity: 0.7 },
  place: { fontSize: 12, lineHeight: 18, fontVariant: ["tabular-nums"] },
});
