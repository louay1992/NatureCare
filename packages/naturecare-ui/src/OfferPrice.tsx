// A price under a time-limited discount (offers phase 2): the price she pays now, prominent, and the regular price
// struck beside it (to its left, read after it in Arabic), smaller and softer. One spoken sentence for both: «السعر قبل
// العرض …، السعر الآن …». Without a regular price it is a plain price, so a card draws one component either way.
// Amounts arrive formatted by the app (its currency and its digits): the struck price is usually the bare number.
//
// Motion map (all of it off under reduced motion, the app's or the system's):
// - The strike line draws from right to left across the regular price the first time this price is seen in the session
//   (`drawKey`, e.g. product and offer): 280ms ease.out after a 120ms beat, transform only. Seen again, it is drawn.
// - A new amount after the first render (a server quote replacing the estimate) lands with a short emphasis: the figure
//   settles from 96% with a small overshoot (180ms, ease.pop) over a gold wash that comes up in 60ms and fades over 280ms
//   (both ease.out). Only with `emphasize`. The curves are ./curves, the Reanimated twins of ./motion's.
import React, { useEffect, useRef, useState } from "react";
import { View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
import { EASE_OUT, EASE_POP } from "./curves";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { withAlpha } from "./color";

const drawn = new Set<string>();
/** Arabic-Indic zeros are dots at mid-height, just where a level line runs: «٦٠،٠٠٠» struck level reads as a dash. Over
 *  those digits the line leans, thinner, and every figure stays readable; Latin digits keep the level line. */
const leans = (text: string) => /[٠-٩]/.test(text);
const LEAN = "-8deg";

/** A price that no longer holds, struck and still: for a card, a routine's step or an invoice's line. */
export function WasPrice({ text, size = 12, style }: { text: string; size?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  const lean = leans(text);
  return (
    <View style={[{ flexShrink: 1, minWidth: 0 }, style]}>
      <T size={size} color={theme.inkSoft} numberOfLines={1} style={lean ? undefined : { textDecorationLine: "line-through" }}>{text}</T>
      {lean && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 1.25, backgroundColor: theme.inkSoft, transform: [{ rotate: LEAN }] }} />}
    </View>
  );
}

export type OfferPriceSize = "compact" | "regular" | "large";
const sizes = { compact: { now: 15, was: 12 }, regular: { now: 18, was: 13 }, large: { now: 24, was: 15 } } as const;

/** The words a screen reader says for an offer price. */
export function offerPriceSpoken(amount: string, regular?: string | null, label?: string) {
  const now = [label, amount].filter(Boolean).join(" ");
  return regular ? `السعر قبل العرض ${regular}، السعر الآن ${now}` : now;
}

export function OfferPrice({ amount, regular, label, size = "regular", color, drawKey, emphasize = false, stacked = false, accessibilityLabel, accessible = true, testID, style }: {
  /** The price now, formatted («45,000 ل.س»). */
  amount: string;
  /** The regular price, formatted; nothing when there is no offer. */
  regular?: string | null;
  /** A short word before the amount («للزبون», «قبل ربحك»), drawn lighter. */
  label?: string;
  size?: OfferPriceSize;
  /** The amount's colour; the brand by default. */
  color?: string;
  /** Draw the strike once per session for this key (a list cell drawn again keeps its line still). */
  drawKey?: string;
  /** Emphasise a new amount that replaces an earlier one (a quote). */
  emphasize?: boolean;
  /** The regular price on its own line under the price (a narrow card), instead of beside it. */
  stacked?: boolean;
  accessibilityLabel?: string;
  /** False when a larger row already says the price. */
  accessible?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const s = sizes[size];
  const ink = color ?? theme.brand;
  const scale = useSharedValue(1);
  const wash = useSharedValue(0);
  const last = useRef(amount);
  useEffect(() => {
    if (last.current === amount) return;
    last.current = amount;
    if (!emphasize || reduced) return;
    scale.set(0.96);
    scale.set(withTiming(1, { duration: duration.feedback, easing: EASE_POP }));
    wash.set(withSequence(withTiming(1, { duration: 60, easing: EASE_OUT }), withTiming(0, { duration: duration.enter, easing: EASE_OUT })));
  }, [amount, emphasize, reduced, scale, wash]);
  const figure = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const glow = useAnimatedStyle(() => ({ opacity: wash.get() }));
  const spoken = accessibilityLabel ?? offerPriceSpoken(amount, regular, label);
  return (
    <View testID={testID} accessible={accessible} accessibilityLabel={accessible ? spoken : undefined}
      importantForAccessibility={accessible ? "yes" : "no-hide-descendants"}
      style={[stacked ? { alignItems: "flex-end" } : inline, style]}>
      <Animated.View style={[{ ...rtlRow, gap: 4, flexShrink: 1, minWidth: 0, maxWidth: "100%", borderRadius: 6 }, figure]}>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: -2, bottom: -2, left: -4, right: -4, borderRadius: 6, backgroundColor: withAlpha(theme.gold, 0.32) }, glow]} />
        {!!label && <T size={Math.max(11, s.was)} color={theme.inkSoft} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>}
        <T size={s.now} bold color={ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 0, maxWidth: "100%" }}>{amount}</T>
      </Animated.View>
      {!!regular && <Struck text={regular} size={s.was} drawKey={drawKey} />}
    </View>
  );
}

// Beside the amount when both fit; when they do not (a narrow phone, larger text), the regular price wraps to its own line
// rather than being cut, and the label gives way first.
const inline: ViewStyle = { ...rtlRow, flexWrap: "wrap", columnGap: 6, rowGap: 0, minWidth: 0, flexShrink: 1, maxWidth: "100%" };

/** The regular price with its line: drawn right to left once per key, or still. */
function Struck({ text, size, drawKey }: { text: string; size: number; drawKey?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // Decided once, on the first render: a cell recycled for the same price never draws twice.
  const [draw] = useState(() => !reduced && !!drawKey && !drawn.has(drawKey));
  useEffect(() => { if (drawKey) drawn.add(drawKey); }, [drawKey]);
  const x = useSharedValue(0);
  const shown = useSharedValue(draw ? 0 : 1);
  const pending = useRef(draw);
  const onLayout = (event: LayoutChangeEvent) => {
    if (!pending.current) return;
    const width = event.nativeEvent.layout.width;
    if (!width) return;
    pending.current = false;
    // The line starts beyond the price's right edge and travels to its place: it grows from the right.
    x.set(width);
    shown.set(1);
    x.set(withDelay(120, withTiming(0, { duration: duration.enter, easing: EASE_OUT })));
  };
  const line = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateX: x.get() }] }));
  const lean = leans(text), thick = lean ? 1.25 : size >= 15 ? 2 : 1.5;
  return (
    <View style={{ flexShrink: 0, maxWidth: "100%" }} onLayout={onLayout}>
      <T size={size} color={theme.inkSoft} numberOfLines={1} style={{ opacity: 0.9 }}>{text}</T>
      <View pointerEvents="none" style={{ position: "absolute", left: -1, right: -1, top: "54%", height: thick, marginTop: -thick / 2, overflow: "hidden", ...(lean ? { transform: [{ rotate: LEAN }] } : {}) }}>
        <Animated.View style={[{ flex: 1, borderRadius: thick, backgroundColor: theme.inkSoft }, line]} />
      </View>
    </View>
  );
}
