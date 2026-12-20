// «يكتب…» in a chat header (spec 1.5, C1.5): three dots rising one after another, 120 ms apart, while the peer types, and
// nothing at all once she stops. The loop runs only while the dots are shown (waiting is the one place a loop is allowed,
// motion.ts), on the native driver. Reduced motion: the still word «يكتب…», no dots. Said once to a screen reader.
import React, { useEffect, useState } from "react";
import { Animated, View } from "react-native";
import { ease, native } from "../motion";
import { T, rtlRow } from "../internal";
import { useReduceMotion, useUITheme } from "../theme";

const stagger = 120;
const rise = 280;

export function TypingDots({ label = "يكتب…", color, testID = "typing-dots" }: { label?: string; color?: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const ink = color ?? theme.brand;
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(Animated.stagger(stagger, dots.map((dot) => Animated.sequence([
      Animated.timing(dot, { toValue: 1, duration: rise, easing: ease.out, useNativeDriver: native }),
      Animated.timing(dot, { toValue: 0, duration: rise, easing: ease.out, useNativeDriver: native }),
    ]))));
    loop.start();
    return () => {
      loop.stop();
      dots.forEach((dot) => dot.setValue(0));
    };
  }, [reduced, dots]);
  if (reduced) {
    return <T size={13} color={ink} accessibilityLiveRegion="polite" testID={testID}>{label}</T>;
  }
  return (
    <View style={[rtlRow, { gap: 6 }]} accessible accessibilityLabel={label} accessibilityLiveRegion="polite" testID={testID}>
      <T size={13} color={ink} aria-hidden>{label}</T>
      <View style={[rtlRow, { gap: 3, height: 14 }]} aria-hidden>
        {dots.map((dot, i) => (
          <Animated.View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: ink,
            opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }} />
        ))}
      </View>
    </View>
  );
}
