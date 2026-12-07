// Product options (phase 3): choosing a family's option on the product page and the quick-add sheet, and the hint of
// them on a catalogue card. One component for both looks: colour circles when the options have colours, text chips
// otherwise. The choice is one indicator that glides from the old option to the new (220ms, the kit's arrival curve,
// on Reanimated: the UI thread on the phones); reduced motion moves it at once. An option out of stock stays in its
// place, dimmed (a slash across its circle, its chip's word struck), cannot be chosen, and says why: in its spoken name
// and in the line under the row. Tags and circles never animate on their own: only the choice moves.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, View, type LayoutChangeEvent, type LayoutRectangle, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { HapticHandler } from "./haptics";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T } from "./internal";
import { withAlpha } from "./color";

export type PickerOption = {
  id: string;
  /** The option's value («100 مل», «وردي»). */
  label: string;
  /** #RRGGBB, drawn as a circle. */
  swatch?: string | null;
  /** Out of stock: shown, dimmed, not choosable. */
  disabled?: boolean;
  testID?: string;
};

/** The glide: the kit's arrival curve over 220ms. */
export const pickerTiming = { glide: 220 } as const;
const arrive = Easing.bezier(0.23, 1, 0.32, 1);
const SWATCH = 36, TOUCH = 48;

export function OptionPicker({ name, options, value, onChange, note, onHaptic, testID, style }: {
  /** What the options are («الحجم», «اللون»): the group's name and the heading's first word. */
  name: string;
  options: PickerOption[];
  value?: string;
  onChange: (id: string) => void;
  /** A line under the row (why some options are dimmed: «نفد حالياً: 250 مل»). */
  note?: string;
  onHaptic?: HapticHandler;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const colours = options.some((o) => !!o.swatch);
  const chosen = options.find((o) => o.id === value);
  // Where each option sits in the row (relative to it), so the indicator can travel between them.
  const frames = useRef(new Map<string, LayoutRectangle>());
  const [laid, setLaid] = useState(0);
  const x = useSharedValue(0), y = useSharedValue(0), w = useSharedValue(0), h = useSharedValue(0), shown = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    const f = value ? frames.current.get(value) : undefined;
    if (!f) { shown.set(0); return; }
    const move = placed.current && !reduced;
    const to = (sv: typeof x, v: number) => sv.set(move ? withTiming(v, { duration: pickerTiming.glide, easing: arrive }) : v);
    to(x, f.x); to(y, f.y); to(w, f.width); to(h, f.height);
    shown.set(1);
    placed.current = true;
  }, [value, laid, reduced, x, y, w, h, shown]);
  const indicator = useAnimatedStyle(() => ({
    opacity: shown.get(), width: w.get(), height: h.get(), transform: [{ translateX: x.get() }, { translateY: y.get() }],
  }));
  const measure = (id: string) => (e: LayoutChangeEvent) => {
    const f = e.nativeEvent.layout;
    const before = frames.current.get(id);
    frames.current.set(id, f);
    if (!before || before.x !== f.x || before.y !== f.y || before.width !== f.width || before.height !== f.height) setLaid((n) => n + 1);
  };
  // The choice is an outline and a light tint: the filled brand tone stays for the page's main button (60/30/10).
  return (
    <View style={[{ gap: 8 }, style]} testID={testID}>
      <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
        <T size={14} color={theme.inkSoft}>{name}:</T>
        <T size={14} bold color={theme.ink} testID={testID ? testID + "-chosen" : undefined}>{chosen?.label ?? "اختاري"}</T>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={name} style={[rtlRow, { flexWrap: "wrap", gap: colours ? 4 : 8 }]}>
        {/* The choice: a ring round a circle, or a tinted pill under a chip's word. Childless and out of flow, so its
            size may move with it without laying the row out again. */}
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0 }, colours
          ? { borderRadius: TOUCH / 2, borderWidth: 2, borderColor: theme.brand }
          : { borderRadius: 999, borderWidth: 1.5, borderColor: theme.brand, backgroundColor: withAlpha(theme.brand, 0.1) }, indicator]} />
        {options.map((o) => {
          const selected = o.id === value;
          const spoken = o.label + (o.disabled ? "، نفد من المخزون" : "");
          return (
            <Pressable key={o.id} testID={o.testID ?? "option-" + o.id} onLayout={measure(o.id)} disabled={o.disabled}
              accessibilityRole="radio" accessibilityLabel={spoken} accessibilityState={{ checked: selected, disabled: !!o.disabled }} aria-checked={selected}
              onPress={() => { if (!selected) { onHaptic?.("selection"); onChange(o.id); } }}
              style={({ pressed }) => [colours
                ? { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }
                : { minHeight: 44, paddingHorizontal: 16, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: selected ? "transparent" : theme.line },
                { opacity: o.disabled ? 0.42 : 1, transform: [{ scale: pressed && !o.disabled ? 0.96 : 1 }] }]}>
              {colours ? (
                <View style={{ width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2, backgroundColor: o.swatch ?? theme.surfaceAlt,
                  borderWidth: 1, borderColor: withAlpha(theme.ink, 0.16), alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                  {!o.swatch && <T size={12} bold color={theme.inkSoft}>{o.label.slice(0, 1)}</T>}
                  {/* Out of stock: a slash across the circle, in the page's ink (not colour alone). */}
                  {o.disabled && <View style={{ position: "absolute", width: SWATCH * 1.3, height: 2, backgroundColor: theme.ink, transform: [{ rotate: "-45deg" }] }} />}
                </View>
              ) : (
                <T size={14} bold={selected} color={selected ? theme.brand : theme.ink}
                  style={o.disabled ? { textDecorationLine: "line-through" } : undefined}>{o.label}</T>
              )}
            </Pressable>
          );
        })}
      </View>
      {!!note && <T size={12.5} color={theme.inkSoft} testID={testID ? testID + "-note" : undefined}>{note}</T>}
    </View>
  );
}

/** A catalogue card's hint of a family: «N خيارات» and up to a few colour dots, then «+N». Still, never animated. */
export function OptionSwatches({ count, swatches, more = 0, size = 12, testID, style }: {
  /** «3 خيارات», from the app's words. */
  count: string;
  swatches: string[];
  more?: number;
  size?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  if (!count) return null;
  // The words first (read first, right to left), then the colours and how many more: «6 خيارات ●●●● +2».
  return (
    <View style={[rtlRow, { gap: 6, minWidth: 0 }, style]} testID={testID} accessible accessibilityLabel={count}>
      <T size={11.5} color={theme.inkSoft} numberOfLines={1} style={{ flexShrink: 1 }}>{count}</T>
      {swatches.length > 0 && (
        <View style={[rtlRow, { gap: 0 }]}>
          {swatches.map((c, i) => (
            <View key={c + i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c, borderWidth: 1.5, borderColor: theme.surface,
              marginRight: i === 0 ? 0 : -3 }} />
          ))}
          {more > 0 && <T size={11} color={theme.inkSoft} style={{ marginRight: 4 }}>{"\u2066+" + more + "\u2069"}</T>}
        </View>
      )}
    </View>
  );
}
