// A box and its sachets as one pair (docs/packs.ar.md, phase 4): closed boxes on the right, where Arabic starts, open
// sachets on the left, and between them the mark that one becomes the other. Each side is a tile with its figure, its
// name and what is held for orders; a side can open its product. After opening or assembling, the figures settle to
// their new values (each from the side it moved: up arrives from below) and one dot travels the way the stock went,
// box → sachets for opening, sachets → box for assembling, while the receiving tile glows once. 420 ms, the kit's
// two-way curve; reduced motion changes the figures with nothing moving. Nothing loops.
import React, { useEffect, useRef } from "react";
import { Animated, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T, rtlRow, useType } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";
import { withAlpha } from "./color";

export type PackPairSide = {
  /** «علب مغلقة», «ظروف مفتوحة». */
  label: string;
  value: number;
  /** Under the label: «محجوز 2». */
  note?: string;
  onPress?: () => void;
  /** What a press opens, for screen readers («يفتح حركة العلبة»). */
  hint?: string;
  testID?: string;
};
/** The last action, to play once: a new `key` plays it again. */
export type PackFlow = { action: "open" | "assemble"; key: number };

/** The travel of one action: the dot crosses, the receiving tile glows. */
export const packPairTiming = { travel: 420, glow: 600 } as const;

export function PackPair({ box, sachet, flow, ratio, testID, style }: {
  box: PackPairSide;
  sachet: PackPairSide;
  flow?: PackFlow | null;
  /** The connector's spoken words («العلبة 10 ظروف»). */
  ratio: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useType();
  const reduced = useReduceMotion();
  const travel = useRef(new Animated.Value(0)).current;
  const glowBox = useRef(new Animated.Value(0)).current;
  const glowSachet = useRef(new Animated.Value(0)).current;
  const played = useRef(flow?.key);
  useEffect(() => {
    if (!flow || flow.key === played.current) return;
    played.current = flow.key;
    if (reduced) return;
    const glow = flow.action === "open" ? glowSachet : glowBox;
    travel.setValue(0);
    glow.setValue(0);
    const run = Animated.parallel([
      Animated.timing(travel, { toValue: 1, duration: packPairTiming.travel, easing: ease.inOut, useNativeDriver: native }),
      Animated.sequence([
        Animated.delay(packPairTiming.travel * 0.55),
        Animated.timing(glow, { toValue: 1, duration: packPairTiming.glow * 0.3, easing: ease.out, useNativeDriver: native }),
        Animated.timing(glow, { toValue: 0, duration: packPairTiming.glow * 0.7, easing: ease.out, useNativeDriver: native }),
      ]),
    ]);
    run.start(() => travel.setValue(0));
    return () => run.stop();
  }, [flow, reduced, travel, glowBox, glowSachet]);
  // Opening goes right to left (box → sachets); assembling comes back.
  const from = flow?.action === "assemble" ? -14 : 14;
  const dot = {
    opacity: travel.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
    transform: [{ translateX: travel.interpolate({ inputRange: [0, 1], outputRange: [from, -from] }) }],
  };
  return (
    <View testID={testID} style={[rtlRow, { alignItems: "stretch", gap: 6 }, style]}>
      <Tile side={box} glyph="box" glow={glowBox} />
      <View accessible accessibilityLabel={ratio} style={{ width: 30, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: withAlpha(theme.brand, 0.1), alignItems: "center", justifyContent: "center" }}>
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Path d="M19 8 H6 M9 5 L6 8 L9 11 M5 16 H18 M15 13 L18 16 L15 19" stroke={theme.brand} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </View>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand }, dot]} />
      </View>
      <Tile side={sachet} glyph="sachet" glow={glowSachet} />
    </View>
  );
}

function Tile({ side, glyph, glow }: { side: PackPairSide; glyph: "box" | "sachet"; glow: Animated.Value }) {
  const { theme, px } = useType();
  const spoken = `${side.label} ${side.value}${side.note ? "، " + side.note : ""}`;
  const body = (pressed: boolean) => (
    <View style={{ flex: 1, minHeight: 104, padding: 12, gap: 2, borderRadius: theme.radius.md, backgroundColor: theme.surfaceAlt, overflow: "hidden",
      transform: [{ scale: pressed ? 0.98 : 1 }] }}>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: withAlpha(theme.brand, 0.16), opacity: glow }} />
      <View style={{ alignSelf: "flex-end" }}><Glyph kind={glyph} color={theme.inkSoft} /></View>
      <Figure value={side.value} size={px(26)} testID={side.testID ? side.testID + "-value" : undefined} />
      <T size={13} color={theme.inkSoft} numberOfLines={2}>{side.label}</T>
      {!!side.note && <T size={12} bold color={theme.warning} numberOfLines={1}>{side.note}</T>}
    </View>
  );
  if (!side.onPress) return <View accessible accessibilityLabel={spoken} testID={side.testID} style={{ flex: 1, flexBasis: 0, minWidth: 0 }}>{body(false)}</View>;
  return (
    <Pressable testID={side.testID} accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={side.hint} onPress={side.onPress}
      style={{ flex: 1, flexBasis: 0, minWidth: 0 }}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

/** The figure: a new value arrives from below when it grew, from above when it shrank (180 ms). */
function Figure({ value, size, testID }: { value: number; size: number; testID?: string }) {
  const { theme } = useType();
  const reduced = useReduceMotion();
  const tick = useRef(new Animated.Value(0)).current;
  const last = useRef(value);
  useEffect(() => {
    const before = last.current;
    last.current = value;
    if (reduced || before === value) return;
    tick.setValue(value > before ? 10 : -10);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [value, reduced, tick]);
  return (
    <Animated.View style={{ opacity: tick.interpolate({ inputRange: [-10, 0, 10], outputRange: [0.35, 1, 0.35] }), transform: [{ translateY: tick }] }}>
      <T testID={testID} size={size} bold fixed style={{ lineHeight: Math.round(size * 1.25), fontVariant: ["tabular-nums"], writingDirection: "ltr", textAlign: "right" }}>{String(value)}</T>
    </Animated.View>
  );
}

/** A closed box, or a sachet with its crimped top. */
function Glyph({ kind, color }: { kind: "box" | "sachet"; color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      {kind === "box"
        ? <Path d="M21 8l-9-5-9 5v8l9 5 9-5V8z M3 8l9 5 9-5 M12 13v8" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        : <Path d="M7 3h10l-1 2 1 2v13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7l1-2-1-2z M7 7h10 M10 12h4" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
    </Svg>
  );
}
