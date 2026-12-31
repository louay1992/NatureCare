// Choosing a whole number of units (pieces, shares): minus and plus on the sides, and the figure itself in the middle
// as a box she can type in. The box has a fixed width and tabular figures, so the row never shifts as the number grows
// or shrinks; a step makes the figure tick a few pixels in the direction of the change (120 ms) and never changes the
// value itself. Typing is reported as typed (the app decides what is allowed and says why); the buttons stay inside
// the bounds and switch off at each end. Reduced motion: the figure changes with no tick, and
// a +/- dips at once under the finger instead of easing there (pressTo).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { HapticHandler } from "./haptics";
import { T, rtlRow, touch, useType } from "./internal";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion } from "./theme";
import { selectWritten } from "./written";

export type CountStepperProps = {
  /** null while the box is empty. */
  value: number | null;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
  /** What is being counted, for screen readers («عدد القطع»). */
  label: string;
  /** Shown under the figure («قطعة»). */
  unit?: string;
  disabled?: boolean;
  invalid?: boolean;
  onHaptic?: HapticHandler;
  inputRef?: React.ComponentProps<typeof TextInput>["ref"];
  onFocus?: () => void;
  testID?: string;
};

/** The whole number she typed, in either digits, cut at `max` figures. */
export const toDigits = (text: string, max = 5) => text.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/\D/g, "").slice(0, max);

export function CountStepper({ value, min, max, onChange, label, unit, disabled = false, invalid = false, onHaptic, inputRef, onFocus, testID }: CountStepperProps) {
  const { theme, px } = useType();
  const reduced = useReduceMotion();
  const tick = useRef(new Animated.Value(0)).current;
  const [focused, setFocused] = useState(false);
  const shown = useRef(value);
  useEffect(() => {
    const before = shown.current;
    shown.current = value;
    if (reduced || focused || before == null || value == null || before === value) return;
    // Up: the new figure arrives from below; down: from above.
    tick.setValue(value > before ? 7 : -7);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [value, reduced, focused, tick]);
  const current = value ?? min;
  const canLess = !disabled && current > min, canMore = !disabled && (value == null || current < max);
  const step = (by: number) => {
    const next = value == null ? min : Math.min(Math.max(current + by, min), Math.max(min, max));
    if (next !== value) { onHaptic?.("selection"); onChange(next); }
  };
  const edge = invalid ? theme.danger : focused ? theme.brand : theme.fieldLine ?? theme.line;
  const side = (kind: "less" | "more") => {
    const enabled = kind === "less" ? canLess : canMore;
    return <StepButton kind={kind} enabled={enabled} label={kind === "less" ? `إنقاص ${label}` : `زيادة ${label}`} onPress={() => step(kind === "less" ? -1 : 1)}
      testID={testID ? `${testID}-${kind}` : undefined} />;
  };
  return (
    <View testID={testID} style={[rtlRow, { justifyContent: "center", gap: 14 }]}>
      {side("more")}
      <View style={{ alignItems: "center", gap: 2 }}>
        <View style={{ width: 112, height: 60, borderRadius: theme.radius.md, borderWidth: focused || invalid ? 2 : 1, borderColor: edge, backgroundColor: theme.window ?? theme.surface,
          alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <Animated.View style={{ alignSelf: "stretch", opacity: tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
            <TextInput ref={inputRef} testID={testID ? testID + "-input" : undefined} value={value == null ? "" : String(value)} editable={!disabled}
              onChangeText={(text) => { const digits = toDigits(text); onChange(digits ? Number(digits) : null); }}
              {...selectWritten(() => { setFocused(true); onFocus?.(); })} onBlur={() => setFocused(false)}
              keyboardType="number-pad" inputMode="numeric" maxLength={5} returnKeyType="done"
              accessibilityLabel={label} accessibilityHint={`من ${min} إلى ${max}`} maxFontSizeMultiplier={1.25}
              style={{ height: 58, padding: 0, textAlign: "center", color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
                fontSize: px(26), fontVariant: ["tabular-nums"], writingDirection: "ltr" }} />
          </Animated.View>
        </View>
        {!!unit && <T size={12} color={theme.inkSoft} center>{unit}</T>}
      </View>
      {side("less")}
    </View>
  );
}

function StepButton({ kind, enabled, label, onPress, testID }: { kind: "less" | "more"; enabled: boolean; label: string; onPress: () => void; testID?: string }) {
  const { theme } = useType();
  const reduced = useReduceMotion();
  const press = useRef(new Animated.Value(1)).current;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !enabled }} disabled={!enabled} onPress={onPress} hitSlop={6}
      onPressIn={() => pressTo(press, 0.95, duration.press, reduced)}
      onPressOut={() => pressTo(press, 1, duration.feedback, reduced)}>
      <Animated.View style={{ width: touch + 8, height: touch + 8, borderRadius: (touch + 8) / 2, alignItems: "center", justifyContent: "center",
        backgroundColor: kind === "more" ? theme.brandFill ?? theme.brand : theme.brandSoft, opacity: enabled ? 1 : 0.4, transform: [{ scale: press }] }}>
        <Svg width={22} height={22} viewBox="0 0 24 24">
          <Path d={kind === "more" ? "M12 5 V19 M5 12 H19" : "M5 12 H19"} stroke={kind === "more" ? theme.onBrand : theme.brand} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}
