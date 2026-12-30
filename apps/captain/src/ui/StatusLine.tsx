// What an order still waits for, under it: one quiet line with its sign and its words, no box of its own. It opens what can be done about it.
import React, { useEffect } from "react";
import { Animated, Platform, View } from "react-native";
import { L, LeafIcon, useLeaf } from "@naturecare/ui";
import { Lit } from "@naturecare/ui/src/leaf/press";
import { toneOf, type LeafTone } from "@naturecare/ui/src/leaf/colors";
import { useAnimatedValue } from "./animation";
import { useMotion } from "./base";

const native = Platform.OS !== "web";
export function StatusLine({ icon, tone, title, lines = [], label, hint, end = "leftArrow", onPress, testID, says }: {
  icon: string; tone: LeafTone; title: string; lines?: string[]; label: string; hint?: string; end?: string; onPress: () => void; testID?: string; /** Moves its sign once when this changes. */ says: string;
}) {
  const c = useLeaf(), motion = useMotion(), nudge = useAnimatedValue(0), ink = toneOf(c, tone).ink;
  useEffect(() => {
    if (!motion) { nudge.setValue(0); return; }
    nudge.setValue(1);
    Animated.spring(nudge, { toValue: 0, delay: 200, speed: 14, bounciness: 6, useNativeDriver: native }).start();
  }, [says, motion, nudge]);
  return (
    <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} past={8} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 5 }}>
      <Animated.View style={{ transform: [{ translateX: nudge.interpolate({ inputRange: [0, 1], outputRange: [0, 8] }) }] }}><LeafIcon name={icon} size={20} color={ink} /></Animated.View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <L size={14} weight={700} color={ink} style={{ lineHeight: undefined }}>{title}</L>
        {lines.map((line) => <L key={line} size={13} color={c.muted} numberOfLines={2} style={{ marginTop: 2, lineHeight: undefined }}>{line}</L>)}
      </View>
      <LeafIcon name={end} size={17} color={c.field} />
    </Lit>
  );
}
