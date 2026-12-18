// A single row of round category pictures with their names under them (the catalogue's entry, owner's brief of
// 5 December 2026). Every place has the same width, so the row never moves. A touch dips its circle to 96% the moment
// the finger lands and lets it back on release (in 120ms, back in 180ms: the kit's press). Choosing one: a ring in the focus
// colour draws in round it and its name turns bold in the brand colour, while the previous ring fades out at the same
// time. Reduced motion shows the choice, and the dip under the finger, at once. «المزيد» is the last place
// (no ring: it opens the full directory). The motion runs on Reanimated: on the phones on the UI thread, and on the web
// it writes the styles directly, never re-rendering the circles each frame (performance review, 6 December 2026).
import React, { useEffect, type ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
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

export function CategoryCircles({ items, selected, onSelect, size = 64, label, style, testID }: {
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
      {items.map((item) => <Circle key={item.key} item={item} size={size} active={!item.action && item.key === selected} onPress={() => onSelect(item.key)} />)}
    </View>
  );
}

function Circle({ item, size, active, onPress }: { item: CircleItem; size: number; active: boolean; onPress: () => void }) {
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
  const gap = 3, stroke = 2.5;
  const frame = size + (gap + stroke) * 2;
  return (
    <Pressable testID={item.testID} accessibilityRole="button" accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityHint={item.accessibilityHint} accessibilityState={item.action ? undefined : { selected: active }} aria-selected={item.action ? undefined : active}
      onPressIn={() => sink(0.96, circleTiming.press)} onPressOut={() => sink(1, circleTiming.release)} onPress={onPress} style={{ flex: 1, minWidth: 48, minHeight: 48, alignItems: "center", gap: 3 }}>
      <Animated.View style={[{ width: frame, height: frame, alignItems: "center", justifyContent: "center" }, dipStyle]}>
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
          {item.art}
        </View>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", width: frame, height: frame, borderRadius: frame / 2, borderWidth: stroke, borderColor: ring }, ringStyle]} />
      </Animated.View>
      <View style={{ alignSelf: "stretch", paddingHorizontal: 2 }}>
        <Animated.View style={idleStyle}>
          <T size={12} center numberOfLines={2} style={{ lineHeight: 15 }} color={theme.ink}>{item.label}</T>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 2, right: 2, top: 0 }, chosenStyle]}>
          <T size={12} bold center numberOfLines={2} style={{ lineHeight: 15 }} color={ring}>{item.label}</T>
        </Animated.View>
      </View>
    </Pressable>
  );
}
