// What he writes in. A field is the only thing of the design with an edge: an edge means «write here». Its name stands over it, what helps or
// what is wrong stands under it, in words.
import React, { startTransition, useEffect, useOptimistic, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { rtlRow } from "../internal";
import { native } from "../motion";
import { useReduceMotion, useUITheme } from "../theme";
import { alpha, useLeaf } from "./colors";
import { sizeWithin, widthOf } from "./figures";
import { FIELD, leaf } from "./shape";
import { L, LeafIcon, useLetters } from "./text";

type Written = React.Ref<React.ElementRef<typeof TextInput>>;
export type FieldProps = Omit<TextInputProps, "style"> & {
  label?: string; /** Said by a screen reader when nothing is written over the field. */ name?: string; help?: string; error?: string; /** Its edge says no, and the words stand elsewhere (two fields refused together). */ wrong?: boolean;
  /** Figures: large, in the middle, from the left. */ figures?: boolean; /** A number or a secret written from the left, at the size of words. */ ltr?: boolean; optional?: boolean; unit?: string;
  /** Inside the field, at its far end. */ end?: React.ReactNode; icon?: string; style?: StyleProp<ViewStyle>; ref?: Written;
};
export function Field({ label, name, help, error, wrong, figures, ltr, optional, unit, end, icon, style, multiline, onFocus, onBlur, editable = true, ref, ...input }: FieldProps) {
  const c = useLeaf(), theme = useUITheme(), scale = theme.textScale ?? 1, phone = Math.min(1.2, useLetters() / scale), [on, setOn] = useState(false), [room, setRoom] = useState(0);
  // An amount stands whole: in a narrow field, or with large letters, it is written smaller and never loses a figure at the edge.
  const figure = figures && room > 8 ? sizeWithin(widthOf(input.value || input.placeholder || "0"), room - 4, 24, scale * phone) : 24;
  const edge = error || wrong ? c.red : on ? c.action : c.field, size = (figures ? figure : 16) * scale;
  return (
    <View style={style}>
      {!!label && <L weight={700} style={{ marginBottom: 6 }}>{label}{optional ? <L color={c.muted} size={13}>{"، اختياري"}</L> : null}</L>}
      <View style={[rtlRow, { minHeight: multiline ? 92 : 54, borderRadius: FIELD, borderWidth: 1.5, borderColor: edge, backgroundColor: editable ? c.bg : c.wash, paddingHorizontal: 16, gap: 10, alignItems: multiline ? "flex-start" : "center",
        boxShadow: on ? `0px 0px 0px 4px ${alpha(error || wrong ? c.red : c.action, 0.16)}` : undefined }]}>
        {!!icon && <LeafIcon name={icon} size={21} color={c.muted} />}
        <TextInput {...input} ref={ref} multiline={multiline} editable={editable} accessibilityLabel={input.accessibilityLabel ?? name ?? label} accessibilityHint={error || help}
          placeholderTextColor={c.muted} selectionColor={c.action} maxFontSizeMultiplier={figures ? 1.2 : undefined} onLayout={figures ? (event) => { setRoom(event.nativeEvent.layout.width); input.onLayout?.(event); } : input.onLayout}
          onFocus={(event) => { setOn(true); onFocus?.(event); }} onBlur={(event) => { setOn(false); onBlur?.(event); }}
          style={{ flex: 1, minWidth: 0, minHeight: multiline ? 88 : 50, paddingVertical: multiline ? 12 : 6, paddingHorizontal: 0, color: c.text, fontSize: size, fontFamily: figures ? theme.font.bold : theme.font.regular, fontWeight: "normal",
            textAlign: figures ? "center" : ltr ? "left" : "right", writingDirection: figures || ltr ? "ltr" : "rtl", textAlignVertical: multiline ? "top" : "center", lineHeight: multiline ? size * 1.6 : undefined, ...({ outlineStyle: "none" } as object) }} />
        {!!unit && <L color={c.muted} size={14} style={{ flexShrink: 0 }}>{unit}</L>}
        {end}
      </View>
      {error ? <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 4 }}>{error}</L> : !!help && <L size={13} color={c.muted} style={{ marginTop: 4 }}>{help}</L>}
    </View>
  );
}

/** Looks for something in the page under it. `quiet`: a page that is a search first (every section, the settings) shows it as a leaf, and its edge comes when he writes.
 *  What he writes stands in it at once; what is found follows when the phone has a moment, so that no letter waits for a long list. */
export function SearchField({ value, onChange, label, placeholder, testID, autoFocus, end, onSubmit, quiet, ref }: { quiet?: boolean; value: string; onChange: (text: string) => void; label: string; placeholder?: string; testID?: string; autoFocus?: boolean; end?: React.ReactNode; onSubmit?: () => void; ref?: Written }) {
  const c = useLeaf(), theme = useUITheme(), scale = theme.textScale ?? 1, [on, setOn] = useState(false), [written, show] = useOptimistic(value);
  const write = (text: string) => startTransition(() => { show(text); onChange(text); });
  return (
    <View style={[rtlRow, { minHeight: 50, paddingRight: 16, paddingLeft: 4, gap: 8, borderWidth: 1.5, borderColor: on ? c.action : quiet ? "transparent" : c.field, backgroundColor: quiet && !on ? c.wash : c.bg, boxShadow: on ? `0px 0px 0px 4px ${alpha(c.action, 0.16)}` : undefined }, leaf("track")]}>
      <LeafIcon name="search" size={21} color={c.muted} />
      <TextInput ref={ref} testID={testID} accessibilityLabel={label} placeholder={placeholder ?? label} placeholderTextColor={c.muted} selectionColor={c.action} value={written} onChangeText={write} autoFocus={autoFocus} returnKeyType="search" onSubmitEditing={onSubmit}
        onFocus={() => setOn(true)} onBlur={() => setOn(false)}
        style={{ flex: 1, minWidth: 0, minHeight: 46, padding: 0, color: c.text, fontSize: 16 * scale, fontFamily: theme.font.regular, textAlign: "right", writingDirection: "rtl", ...({ outlineStyle: "none" } as object) }} />
      {!!written && <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => write("")} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}><LeafIcon name="x" size={19} color={c.muted} /></Pressable>}
      {end}
    </View>
  );
}

/** A number the customer or the administration gives him, one figure in each leaf. */
export function CodeField({ label, value, onChange, length, error, help, onFull, testID, editable = true, autoFocus }: { label: string; value: string; onChange: (code: string) => void; length: number; error?: string; help?: string; onFull?: (code: string) => void; testID?: string; editable?: boolean; autoFocus?: boolean }) {
  const c = useLeaf(), reduced = useReduceMotion(), [on, setOn] = useState(false), shake = useRef(new Animated.Value(0)).current, input = useRef<React.ElementRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!error) return;
    AccessibilityInfo.announceForAccessibility(error);
    if (reduced) return;
    const run = Animated.timing(shake, { toValue: 1, duration: 360, easing: Easing.linear, useNativeDriver: native });
    run.start(({ finished }) => { if (finished) shake.setValue(0); });
    return () => { run.stop(); shake.setValue(0); };
  }, [error, reduced, shake]);
  const code = value.slice(0, length);
  return (
    <View>
      <L weight={700} style={{ marginBottom: 6 }}>{label}</L>
      <Animated.View style={{ direction: "ltr", maxWidth: 360, width: "100%", alignSelf: "center", transform: [{ translateX: shake.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -8, 7, -5, 3, 0] }) }] }}>
        <View style={{ flexDirection: "row", gap: 9 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {Array.from({ length }, (_, i) => {
            const filled = !!code[i], here = on && i === Math.min(code.length, length - 1);
            return (
              <View key={i} style={{ flex: 1, height: 62, alignItems: "center", justifyContent: "center", borderRadius: 22, borderBottomRightRadius: 7, backgroundColor: filled ? c.action : c.tint, borderWidth: 2, borderColor: error ? c.red : here ? c.action : "transparent" }}>
                <L weight={800} size={27} color={filled ? "#FFFFFF" : c.text} maxFontSizeMultiplier={1.2} style={{ lineHeight: undefined }}>{code[i] ?? ""}</L>
              </View>
            );
          })}
        </View>
        <TextInput ref={input} testID={testID} accessibilityLabel={`${label}، ${length} أرقام`} accessibilityHint={error || help} value={code} editable={editable} autoFocus={autoFocus} keyboardType="number-pad" autoComplete="one-time-code" maxLength={length} caretHidden
          onFocus={() => setOn(true)} onBlur={() => setOn(false)} onChangeText={(text) => { const next = text.replace(/\D/g, "").slice(0, length); onChange(next); if (next.length === length && next !== code) onFull?.(next); }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.011, color: "transparent", fontSize: 16, ...({ outlineStyle: "none" } as object) }} />
      </Animated.View>
      {error ? <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 6 }}>{error}</L> : !!help && <L size={13} color={c.muted} style={{ marginTop: 6 }}>{help}</L>}
    </View>
  );
}

/** How many: from the right, fewer, the number, more. */
export function Quantity({ value, shown = value.toLocaleString("en-US"), onChange, min = 0, max, label, busy, testID }: { value: number; /** As it is written: «05» of the minutes. */ shown?: string; onChange: (value: number) => void; min?: number; max?: number; label: string; busy?: boolean; testID?: string }) {
  const c = useLeaf();
  const side = (icon: string, name: string, next: number, locked: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name} ${label}`} accessibilityState={{ disabled: locked }} disabled={locked} onPress={() => onChange(next)} testID={testID && `${testID}-${icon}`} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({ width: 49, height: 50, alignItems: "center", justifyContent: "center", opacity: locked ? 0.35 : pressed ? 0.6 : 1 })}><LeafIcon name={icon} size={20} /></Pressable>
  );
  return (
    <View accessibilityLabel={label} style={[rtlRow, { height: 50, backgroundColor: c.tint, alignSelf: "flex-start" }, leaf("key")]}>
      {side("minus", "إنقاص", value - 1, !!busy || value <= min)}
      <View testID={testID} accessible accessibilityLabel={`${label}: ${shown}`} style={{ minWidth: 44, height: 42, paddingHorizontal: 6, borderRadius: 14, backgroundColor: c.paper, alignItems: "center", justifyContent: "center" }}><L weight={700} size={17} maxFontSizeMultiplier={1.2} style={{ lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{shown}</L></View>
      {side("plus", "زيادة", value + 1, !!busy || (max !== undefined && value >= max))}
    </View>
  );
}
