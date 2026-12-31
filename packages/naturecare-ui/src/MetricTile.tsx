// A figure of a dashboard (the supervisor's home): its name, the value as the app formats it, one line of context, and
// where it leads. Tapping it opens the list behind it with the matching filter (owner's brief: «المؤشر يفتح القائمة
// بالفلتر المطابق»). The value never changes colour by itself; only `tone` says good, attention or problem.
//
// Motion map: tiles enter one after another (opacity and 10pt rise, 220ms, ease.out, 45ms apart by `index`) when the
// screen first shows; a new value replaces the old with a short fade (140ms). Press: 97% (90ms). Reduced motion: none.
import React, { useEffect, useRef } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useReduceMotion, useUITheme, meaningColors, type Meaning } from "./theme";
import { T } from "./internal";

const out = Easing.bezier(0.23, 1, 0.32, 1);

export type MetricTileProps = {
  label: string;
  value: string;
  /** One short line under the value: the period, a count, what is still expected. */
  note?: string;
  tone?: Meaning;
  /** The value read aloud when the text is not enough (a currency, a hidden amount). */
  spokenValue?: string;
  onPress?: () => void;
  hint?: string;
  index?: number;
  /** The amount hidden by her «إخفاء المبالغ». */
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function MetricTile({ label, value, note, tone, spokenValue, onPress, hint, index = 0, hidden, style, testID }: MetricTileProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const swap = useSharedValue(1);
  const press = useSharedValue(1);
  const last = useRef(value);
  useEffect(() => { if (!reduced) enter.set(withDelay(index * 45, withTiming(1, { duration: 220, easing: out }))); }, [reduced, index, enter]);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (reduced) return;
    swap.set(0.35);
    swap.set(withTiming(1, { duration: 140, easing: out }));
  }, [value, reduced, swap]);
  const body = useAnimatedStyle(() => ({ opacity: enter.get(), transform: [{ translateY: 10 * (1 - enter.get()) }, { scale: press.get() }] }));
  const figure = useAnimatedStyle(() => ({ opacity: swap.get() }));
  const accent = tone ? meaningColors(theme, tone) : null;
  const shown = hidden ? "••••" : value;
  const content = (
    <Animated.View style={[{ backgroundColor: theme.surface, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.frame ?? theme.line,
      padding: theme.density === "compact" ? 12 : 14, minHeight: 92, gap: 4 }, body]}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6 }}>
        {accent && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: accent.ink }} />}
        <T size={13} color={theme.inkSoft} numberOfLines={2} style={{ flex: 1 }}>{label}</T>
      </View>
      <Animated.View style={figure}>
        <T size={21} bold color={theme.ink} numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ["tabular-nums"] }}>{shown}</T>
      </Animated.View>
      {!!note && <T size={12} color={theme.inkSoft} numberOfLines={2}>{note}</T>}
    </Animated.View>
  );
  const spoken = `${label}: ${hidden ? "مخفي" : spokenValue ?? value}${note ? "، " + note : ""}`;
  if (!onPress) return <View testID={testID} style={[{ flex: 1 }, style]} accessible accessibilityLabel={spoken}>{content}</View>;
  return (
    <Pressable testID={testID} style={[{ flex: 1 }, style]} accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={hint}
      onPressIn={() => press.set(reduced ? 1 : withTiming(0.97, { duration: 90 }))}
      onPressOut={() => press.set(reduced ? 1 : withTiming(1, { duration: 160, easing: out }))} onPress={onPress}>
      {content}
    </Pressable>
  );
}
