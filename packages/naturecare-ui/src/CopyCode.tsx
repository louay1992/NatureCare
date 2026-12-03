// A code she has to carry to another app (a transfer destination, a reference): shown in readable groups, left to
// right, selectable, with a copy button that answers the tap (development plan §8: the copy icon becomes a check with
// «تم النسخ», then returns after 1.6 s). The app does the copying (`onCopy`) and says whether it worked; a failed copy
// says so and leaves the code selectable. Reduced motion: the label and icon change without the pop.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { T, rtlRow, touch } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

/** Groups of four, for reading aloud and comparing: «ABCD 1234 EF». Codes with their own separators are kept as they are. */
export function readableCode(code: string): string {
  const text = code.trim();
  if (!text || /[\s\-_.:/]/.test(text) || text.length <= 6) return text;
  return text.replace(/(.{4})(?=.)/g, "$1 ");
}

export function CopyCode({ label, code, onCopy, copyLabel = "نسخ", copiedLabel = "تم النسخ", failedLabel = "تعذّر النسخ. اضغطي مطوّلاً على الرمز لتحديده.", hint, testID }: {
  label: string; code: string; onCopy: (code: string) => boolean | Promise<boolean>; copyLabel?: string; copiedLabel?: string; failedLabel?: string; hint?: string; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const pop = useRef(new Animated.Value(1)).current;
  const press = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    let ok = false;
    try { ok = await onCopy(code); } catch { ok = false; }
    setState(ok ? "copied" : "failed");
    if (ok && !reduced) {
      pop.setValue(0.8);
      Animated.timing(pop, { toValue: 1, duration: duration.enter, easing: ease.pop, useNativeDriver: native }).start();
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1600 : 4000);
  };
  const copied = state === "copied";
  return (
    <View testID={testID} style={{ gap: 6 }}>
      <T size={12} color={theme.inkSoft}>{label}</T>
      <View style={[rtlRow, { gap: 10, borderRadius: theme.radius.md, borderWidth: 1, borderColor: copied ? theme.success : theme.fieldLine ?? theme.line, backgroundColor: theme.surface,
        paddingLeft: 6, paddingRight: 14, paddingVertical: 6 }]}>
        <T selectable testID={testID ? testID + "-value" : undefined} size={19} bold accessibilityLabel={`${label}: ${code.split("").join(" ")}`}
          style={{ flex: 1, minWidth: 0, textAlign: "left", writingDirection: "ltr", letterSpacing: 0.6, lineHeight: 30 }}>{readableCode(code)}</T>
        <Pressable testID={testID ? testID + "-copy" : undefined} accessibilityRole="button" accessibilityLabel={copied ? copiedLabel : `${copyLabel} ${label}`} accessibilityLiveRegion="polite"
          onPress={() => void copy()} hitSlop={4}
          onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.96, duration: duration.press, useNativeDriver: native }).start(); }}
          onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}>
          <Animated.View style={[rtlRow, { gap: 6, minHeight: touch, minWidth: 92, justifyContent: "center", paddingHorizontal: 12, borderRadius: theme.radius.sm,
            backgroundColor: copied ? theme.successSoft : theme.brandSoft, transform: [{ scale: Animated.multiply(press, pop) }] }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              {copied
                ? <Path d="M5 12.5 L10 17.5 L19 7" stroke={theme.success} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                : <><Rect x={9} y={9} width={11} height={11} rx={2.5} stroke={theme.brand} strokeWidth={2} fill="none" />
                  <Path d="M5 15 V6.5 A2.5 2.5 0 0 1 7.5 4 H15" stroke={theme.brand} strokeWidth={2} strokeLinecap="round" fill="none" /></>}
            </Svg>
            <T size={13} bold fixed color={copied ? theme.success : theme.brand}>{copied ? copiedLabel : copyLabel}</T>
          </Animated.View>
        </Pressable>
      </View>
      {state === "failed" ? <T size={12} color={theme.danger} accessibilityLiveRegion="polite">{failedLabel}</T> : !!hint && <T size={12} color={theme.inkSoft}>{hint}</T>}
    </View>
  );
}
