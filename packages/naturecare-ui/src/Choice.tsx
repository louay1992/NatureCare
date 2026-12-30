// One choice among a few cards (delivery mode, payment method). Each card is a radio: the ring on the start side (right
// in RTL) fills with a small pop when chosen, the card's edge and tint follow, and a press sinks it slightly. A card can
// be unavailable with its reason written under it, and can carry a lit, glowing money fact (GlowNote). Reduced motion
// shows the chosen state, and the press sink, at once.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { GlowNote, type GlowTone } from "./GlowNote";

export type ChoiceOption<K extends string> = {
  key: K;
  title: string;
  detail?: string;
  /** Short value on the end side (left), e.g. «+1,500 ل.س». */
  note?: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Why the card cannot be chosen now (shown instead of `detail`). */
  reason?: string;
  /** A short money fact lit inside the card that glows again and again (the collection fee of each payment method). */
  glow?: { text: string; tone?: GlowTone };
  testID?: string;
};

export function ChoiceCards<K extends string>({ label, options, value, onChange, testID }: {
  label: string; options: ChoiceOption<K>[]; value: K | null; onChange: (key: K) => void; testID?: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID} style={{ gap: 8 }}>
      {options.map((option) => <ChoiceCard key={option.key} option={option} active={option.key === value} onPress={() => onChange(option.key)} />)}
    </View>
  );
}

function ChoiceCard<K extends string>({ option, active, onPress }: { option: ChoiceOption<K>; active: boolean; onPress: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const on = useRef(new Animated.Value(active ? 1 : 0)).current;
  const dot = useRef(new Animated.Value(active ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { on.setValue(active ? 1 : 0); dot.setValue(active ? 1 : 0); return; }
    Animated.timing(on, { toValue: active ? 1 : 0, duration: duration.feedback, easing: ease.inOut, useNativeDriver: false }).start();
    Animated.timing(dot, { toValue: active ? 1 : 0, duration: active ? duration.enter : duration.exit, easing: active ? ease.pop : ease.out, useNativeDriver: native }).start();
  }, [active, reduced, on, dot]);
  const sink = (to: number, ms: number) => pressTo(press, to, ms, reduced);
  const border = on.interpolate({ inputRange: [0, 1], outputRange: [theme.frame ?? theme.line, theme.brand] });
  const fill = on.interpolate({ inputRange: [0, 1], outputRange: [theme.surface, theme.brandSoft] });
  const faded = option.disabled ? 0.55 : 1;
  return (
    <Animated.View style={{ transform: [{ scale: press }], opacity: faded }}>
      <Pressable testID={option.testID} accessibilityRole="radio" accessibilityLabel={[option.title, option.note, option.reason ?? option.detail, option.glow?.text].filter(Boolean).join("، ")}
        accessibilityState={{ checked: active, disabled: !!option.disabled }} aria-checked={active} disabled={option.disabled}
        onPressIn={() => sink(0.98, duration.press)} onPressOut={() => sink(1, duration.feedback)} onPress={onPress}>
        <Animated.View style={{ minHeight: 64, paddingVertical: 12, paddingHorizontal: 14, borderRadius: theme.radius.md,
          borderWidth: 1.5, borderColor: border, backgroundColor: fill, justifyContent: "center" }}>
          <View style={{ ...rtlRow, gap: 12 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: active ? theme.brand : theme.frame ? theme.fieldLine ?? theme.line : theme.line, alignItems: "center", justifyContent: "center" }}>
              <Animated.View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: theme.brandFill ?? theme.brand, transform: [{ scale: dot }], opacity: dot }} />
            </View>
            {option.icon ? <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: active ? theme.window ?? theme.surface : theme.surfaceAlt, alignItems: "center", justifyContent: "center" }}>{option.icon}</View> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold size={15}>{option.title}</T>
              {!!(option.reason ?? option.detail) && <T size={12.5} color={option.reason ? theme.warning : theme.inkSoft}>{option.reason ?? option.detail}</T>}
            </View>
            {!!option.note && <T bold size={13} color={active ? theme.brand : theme.inkSoft} style={{ flexShrink: 0 }}>{option.note}</T>}
          </View>
          {/* The lit note spans the card under the row, so a short sentence stays on one line on a narrow phone. */}
          {!!option.glow && <GlowNote text={option.glow.text} tone={option.glow.tone} style={{ marginTop: 10 }} testID={option.testID ? option.testID + "-glow" : undefined} />}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
