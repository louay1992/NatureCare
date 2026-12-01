// Status badge with four meanings only: done, attention, problem and information. Colour is never the only signal:
// every badge carries its word and, optionally, its state icon. A badge whose label changes pops once.
import React, { useEffect, useRef } from "react";
import { Animated, Text } from "react-native";
import { StateGlyph } from "./StateGlyph";
import { duration, ease, native } from "./motion";
import { meaningColors, useReduceMotion, useUITheme, type Meaning } from "./theme";

export function MeaningBadge({ label, meaning, icon = false, testID }: { label: string; meaning: Meaning; icon?: boolean; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) return;
    pop.setValue(0.86);
    Animated.timing(pop, { toValue: 1, duration: duration.feedback, easing: ease.pop, useNativeDriver: native }).start();
  }, [label, meaning, reduced, pop]);
  const c = meaningColors(theme, meaning);
  return (
    <Animated.View testID={testID} accessible accessibilityLabel={label}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, alignSelf: "flex-start", backgroundColor: c.fill,
        borderRadius: 999, paddingHorizontal: 10, minHeight: 26, transform: [{ scale: pop }] }}>
      {icon && <StateGlyph meaning={meaning} size={14} play={false} />}
      <Text numberOfLines={1} style={{ color: c.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : "700", fontSize: 12, lineHeight: 18, writingDirection: "rtl" }}>{label}</Text>
    </Animated.View>
  );
}
