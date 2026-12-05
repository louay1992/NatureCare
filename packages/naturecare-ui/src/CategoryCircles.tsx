// A single row of round category pictures with their names under them (the catalogue's entry, owner's brief of
// 5 December 2026). Every place has the same width, so the row never moves. Choosing one: its circle dips to 96% and
// comes back in 180ms, a ring in the focus colour draws in round it and its name turns bold in the brand colour, while
// the previous ring fades out at the same time. Reduced motion shows the choice at once. «المزيد» is the last place
// (no ring: it opens the full directory).
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { ease, native } from "./motion";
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

export const circleTiming = { press: 180, ring: 180 } as const;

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
  const on = useRef(new Animated.Value(active ? 1 : 0)).current;
  const dip = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { on.setValue(active ? 1 : 0); return; }
    const run = Animated.timing(on, { toValue: active ? 1 : 0, duration: circleTiming.ring, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [active, reduced, on]);
  const press = () => {
    if (!reduced) {
      dip.stopAnimation();
      Animated.sequence([
        Animated.timing(dip, { toValue: 0.96, duration: 80, easing: ease.out, useNativeDriver: native }),
        Animated.timing(dip, { toValue: 1, duration: circleTiming.press - 80, easing: ease.out, useNativeDriver: native }),
      ]).start();
    }
    onPress();
  };
  const ring = theme.brandFill ?? theme.brand;
  const gap = 3, stroke = 2.5;
  const frame = size + (gap + stroke) * 2;
  const idle = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  return (
    <Pressable testID={item.testID} accessibilityRole="button" accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityHint={item.accessibilityHint} accessibilityState={item.action ? undefined : { selected: active }} aria-selected={item.action ? undefined : active}
      onPress={press} style={{ flex: 1, minWidth: 48, minHeight: 48, alignItems: "center", gap: 3 }}>
      <Animated.View style={{ width: frame, height: frame, alignItems: "center", justifyContent: "center", transform: [{ scale: dip }] }}>
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
          {item.art}
        </View>
        <Animated.View pointerEvents="none" style={{ position: "absolute", width: frame, height: frame, borderRadius: frame / 2, borderWidth: stroke, borderColor: ring,
          opacity: on, transform: [{ scale: on.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }] }} />
      </Animated.View>
      <View style={{ alignSelf: "stretch", paddingHorizontal: 2 }}>
        <Animated.View style={{ opacity: idle }}>
          <T size={12} center numberOfLines={2} style={{ lineHeight: 15 }} color={theme.ink}>{item.label}</T>
        </Animated.View>
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 2, right: 2, top: 0, opacity: on }}>
          <T size={12} bold center numberOfLines={2} style={{ lineHeight: 15 }} color={ring}>{item.label}</T>
        </Animated.View>
      </View>
    </Pressable>
  );
}
