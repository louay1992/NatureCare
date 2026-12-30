// The empty and error states of a data screen: an icon tile, one title, one line of help and exactly one next action.
// Problem panels are announced politely; empty panels are not. The panel rises in once when it appears (it replaces a
// skeleton or a list), and reduced motion shows it in place. The app passes its own icon (lucide) and its own button.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { Text } from "./internal";
import { landRun } from "./readableFade";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type StatePanelTone = "neutral" | "gold" | "problem";

export function StatePanel({ icon, title, body, tone = "neutral", action, testID }: {
  icon?: ReactNode; title: string; body?: string; tone?: StatePanelTone; action?: ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { enter.setValue(1); return; }
    const run = Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => enter.setValue(1), duration.enter);
  }, [reduced, enter]);
  const tile = { neutral: theme.brandSoft, gold: theme.goldSoft, problem: theme.dangerSoft }[tone];
  const scale = theme.textScale ?? 1;
  const pad = theme.density === "compact" ? 20 : 24;
  return (
    <Animated.View testID={testID} accessibilityLiveRegion={tone === "problem" ? "polite" : "none"}
      style={{ alignItems: "center", gap: 12, paddingVertical: pad, paddingHorizontal: 16, borderRadius: theme.radius.lg, borderCurve: "continuous", borderWidth: 1,
        borderColor: theme.line, backgroundColor: theme.surface, opacity: enter,
        transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
      {!!icon && <View accessible={false} importantForAccessibility="no-hide-descendants"
        style={{ width: 60, height: 60, borderRadius: theme.radius.md, borderCurve: "continuous", backgroundColor: tile, alignItems: "center", justifyContent: "center" }}>{icon}</View>}
      <Text accessibilityRole="header" selectable={tone === "problem"} maxFontSizeMultiplier={1.6}
        style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: Math.round(18 * scale),
          lineHeight: Math.round(28 * scale), textAlign: "center", writingDirection: "rtl" }}>{title}</Text>
      {!!body && <Text selectable={tone === "problem"} maxFontSizeMultiplier={1.6}
        style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: Math.round(14 * scale), lineHeight: Math.round(23 * scale),
          textAlign: "center", writingDirection: "rtl", maxWidth: 420 }}>{body}</Text>}
      {!!action && <View style={{ alignSelf: "stretch", alignItems: "center", paddingTop: 4 }}>{action}</View>}
    </Animated.View>
  );
}
