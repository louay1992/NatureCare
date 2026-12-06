// The filters a list has on, each one a chip that removes itself (the marketer's «طلباتي», owner's request of 6 December
// 2026; ready for the captain's lists). A chip carries its value («المزة», «اليوم») and an ×; screen readers hear what
// pressing it does («إزالة فلتر المنطقة: المزة»). With two filters or more, «مسح الكل» ends the row. Chips wrap onto a
// second line rather than clip (a long area name, the larger text), or sit in one line inside a scrolling rail (`inline`), and each keeps a 48-point target with its hit slop.
//
// Motion map: a chip that arrives (a filter applied from the sheet) fades in from 92% (280ms, ease.out); «مسح الكل»
// follows 45ms later. A removed chip leaves at once: the list under it is already changing, and a fading chip would only
// hold the eye on what is gone. Opacity and scale only, never layout (the chips sit in a list's header, which measures
// itself). Nothing moves on a re-render or a refresh. Reduced motion (the app's or the system's): chips simply appear.
import React, { useEffect } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";

export type FilterChipItem = { key: string; label: string; spoken: string };

const arrive = Easing.bezier(0.16, 1, 0.3, 1);

/** Fades its child in from 92% once, when it mounts. */
function Arrive({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  const reduced = useReduceMotion();
  const [first] = React.useState(reduced ? 1 : 0);
  const shown = useSharedValue(first);
  useEffect(() => {
    if (reduced) { shown.set(1); return; }
    shown.set(withDelay(delay, withTiming(1, { duration: duration.enter, easing: arrive })));
  }, [reduced, delay, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: 0.92 + 0.08 * shown.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function FilterChips({ items, onRemove, onClearAll, clearLabel = "مسح الكل", inline = false, style, testID }: {
  items: readonly FilterChipItem[];
  onRemove: (key: string) => void;
  /** Shown with two chips or more. */
  onClearAll?: () => void;
  clearLabel?: string;
  /** One line that never wraps (inside a horizontal rail, before its other chips). */
  inline?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useUITheme();
  if (!items.length) return null;
  const ink = theme.brandFill ?? theme.brand;
  return (
    <View testID={testID} style={[rtlRow, { flexWrap: inline ? "nowrap" : "wrap", gap: 8 }, style]}>
      {items.map((item) => (
        <Arrive key={item.key}>
          <Pressable accessibilityRole="button" accessibilityLabel={item.spoken} onPress={() => onRemove(item.key)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            style={({ pressed }) => [rtlRow, { gap: 6, minHeight: 36, maxWidth: 260, paddingRight: 12, paddingLeft: 8, borderRadius: 999,
              backgroundColor: theme.brandSoft, borderWidth: 1, borderColor: ink, opacity: pressed ? 0.74 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <T bold size={13} color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{item.label}</T>
            <Svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
              <Path d="M6 6 L18 18 M18 6 L6 18" stroke={ink} strokeWidth={2.4} strokeLinecap="round" fill="none" />
            </Svg>
          </Pressable>
        </Arrive>
      ))}
      {items.length > 1 && onClearAll && (
        <Arrive delay={duration.stagger}>
          <Pressable accessibilityRole="button" accessibilityLabel={clearLabel} onPress={onClearAll} hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: "center", paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
            <T bold size={13} color={ink} style={{ textDecorationLine: "underline" }}>{clearLabel}</T>
          </Pressable>
        </Arrive>
      )}
    </View>
  );
}
