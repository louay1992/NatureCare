// The NatureCare Plus mark (owner's decision, 1 December 2026): the original NatureCare logo — the shared emblem the
// captain app already draws (kit AnimatedLogo, static) and its "NatureCare" wordmark — with the word «Plus» smaller
// above the wordmark. Never redrawn, never a "+". The lockup is set as the hub footer sets the logo: the emblem at the
// reading start (right) and the wordmark after it, with «Plus» over the wordmark's end beside the emblem.
// Motion: once per app run, «Plus» rises 4 points and fades in (240 ms, ease-out, 140 ms after the screen) so the new
// name is noticed without blocking anything; afterwards, and with reduced motion, it is simply there.
import React, { useEffect, useState } from "react";
import { Animated, Platform, Text as NativeText, View } from "react-native";
import { AnimatedLogo as KitLogo, ease } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { useMotion, useTheme } from "./primitives";

const native = Platform.OS !== "web";
// The wordmark is Latin: the system sans in bold, as NatureCare is written in the console and the hub footer.
const latin = Platform.select({ android: "sans-serif", ios: "System", default: 'Roboto, "Segoe UI", Arial, sans-serif' });
let introduced = false;

export function PlusMark({ size = 30, inverse = false, testID = "plus-mark" }: {
  /** Height of the emblem; the words scale with it. */
  size?: number;
  /** On a dark band (the navy summary): white wordmark and the theme's gold «Plus». */
  inverse?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const [play] = useState(() => motion && !introduced);
  const rise = useAnimatedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    introduced = true;
    const a = Animated.timing(rise, { toValue: 1, duration: 240, delay: 140, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, rise]);
  const word = inverse ? "#FFFFFF" : colors.text;
  const plus = inverse ? colors.accent : colors.primary;
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel="NatureCare Plus"
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: Math.round(size * 0.3) }}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <KitLogo size={size} active={false} label="" />
      </View>
      <View style={{ alignItems: "flex-end" }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Animated.View style={{ opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>
          <NativeText allowFontScaling={false} style={{ fontFamily: latin, fontWeight: "700", fontSize: Math.round(size * 0.36), lineHeight: Math.round(size * 0.42),
            letterSpacing: size * 0.04, color: plus, marginBottom: -Math.round(size * 0.04) }}>Plus</NativeText>
        </Animated.View>
        <NativeText allowFontScaling={false} style={{ fontFamily: latin, fontWeight: "700", fontSize: Math.round(size * 0.58), lineHeight: Math.round(size * 0.7),
          letterSpacing: -size * 0.018, color: word }}>NatureCare</NativeText>
      </View>
    </View>
  );
}
