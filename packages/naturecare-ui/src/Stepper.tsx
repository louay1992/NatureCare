// A connected step indicator for multi-step flows (checkout, goal wizard, transfers). Steps run right to left; the
// connecting line fills toward the current step, finished steps turn into drawn checks, and the current step pulses
// once when it becomes current. Labels wrap to two lines rather than truncating Arabic words. When the steps have no room
// for their names (a narrow screen, large text: steps.ts), the track folds into «الخطوة ٢ من ٤», the current step's name
// and a segmented bar whose current segment fills in; going back is then the step's own «رجوع».
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, useWindowDimensions } from "react-native";
import { Text } from "./internal";
import { arabicDigits, stepCaption, stepCompact } from "./steps";
import { StateGlyph } from "./StateGlyph";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export function Stepper({ steps, current, onStep }: { steps: string[]; current: number; onStep?: (index: number) => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const progress = useRef(new Animated.Value(current)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { progress.setValue(current); return; }
    Animated.timing(progress, { toValue: current, duration: duration.enter, easing: ease.out, useNativeDriver: false }).start();
    pulse.setValue(0.85);
    Animated.timing(pulse, { toValue: 1, duration: duration.enter, easing: ease.pop, useNativeDriver: native }).start();
  }, [current, reduced, progress, pulse]);
  const last = Math.max(1, steps.length - 1);
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const compact = stepCompact(width, steps.length, Math.max(fontScale || 1, theme.textScale ?? 1));
  const value = { min: 1, max: steps.length, now: current + 1, text: `${stepCaption(current, steps.length)}: ${steps[current] || ""}` };
  const measure = (w: number) => { if (Math.abs(w - width) > 1) setWidth(w); };
  // The aria props as well: react-native-web ignores the accessibilityValue object, so on the web the track said nothing.
  const aria = { "aria-valuemin": value.min, "aria-valuemax": value.max, "aria-valuenow": value.now, "aria-valuetext": value.text };
  if (compact) {
    return (
      <View testID="step-track" accessibilityRole="progressbar" accessibilityValue={value} {...aria} accessibilityLabel={value.text}
        onLayout={(e) => measure(e.nativeEvent.layout.width)} style={{ paddingVertical: 6, gap: 8 }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <Text style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 15, lineHeight: 22, writingDirection: "rtl", flexShrink: 1 }}>{steps[current]}</Text>
          <Text style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: 12, lineHeight: 18, writingDirection: "rtl" }}>{stepCaption(current, steps.length)}</Text>
        </View>
        <View style={{ flexDirection: "row-reverse", gap: 4 }}>
          {steps.map((label, i) => (
            <View key={label + i} style={{ flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: i < current ? theme.brand : theme.line }}>
              {i === current && <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: theme.brand,
                width: progress.interpolate({ inputRange: [current - 1, current], outputRange: ["0%", "100%"], extrapolate: "clamp" }) }} />}
            </View>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View testID="step-track" accessibilityRole="progressbar" accessibilityValue={value} {...aria}
      onLayout={(e) => measure(e.nativeEvent.layout.width)} style={{ paddingVertical: 6 }}>
      <View style={{ position: "absolute", top: 6 + 15, right: `${50 / steps.length}%`, left: `${50 / steps.length}%`, height: 3, borderRadius: 2, backgroundColor: theme.line }}>
        <Animated.View style={{ position: "absolute", right: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: theme.brand,
          width: progress.interpolate({ inputRange: [0, last], outputRange: ["0%", "100%"], extrapolate: "clamp" }) }} />
      </View>
      <View style={{ flexDirection: "row-reverse" }}>
        {steps.map((label, i) => {
          const done = i < current, active = i === current;
          return (
            <Pressable key={label + i} disabled={!onStep || i >= current} onPress={() => onStep?.(i)} accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: !onStep || i >= current }} accessibilityLabel={`${label}${done ? "، مكتملة" : active ? "، الحالية" : ""}`}
              // Only a step she can go back to (one before the current) is enabled, so only it dims under the finger; a
              // disabled Pressable never reports pressed. The current step is not a way back: its press used to dim it and
              // call onStep(current), which the checkout (Cart) ignores, so it answered a touch that did nothing. An
              // instant style switch, so reduced motion has nothing to calm.
              style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 6, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
              <Animated.View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center",
                backgroundColor: done ? theme.successSoft : active ? theme.brand : theme.surface,
                borderWidth: done || active ? 0 : 2, borderColor: theme.line, transform: [{ scale: active ? pulse : 1 }] }}>
                {done ? <StateGlyph meaning="done" size={22} /> :
                  <Text style={{ color: active ? theme.onBrand : theme.inkSoft, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 14 }}>{arabicDigits(i + 1)}</Text>}
              </Animated.View>
              <Text numberOfLines={2} style={{ color: active ? theme.ink : theme.inkSoft, fontFamily: active ? theme.font.bold : theme.font.regular,
                fontWeight: active && !theme.font.bold ? "700" : undefined, fontSize: 12, lineHeight: 17, textAlign: "center", writingDirection: "rtl", paddingHorizontal: 2 }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
