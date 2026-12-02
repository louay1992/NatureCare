// «3 تغييرات · تجاهل · مراجعة» (development plan §4, «المظهر 2»; owner, 2 December 2026: in every setting that needs
// a confirmation). A sticky bar at the foot of a settings surface while her choices differ from what is applied.
// Nothing applies until she reviews and confirms; the surface may preview live meanwhile.
//
// Motion map (durations from ./motion):
//   - The bar rises in once (240ms, ease out) when the first change appears, and sinks away faster (160ms, ease in)
//     when the last one is taken back. Further changes only pop the count (1.18 for 90ms, back in 160ms).
//   - Its buttons press down to 0.97 and spring back.
//   - A review row arrives 45ms after the one above it (220ms, ease out). The host animates its exit and the reflow.
// Reduced motion: the bar and rows appear and go at once; the count does not pop.
// Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { changesCount, type Change } from "./draft";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T, touch } from "./internal";

/** `#rrggbb` with an alpha; any other colour is returned as it is. */
function alpha(color: string, a: number) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function Press({ label, onPress, disabled, style, children }: { label: string; onPress: () => void; disabled?: boolean; style: object; children: ReactNode }) {
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number, ms: number) => Animated.timing(scale, { toValue: value, duration: ms, easing: ease.out, useNativeDriver: native }).start();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      onPressIn={() => { if (!reduced) to(0.97, duration.press); }} onPressOut={() => to(1, duration.feedback)}>
      <Animated.View style={[style, { opacity: disabled ? 0.5 : 1, transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Shown while `count` is above zero; `idle` (a short line on how the surface applies) takes its place otherwise.
 * Keep it mounted: it plays its own entrance and exit.
 */
export function ChangesBar({ count, onDiscard, onReview, disabled = false, idle, testID = "changes-bar" }: {
  count: number; onDiscard: () => void; onReview: () => void; disabled?: boolean; idle?: ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [shown, setShown] = useState(count > 0);
  // While sinking away the bar keeps reading the last count, not «0».
  const [label, setLabel] = useState(count);
  const rise = useRef(new Animated.Value(count > 0 ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(count);
  useEffect(() => {
    const before = last.current;
    last.current = count;
    if (count > 0) {
      setLabel(count);
      setShown(true);
      if (before === 0) {
        if (reduced) rise.setValue(1);
        // From where it is: a change made while the bar was sinking away turns it back up without a jump.
        else Animated.timing(rise, { toValue: 1, duration: 240, easing: ease.out, useNativeDriver: native }).start();
      } else if (before !== count && !reduced) {
        Animated.sequence([
          Animated.timing(pop, { toValue: 1.18, duration: 90, easing: ease.out, useNativeDriver: native }),
          Animated.timing(pop, { toValue: 1, duration: 160, easing: ease.out, useNativeDriver: native }),
        ]).start();
      }
    } else if (before > 0) {
      if (reduced) { rise.setValue(0); setShown(false); return; }
      Animated.timing(rise, { toValue: 0, duration: 160, easing: ease.in, useNativeDriver: native }).start(({ finished }) => {
        if (finished && last.current === 0) setShown(false);
      });
    }
  }, [count, reduced, rise, pop]);
  if (!shown) return <>{idle ?? null}</>;
  const fill = theme.brandFill ?? theme.brand;
  const text = changesCount(label);
  return (
    <Animated.View testID={testID} pointerEvents={count > 0 ? "auto" : "none"} style={[rtlRow, {
      gap: 4, backgroundColor: fill, borderRadius: 999, padding: 4, minHeight: touch + 8, opacity: rise,
      transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      shadowColor: "#08341d", shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
    }]}>
      <Animated.View accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={`${text} لم تُعتمد بعد`}
        style={{ minHeight: touch - 8, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, backgroundColor: alpha(theme.onBrand, 0.16), transform: [{ scale: pop }] }}>
        <T size={14} bold color={theme.onBrand} maxFontSizeMultiplier={1.3} numberOfLines={1}>{text}</T>
      </Animated.View>
      <View style={{ flex: 1, minWidth: 0 }} />
      <Press label="تجاهل التغييرات" disabled={disabled} onPress={onDiscard}
        style={{ minHeight: touch, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999 }}>
        <T size={14} bold color={theme.onBrand} maxFontSizeMultiplier={1.3}>تجاهل</T>
      </Press>
      <Press label="مراجعة التغييرات" disabled={disabled} onPress={onReview}
        style={{ minHeight: touch, justifyContent: "center", paddingHorizontal: 20, borderRadius: 999, backgroundColor: theme.onBrand }}>
        <T size={14} bold color={fill} maxFontSizeMultiplier={1.3}>مراجعة</T>
      </Press>
    </Animated.View>
  );
}

/** Undo, drawn for right-to-left: the arrow turns back to the right. */
function UndoGlyph({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path d="M15 14 L20 9 L15 4" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d="M20 9 H9.5 A5.5 5.5 0 0 0 4 14.5 A5.5 5.5 0 0 0 9.5 20 H13" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** One pending change in the review: the label, before (struck) ← after, and its own undo. */
export function ChangeRow({ change, index = 0, onUndo, disabled = false, before, after }: {
  change: Change; index?: number; onUndo: (key: string) => void; disabled?: boolean;
  /** Optional small visuals beside the values (a theme's swatch). */
  before?: ReactNode; after?: ReactNode;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const appear = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { appear.setValue(1); return; }
    const run = Animated.timing(appear, { toValue: 1, duration: 220, delay: index * duration.stagger, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [appear, index, reduced]);
  return (
    <Animated.View accessible accessibilityLabel={`${change.label}: من ${change.before} إلى ${change.after}`}
      style={[rtlRow, { gap: 10, borderWidth: 1, borderColor: theme.line, borderRadius: theme.radius.md, padding: 12, backgroundColor: theme.surface,
        opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} color={theme.inkSoft}>{change.label}</T>
        <View style={[rtlRow, { gap: 8, flexWrap: "wrap", marginTop: 2 }]}>
          <View style={[rtlRow, { gap: 4, flexShrink: 1 }]}>{before}<T numberOfLines={2} color={theme.inkSoft} style={{ textDecorationLine: "line-through", flexShrink: 1 }}>{change.before}</T></View>
          <T color={theme.brand} aria-hidden>←</T>
          <View style={[rtlRow, { gap: 4, flexShrink: 1 }]}>{after}<T bold numberOfLines={2} style={{ flexShrink: 1 }}>{change.after}</T></View>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`التراجع عن تغيير ${change.label}`} disabled={disabled} onPress={() => onUndo(change.key)}
        style={({ pressed }) => ({ width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? theme.brandSoft : theme.surfaceAlt, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <UndoGlyph color={theme.brand} />
      </Pressable>
    </Animated.View>
  );
}
