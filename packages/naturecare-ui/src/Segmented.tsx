// A segmented choice for both apps (preferences, periods, filters): up to three short options share one track and a pill
// slides to the chosen one (220ms ease-in-out); each label cross-fades to the on-brand colour as the pill passes under
// it. More options, or long labels, wrap into chips instead of squeezing Arabic words. Reduced motion lands at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T, touch } from "./internal";

export type SegmentOption<K extends string> = { key: K; label: string; accessibilityLabel?: string; testID?: string; disabled?: boolean };

export function Segmented<K extends string>({ label, options, value, onChange, disabled, testID, onDark, maxInTrack = 3, dense, check, shape }: {
  /** The group's accessible name. */
  label: string;
  options: SegmentOption<K>[];
  value: K;
  onChange: (key: K) => void;
  disabled?: boolean;
  testID?: string;
  /** Drawn on a dark brand surface (a hero card): a translucent track and a light pill. */
  onDark?: boolean;
  /** How many short options may share the track before they wrap into chips (four for a period picker). */
  maxInTrack?: number;
  /** A slimmer track for a pinned header (40dp segments): the track's own padding still answers a tap, so each
   * segment keeps a 48dp target. */
  dense?: boolean;
  /** A drawn check beside the chosen label, so the choice never rests on colour alone (the pricing plans). */
  check?: boolean;
  /** The app's own corners for the track and the pill in it (the customer app's leaf); round ends without it. */
  shape?: { track: ViewStyle; pill: ViewStyle };
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((option) => option.key === value));
  const wrap = options.length > maxInTrack || options.some((option) => option.label.length > 15);
  const segment = options.length ? (width - 8) / options.length : 0;
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    if (reduced) { at.setValue(index); return; }
    const run = Animated.timing(at, { toValue: index, duration: 220, easing: ease.inOut, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [index, reduced, at]);
  const last = Math.max(1, options.length - 1);
  const track = onDark ? "rgba(255,255,255,0.14)" : theme.brandSoft;
  const pill = onDark ? theme.surface : theme.brandFill ?? theme.brand;
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={wrap ? [rtlRow, { flexWrap: "wrap", gap: 8 }] : [rtlRow, { padding: 4, borderRadius: 999, backgroundColor: track }, shape?.track]}>
      {!wrap && width > 0 && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 4, bottom: 4, right: 4, width: segment, borderRadius: 999, ...shape?.pill, backgroundColor: pill,
          transform: [{ translateX: at.interpolate({ inputRange: [0, last], outputRange: [0, -last * segment] }) }] }} />
      )}
      {options.map((option, i) => (
        <SegmentButton key={option.key} option={option} index={i} at={at} wrap={wrap} count={options.length} active={i === index} onDark={onDark} dense={dense} check={check} corners={shape?.pill}
          disabled={disabled || option.disabled} onPress={() => { if (i !== index) onChange(option.key); }} />
      ))}
    </View>
  );
}

function Mark({ color }: { color: string }) {
  return <Svg width={15} height={15} viewBox="0 0 24 24" aria-hidden><Path d="M5 12.5 L10 17.5 L19 7" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

function SegmentButton<K extends string>({ option, index, at, wrap, count, active, disabled, onDark, dense, check, corners, onPress }: {
  option: SegmentOption<K>; index: number; at: Animated.Value; wrap: boolean; count: number; active: boolean; disabled?: boolean; onDark?: boolean; dense?: boolean; check?: boolean; corners?: ViewStyle; onPress: () => void;
}) {
  const theme = useUITheme();
  const on = at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [0, 1, 0], extrapolate: "clamp" });
  const off = on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const idle = onDark ? "rgba(255,255,255,0.86)" : theme.brand;
  const chosen = onDark ? theme.brand : theme.onBrand;
  const common = {
    testID: option.testID, accessibilityRole: "radio" as const, accessibilityLabel: option.accessibilityLabel ?? option.label,
    accessibilityState: { checked: active, disabled: !!disabled }, "aria-checked": active, disabled, onPress,
  };
  if (wrap) {
    return (
      <Pressable {...common} style={({ pressed }) => ({
        // Four options sit two by two; otherwise three to a line.
        flexGrow: 1, minWidth: count === 4 ? "45%" : "30%", minHeight: touch, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, ...corners, alignItems: "center", justifyContent: "center",
        backgroundColor: active ? theme.brandFill ?? theme.brand : theme.brandSoft, opacity: disabled ? 0.45 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
      })}>
        <View style={[rtlRow, { gap: 5, justifyContent: "center" }]}>
          {check && active && <Mark color={theme.onBrand} />}
          <T size={14} bold center numberOfLines={2} color={active ? theme.onBrand : theme.brand} style={{ flexShrink: 1 }}>{option.label}</T>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable {...common} hitSlop={dense ? 4 : undefined} style={({ pressed }) => ({ flex: 1, minHeight: dense ? touch - 8 : touch, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 6,
      opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}>
      {/* Stretched, never shrink-wrapped: Android measured the bold Arabic word narrower than it draws and dropped its last
          letter onto a hidden line («الشهر» → «الشه», owner's review, 8 December 2026). */}
      <Animated.View style={{ opacity: off, alignSelf: "stretch" }}><T size={14} bold center numberOfLines={2} color={idle} style={{ alignSelf: "stretch" }}>{option.label}</T></Animated.View>
      <Animated.View pointerEvents="none" style={[rtlRow, { position: "absolute", left: 6, right: 6, top: 0, bottom: 0, gap: 3, alignItems: "center", justifyContent: "center", opacity: on }]}>
        {check && <Mark color={chosen} />}
        <T size={14} bold center numberOfLines={2} color={chosen} style={{ flexShrink: 1 }}>{option.label}</T>
      </Animated.View>
    </Pressable>
  );
}
