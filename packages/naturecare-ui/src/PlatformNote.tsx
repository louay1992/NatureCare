// What this device does differently, said and designed instead of a dead control or a silent gap (owner's quality bar:
// no rigid or default windows, every journey designed). One card: an icon tile, a title, one line of why and what to do
// here instead, optional numbered steps and the card's own actions. The marketer web build uses it where the phone app
// does something a browser cannot: Meta's consent inside the Facebook app, device protection, delivery tracking on the
// lock screen.
//
// Motion map (values from ./motion): the card rises in once when it appears (8px, duration.enter, ease.out, opacity), and
// its steps follow one after the other (duration.stagger apart) so the path reads in order. Opacity and transform only.
// Reduced motion: everything is in place at once.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme, type UITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { arabicDigits } from "./steps";

export type PlatformNoteTone = "gold" | "brand" | "info";
/** The step's number, written as the kit's Stepper writes it, so the kit numbers steps one way. */
const numeral = arabicDigits;

function tileOf(theme: UITheme, tone: PlatformNoteTone) {
  return tone === "brand" ? theme.brandSoft : tone === "info" ? theme.infoSoft : theme.goldSoft;
}

export function PlatformNote({ icon, title, body, steps = [], tone = "gold", children, testID }: {
  /** The app's own icon (lucide), drawn in the tile; colour it with the tone's ink. */
  icon?: ReactNode; title: string; body?: string;
  /** The path to take here instead, in order. */
  steps?: string[];
  tone?: PlatformNoteTone;
  /** The card's actions or controls (a switch row, a button). */
  children?: ReactNode;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const count = steps.length;
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const lines = useRef<Animated.Value[]>([]).current;
  while (lines.length < count) lines.push(new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    const all = [enter, ...lines.slice(0, count)];
    if (reduced) { all.forEach((value) => value.setValue(1)); return; }
    const run = Animated.stagger(duration.stagger, all.map((value) =>
      Animated.timing(value, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native })));
    return landRun(run, () => all.forEach((value) => value.setValue(1)), duration.stagger * count + duration.enter);
  }, [reduced, enter, lines, count]);
  const rise = (value: Animated.Value) => ({ opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] });
  const pad = theme.density === "compact" ? 14 : 16;
  return (
    <Animated.View testID={testID} style={[{ gap: 12, padding: pad, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.line,
      backgroundColor: theme.surface }, rise(enter)]}>
      <View style={{ ...rtlRow, alignItems: "flex-start", gap: 12 }}>
        {!!icon && <View accessible={false} importantForAccessibility="no-hide-descendants"
          style={{ width: 44, height: 44, borderRadius: theme.radius.md, backgroundColor: tileOf(theme, tone), alignItems: "center", justifyContent: "center" }}>{icon}</View>}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T bold size={16} accessibilityRole="header">{title}</T>
          {!!body && <T size={14} color={theme.inkSoft}>{body}</T>}
        </View>
      </View>
      {count > 0 && <View style={{ gap: 8 }} accessibilityRole="list">
        {steps.map((step, index) => <Animated.View key={step} accessibilityRole={"listitem" as never} style={[{ ...rtlRow, alignItems: "flex-start", gap: 10 }, rise(lines[index])]}>
          <View aria-hidden style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
            <T bold size={13} color={theme.brand} center>{numeral(index + 1)}</T>
          </View>
          <T size={14} style={{ flex: 1, minWidth: 0 }}>{step}</T>
        </Animated.View>)}
      </View>}
      {children}
    </Animated.View>
  );
}
