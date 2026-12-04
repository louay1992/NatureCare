// A code she has to carry to another app (a transfer destination, a reference): shown in readable groups, left to
// right, selectable, with one action beside it.
// - mode "copy": the app really copies (`onCopy`) and says whether it worked; the icon becomes a check with «تم النسخ»,
//   then returns after 1.6 s (development plan §8). A failed copy says so and leaves the code selectable.
// - mode "share": the app has no clipboard; the action is called «مشاركة», opens what `onCopy` opens (the system sheet)
//   and never claims a copy. The code stays selectable.
// A long code takes its own line above the action, so it wraps between its groups, not inside a squeezed column.
// Reduced motion: the label and icon change without the pop.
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

export function CopyCode({ label, code, onCopy, mode = "copy", copyLabel = mode === "share" ? "مشاركة" : "نسخ", copiedLabel = "تم النسخ",
  failedLabel = mode === "share" ? "تعذّرت المشاركة. اضغطي مطوّلاً على الرمز لتحديده." : "تعذّر النسخ. اضغطي مطوّلاً على الرمز لتحديده.", hint, testID }: {
  label: string; code: string; onCopy: (code: string) => boolean | Promise<boolean>; mode?: "copy" | "share"; copyLabel?: string; copiedLabel?: string; failedLabel?: string; hint?: string; testID?: string;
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
    // Sharing is not copying: a sheet that opened says nothing about the clipboard, so nothing is claimed.
    if (ok && mode === "share") { setState("idle"); return; }
    setState(ok ? "copied" : "failed");
    if (ok && !reduced) {
      pop.setValue(0.8);
      Animated.timing(pop, { toValue: 1, duration: duration.enter, easing: ease.pop, useNativeDriver: native }).start();
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1600 : 4000);
  };
  const copied = state === "copied";
  const shown = readableCode(code);
  const long = shown.length > 16;
  return (
    <View testID={testID} style={{ gap: 6 }}>
      <T size={12} color={theme.inkSoft}>{label}</T>
      <View style={[long ? { alignItems: "stretch" } : rtlRow, { gap: long ? 6 : 10, borderRadius: theme.radius.md, borderWidth: 1, borderColor: copied ? theme.success : theme.fieldLine ?? theme.line, backgroundColor: theme.surface,
        paddingLeft: long ? 14 : 6, paddingRight: 14, paddingVertical: long ? 10 : 6 }]}>
        <T selectable testID={testID ? testID + "-value" : undefined} size={19} bold accessibilityLabel={`${label}: ${code.split("").join(" ")}`}
          style={[long ? null : { flex: 1, minWidth: 0 }, { textAlign: "left", writingDirection: "ltr", letterSpacing: 0.6, lineHeight: 30 }]}>{shown}</T>
        <Pressable testID={testID ? testID + "-copy" : undefined} accessibilityRole="button" accessibilityLabel={copied ? copiedLabel : `${copyLabel} ${label}`} accessibilityLiveRegion="polite"
          onPress={() => void copy()} hitSlop={4}
          onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.96, duration: duration.press, useNativeDriver: native }).start(); }}
          onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}>
          <Animated.View style={[rtlRow, { gap: 6, minHeight: touch, minWidth: 92, justifyContent: "center", paddingHorizontal: 12, borderRadius: theme.radius.sm,
            backgroundColor: copied ? theme.successSoft : theme.brandSoft, transform: [{ scale: Animated.multiply(press, pop) }] }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              {copied
                ? <Path d="M5 12.5 L10 17.5 L19 7" stroke={theme.success} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                : mode === "share"
                ? <Path d="M12 15 V4 M7.5 8 L12 3.5 L16.5 8 M5 12.5 V18 A2 2 0 0 0 7 20 H17 A2 2 0 0 0 19 18 V12.5" stroke={theme.brand} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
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
