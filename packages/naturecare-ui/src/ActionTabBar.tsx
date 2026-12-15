// The app's bottom bar with a raised main action in its middle (the supervisor's «طلب جديد»): two destinations on each
// side, read from the right. A hero surface (dark band, light ink) in every theme, above the gesture area.
//
// Motion map: the chosen tab's pill grows in from 70% width and its icon lifts 2pt (180ms, ease.out); the previous one
// fades back at the same time. The main action presses to 94% and its ring breathes once when the bar first shows.
// Reduced motion: the pill and the icon switch at once, the action does not breathe.
import React, { useEffect, type ComponentType } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T } from "./internal";
import { CountBadge } from "./CountBadge";

type Icon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
export type ActionTab<K extends string> = { key: K; label: string; compactLabel?: string; icon: Icon; badge?: number; testID?: string };
export type ActionTabBarProps<K extends string> = {
  /** Four destinations: the first two sit to the right of the action, the last two to its left. */
  tabs: readonly ActionTab<K>[];
  value: K;
  onChange: (key: K) => void;
  action: { label: string; icon: Icon; onPress: () => void; testID?: string; hint?: string };
  bottomInset?: number;
  onHaptic?: () => void;
  testID?: string;
};

const out = Easing.bezier(0.23, 1, 0.32, 1);

function TabButton<K extends string>({ tab, active, onPress }: { tab: ActionTab<K>; active: boolean; onPress: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => { on.set(reduced ? (active ? 1 : 0) : withTiming(active ? 1 : 0, { duration: duration.feedback, easing: out })); }, [active, reduced, on]);
  const pill = useAnimatedStyle(() => ({ opacity: on.get() * 0.18, transform: [{ scaleX: 0.7 + 0.3 * on.get() }] }));
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * on.get() }] }));
  const Icon = tab.icon;
  const ink = theme.onHero;
  return (
    <Pressable testID={tab.testID} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: active }}
      accessibilityLabel={tab.badge ? `${tab.label}، ${tab.badge} بانتظاركِ` : tab.label}
      style={({ pressed }) => ({ flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.78 : 1 })}>
      <View style={{ width: 56, height: 30, alignItems: "center", justifyContent: "center" }}>
        <Animated.View pointerEvents="none" style={[{ position: "absolute", width: 56, height: 30, borderRadius: 15,
          backgroundColor: theme.brandSoft }, pill]} />
        <Animated.View style={lift}>
          <Icon size={22} color={ink} strokeWidth={active ? 2.2 : 1.7} />
        </Animated.View>
        {!!tab.badge && <CountBadge count={tab.badge} tone="gold" style={{ top: -2, left: 8 }} />}
      </View>
      <T size={11.5} bold={active} center color={ink} style={{ marginTop: 2, opacity: active ? 1 : 0.74 }} numberOfLines={1}>{width / fontScale < 360 && tab.compactLabel ? tab.compactLabel : tab.label}</T>
    </Pressable>
  );
}

export function ActionTabBar<K extends string>({ tabs, value, onChange, action, bottomInset = 0, onHaptic, testID }: ActionTabBarProps<K>) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const press = useSharedValue(1);
  const ring = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    ring.set(withSequence(withTiming(1.12, { duration: 420, easing: out }), withTiming(1, { duration: 520, easing: out })));
  }, [reduced, ring]);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: ring.get() }], opacity: 2 - ring.get() * 1.4 }));
  const pick = (key: K) => { if (key !== value) onHaptic?.(); onChange(key); };
  const Action = action.icon;
  const side = (list: readonly ActionTab<K>[]) => list.map((tab) => <TabButton key={tab.key} tab={tab} active={tab.key === value} onPress={() => pick(tab.key)} />);
  return (
    <View testID={testID} accessibilityRole="tablist" style={{ backgroundColor: theme.heroFrom, paddingBottom: Math.max(bottomInset, 6),
      borderRadius: theme.radius.lg, borderTopWidth: theme.heroEdge ? 1 : 0, borderColor: theme.heroEdge }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "flex-end", paddingHorizontal: 6, paddingTop: 4 }}>
        {side(tabs.slice(0, 2))}
        <View style={{ flex: 1.1, alignItems: "center" }}>
          <Animated.View pointerEvents="none" style={[{ position: "absolute", top: -26, width: 64, height: 64, borderRadius: 32,
            borderWidth: 2, borderColor: theme.gold }, ringStyle]} />
          <Pressable testID={action.testID} accessibilityRole="button" accessibilityLabel={action.label} accessibilityHint={action.hint}
            onPressIn={() => press.set(reduced ? 1 : withTiming(0.94, { duration: 90 }))}
            onPressOut={() => press.set(reduced ? 1 : withTiming(1, { duration: duration.feedback, easing: out }))}
            onPress={() => { onHaptic?.(); action.onPress(); }} hitSlop={6}>
            <Animated.View style={[{ marginTop: -26, width: 64, height: 64, borderRadius: 32, backgroundColor: theme.gold,
              alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: theme.heroFrom }, pressStyle]}>
              <Action size={28} color={theme.onGold ?? "#14301f"} strokeWidth={2.4} />
            </Animated.View>
          </Pressable>
          <T size={11.5} bold center color={theme.onHero} style={{ marginTop: 2 }} numberOfLines={1}>{action.label}</T>
        </View>
        {side(tabs.slice(2, 4))}
      </View>
    </View>
  );
}
