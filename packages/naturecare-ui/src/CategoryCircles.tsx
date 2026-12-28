// A single row of round category pictures with their names under them (the catalogue's entry, owner's brief of
// 5 December 2026). Every place has the same width, so the row never moves. A touch dips its circle to 96% the moment
// the finger lands and lets it back on release (in 120ms, back in 180ms: the kit's press). Choosing one: a ring in the focus
// colour draws in round it and its name turns bold in the brand colour, while the previous ring fades out at the same
// time. Reduced motion shows the choice immediately. The motion runs on Reanimated: on the phones on the UI thread, and on the web
// it writes the styles directly, never re-rendering the circles each frame (performance review, 6 December 2026).
import React, { useEffect, type ReactNode } from "react";
import { Animated as Native, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T } from "./internal";

export type CircleItem = {
  key: string;
  label: string;
  /** The picture (or a mark) drawn inside the circle, clipped round. */
  art: ReactNode;
  accessibilityLabel?: string;
  /** Spoken after the name (for example «اضغطي مجدداً لعرض كل المنتجات» on the chosen one). */
  accessibilityHint?: string;
  testID?: string;
  /** Opens something else (the directory): never takes the ring. */
  action?: boolean;
};

/** `press`: the dip on touch down; `release`: its return when the finger lifts, a little softer (the kit's press pair);
 *  `ring`: the chosen ring's draw. */
export const circleTiming = { press: duration.press, release: duration.feedback, ring: 180 } as const;
/** The kit's arrival curve (motion.ts `ease.out`), as Reanimated takes it. */
const arrive = Easing.bezier(0.16, 1, 0.3, 1);

export function CategoryCircles({ items, selected, onSelect, size = 64, label, style, testID, itemWidth, glow, singleLine }: {
  itemWidth?: number;
  singleLine?: boolean;
  glow?: "pulse" | "still";
  items: CircleItem[];
  selected?: string;
  onSelect: (key: string) => void;
  /** The circle's diameter in dp (the reference row: about 17% of the width). */
  size?: number;
  /** The row's accessible name. */
  label: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityLabel={label} style={[rtlRow, { alignItems: "flex-start" }, style]}>
      {items.map((item) => <Circle key={item.key} item={item} size={size} active={!item.action && item.key === selected} itemWidth={itemWidth} glow={glow} singleLine={singleLine} onSelect={onSelect} />)}
    </View>
  );
}

// Only the selected circle has a halo. Animate opacity on the compositor,
// leaving the gold stroke in place even at the low point of the pulse.
const halo = StyleSheet.create({
  pulse: Platform.OS === "web" ? {
    animationKeyframes: { from: { opacity: 0.42 }, to: { opacity: 1 } },
    animationDuration: "1450ms", animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite", animationDirection: "alternate",
  } as ViewStyle : {},
});
function GoldHalo({ frame, pulse, subtle }: { frame: number; pulse: boolean; subtle?: boolean }) {
  const [opacity] = React.useState(() => new Native.Value(1));
  useEffect(() => {
    if (!pulse || Platform.OS === "web") return;
    const step = (toValue: number) => Native.timing(opacity, { toValue, duration: 1450, useNativeDriver: true, isInteraction: false });
    const loop = Native.loop(Native.sequence([step(0.42), step(1)]));
    loop.start();
    return () => { loop.stop(); opacity.setValue(1); };
  }, [opacity, pulse]);
  return <Native.View pointerEvents="none" testID="category-gold-halo" style={[
    { position: "absolute", width: frame, height: frame, borderRadius: frame / 2, boxShadow: subtle ? "0px 2px 6px rgba(183,125,30,0.19)" : "0px 0px 7px 2px rgba(238,170,36,0.74)" },
    pulse && (Platform.OS === "web" ? halo.pulse : { opacity }),
  ]} />;
}

const Circle = React.memo(function Circle({ item, size, active, onSelect, itemWidth, glow, singleLine }: {
  item: CircleItem; size: number; active: boolean; onSelect: (key: string) => void; itemWidth?: number; singleLine?: boolean; glow?: "pulse" | "still";
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const on = useSharedValue(active ? 1 : 0);
  const dip = useSharedValue(1);
  useEffect(() => {
    on.set(reduced ? (active ? 1 : 0) : withTiming(active ? 1 : 0, { duration: circleTiming.ring, easing: arrive }));
  }, [active, reduced, on]);
  // Feedback the moment the finger lands, the choice on release (a dip only after release reads as late).
  const sink = (to: number, ms: number) => dip.set(reduced ? to : withTiming(to, { duration: ms, easing: arrive }));
  const dipStyle = useAnimatedStyle(() => ({ transform: [{ scale: dip.get() }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ scale: 1.06 - 0.06 * on.get() }] }));
  const idleStyle = useAnimatedStyle(() => ({ opacity: 1 - on.get() }));
  const chosenStyle = useAnimatedStyle(() => ({ opacity: on.get() }));
  const ring = theme.brandFill ?? theme.brand;
  const gap = singleLine ? 2 : 3, stroke = singleLine ? 1 : 2.5;
  const frame = size + (gap + stroke) * 2;
  return (
    <Pressable testID={item.testID} accessibilityRole="button" accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityHint={active && glow ? "اضغطي مجدداً لعرض كل المنتجات" : item.accessibilityHint} accessibilityState={item.action ? undefined : { selected: active }} aria-selected={item.action ? undefined : active}
      onPressIn={() => sink(0.96, circleTiming.press)} onPressOut={() => sink(1, circleTiming.release)} onPress={() => onSelect(item.key)} style={{ ...(itemWidth ? { width: itemWidth } : { flex: 1 }), minWidth: 48, minHeight: 48, alignItems: "center", gap: 3 }}>
      <Animated.View style={[{ width: frame, height: frame, alignItems: "center", justifyContent: "center" }, dipStyle]}>
        {active && glow && <GoldHalo frame={frame} subtle={singleLine} pulse={glow === "pulse" && !reduced} />}
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
          {item.art}
        </View>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", width: frame, height: frame, borderRadius: frame / 2, borderWidth: stroke, borderColor: glow ? "#D79A25" : ring }, ringStyle]} />
      </Animated.View>
      <View style={{ alignSelf: "stretch", paddingHorizontal: 2 }}>
        <Animated.View style={idleStyle}>
          <T size={12} center numberOfLines={singleLine ? 1 : 2} style={{ lineHeight: 15 }} color={theme.ink}>{item.label}</T>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 2, right: 2, top: 0 }, chosenStyle]}>
          <T size={12} bold center numberOfLines={singleLine ? 1 : 2} style={{ lineHeight: 15 }} color={theme.brand}>{item.label}</T>
        </Animated.View>
      </View>
    </Pressable>
  );
});
