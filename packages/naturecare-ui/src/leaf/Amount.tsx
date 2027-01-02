// An amount as he reads it: the figures large, the currency small beside them. When it changes, only the figures that differ turn, each in its
// place, and the ones that stay do not move. A reader hears the whole amount, once, as it is now.
import React, { useEffect, useRef, useState } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { own } from "./flow";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion, useUITheme } from "../theme";
import { POUNDS, QUIET, sizeWithin, widthOf } from "./figures";
import { springOf, standsAfter } from "./spring";
import { L, useLetters, type LeafWeight } from "./text";
import { Goes } from "./Travel";
import { usePageMove } from "./pageMove";

const figures = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
type Look = { size: number; weight: LeafWeight; color?: string };

function Figure({ mark, look, wait, up, quick }: { mark: string; look: Look; wait: number; up: boolean; quick: boolean }) {
  const reduced = useReduceMotion(), theme = useUITheme(), scale = theme.textScale ?? 1, high = look.size * scale * 1.3;
  const [pair, setPair] = useState({ now: mark, was: "" }), at = useRef(new Animated.Value(1)).current;
  if (pair.now !== mark) setPair({ now: mark, was: pair.now });
  const { now, was } = pair;
  useEffect(() => {
    if (!was) return;
    if (reduced) { at.setValue(1); return; }
    at.setValue(0);
    // A figure that lost its motion would leave the old amount standing: it lands on the new one whatever the phone does.
    const name = quick ? "digitQuick" : "digit";
    return landRun(Animated.spring(at, { toValue: 1, delay: wait, ...springOf(name), useNativeDriver: native, isInteraction: false }), () => at.setValue(1), wait + standsAfter(name));
  }, [now, was, reduced, at, wait, quick]);
  const text = (value: string) => <L selectable={false} size={look.size} weight={look.weight} color={look.color} maxFontSizeMultiplier={1} numberOfLines={1} style={{ height: high, lineHeight: high, writingDirection: "ltr", fontVariant: ["tabular-nums"], flexShrink: 0 }}>{value}</L>;
  const way = up ? 1 : -1;
  return (
    <View style={{ height: high, overflow: "hidden" }}>
      <Animated.View style={{ transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [way * high, 0] }) }], opacity: at.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.2, 1, 1], extrapolate: "clamp" }) }}>{text(now)}</Animated.View>
      {/* The one that leaves may be wider than what takes its place (a figure where a comma comes): it keeps its own width. */}
      {!!was && !reduced && <Animated.View style={{ position: "absolute", top: 0, left: -high, right: -high, alignItems: "center", opacity: at.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0, 0], extrapolate: "clamp" }), transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [0, -way * high] }) }] }}>{text(was)}</Animated.View>}
    </View>
  );
}

/** The currency of an amount that travels waits for it at its place. */
function Late({ on, children }: { on?: boolean; children: React.ReactNode }) {
  const rest = usePageMove()?.rest;
  return on ? <Animated.View style={rest && { opacity: rest.seen }}>{children}</Animated.View> : <>{children}</>;
}

/** `size`: how large it is drawn at most; `room`: the width it must stand whole in. */
export function Amount({ value, hidden, currency = POUNDS, size, room, weight = 800, color, quietColor, sign, name, testID, style, quick = false, goes }: {
  value: number; hidden?: boolean; currency?: string; size: number; room?: number; weight?: LeafWeight; color?: string; quietColor?: string; /** «+» or «−» before it. */ sign?: "+" | "−";
  /** What the amount is, for a reader. */ name?: string; testID?: string; style?: StyleProp<ViewStyle>; quick?: boolean; /** What he takes for an order: it goes with it into its page. */ goes?: boolean;
}) {
  const letters = useLetters(), scale = useUITheme().textScale ?? 1, text = (sign ?? "") + (hidden ? "••••" : figures(value)), whole = text + (currency ? "\u00a0" + currency : "");
  // Large letters enlarge an amount too, as far as it still stands whole in its room.
  const phone = letters / scale, fits = room ? sizeWithin(widthOf(whole), room, size * Math.min(letters, 1.2), 1) / scale : size * Math.min(phone, 1.2);
  const look = { size: fits, weight, color }, [last, setLast] = useState({ value, up: true });
  if (last.value !== value) setLast({ value, up: value > last.value });
  const marks = [...text], row = <View key={hidden ? "hidden" : "shown"} {...own} style={{ flexDirection: "row", direction: "ltr" }}>
        {marks.map((mark, i) => <Figure key={marks.length - i} mark={mark} look={look} wait={(marks.length - 1 - i) * 17} up={last.up} quick={quick} />)}
      </View>;
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={(name ? name + ": " : "") + (hidden ? "مخفي" : whole)} style={[{ flexDirection: "row-reverse", alignItems: "baseline", gap: Math.max(4, fits * 0.12) }, style]}>
      {/* Counted from the units: a figure keeps its place when the amount grows by one before it. */}
      {goes ? <Goes part="amount" px={fits * scale} edge="left" say={text}>{row}</Goes> : row}
      {!!currency && <Late on={goes}><L selectable={false} size={Math.max(12, fits * (fits > 26 ? 0.42 : QUIET))} color={quietColor ?? color} maxFontSizeMultiplier={1} style={{ flexShrink: 0, lineHeight: undefined }}>{currency}</L></Late>}
    </View>
  );
}
