// A short lit note that glows again and again inside a card (owner, 2 December 2026: «شرح بسيط مضاء ويتوهج بشكل متكرر
// بمستطيل كل طريقة دفع يوضح موضوع رسوم التحصيل»). It is the one looping motion outside waiting states, by the owner's
// decision: it keeps a money fact in view while a choice is being made.
//
// Motion map (every value is from ./motion):
//   - The note is lit at rest: its soft tone fill, a hairline of its tone and a dot of its tone.
//   - Behind it a halo of the same shape breathes: opacity 0 → 0.28 → 0 and scale 0.97 → 1.03 → 0.97, 1600ms each way
//     (duration.breathe, ease.breathe), with no pause, so it reads as a glow and not as a blink. The dot breathes with it
//     (scale 1 → 1.3). Opacity and transform only, on the native driver.
//   - Notes that mount together glow together.
// Reduced motion: the note stays lit with a still halo at 0.18; nothing moves.
import React, { useEffect, useRef } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme, type UITheme } from "./theme";
import { T, rtlRow } from "./internal";

export type GlowTone = "gold" | "success" | "info";

function toneOf(theme: UITheme, tone: GlowTone) {
  if (tone === "success") return { fill: theme.successSoft, ink: theme.success, glow: theme.success };
  if (tone === "info") return { fill: theme.infoSoft, ink: theme.info, glow: theme.info };
  return { fill: theme.goldSoft, ink: theme.goldInk, glow: theme.gold };
}

export function GlowNote({ text, tone = "gold", style, testID }: { text: string; tone?: GlowTone; style?: StyleProp<ViewStyle>; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const c = toneOf(theme, tone);
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { breath.setValue(0.65); return; }
    breath.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
      Animated.timing(breath, { toValue: 0, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced, breath]);
  const halo = breath.interpolate({ inputRange: [0, 1], outputRange: [0, 0.28] });
  const grow = breath.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.03] });
  const dot = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] });
  return (
    <View testID={testID} style={[{ alignSelf: "flex-end", maxWidth: "100%", marginTop: 6 }, style]}>
      <Animated.View pointerEvents="none" aria-hidden testID={testID ? testID + "-halo" : undefined}
        style={{ position: "absolute", top: -3, bottom: -3, left: -3, right: -3, borderRadius: theme.radius.sm + 3, backgroundColor: c.glow,
          opacity: halo, transform: [{ scale: reduced ? 1 : grow }] }} />
      <View style={{ ...rtlRow, gap: 7, minHeight: 26, paddingVertical: 3, paddingHorizontal: 10, borderRadius: theme.radius.sm,
        backgroundColor: c.fill, borderWidth: 1, borderColor: c.glow }}>
        <Animated.View aria-hidden style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.glow, transform: [{ scale: reduced ? 1 : dot }] }} />
        <T bold size={12.5} color={c.ink} style={{ flexShrink: 1 }}>{text}</T>
      </View>
    </View>
  );
}
