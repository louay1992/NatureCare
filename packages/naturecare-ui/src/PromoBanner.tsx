// The catalogue's one banner (owner's brief, 5 December 2026): a wide card close to both edges. In right-to-left the
// words and a small filled button take the right half and the picture (a pack or a collection) the left half, over a
// warm gradient from the theme's accent with a soft glow and three short rays behind the picture. The whole card is one
// button that opens exactly what it shows. It settles in once when it first appears (the picture from the left, the
// words fading up); reduced motion draws it at once. Press: a 98% dip.
import React, { useEffect, useRef, type ReactNode } from "react";
import { Animated, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { withAlpha } from "./color";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T } from "./internal";

export function PromoBanner({ eyebrow, title, body, action, art, onPress, height, style, testID }: {
  /** A short real fact above the title (a category, «حملة»). */
  eyebrow?: string;
  /** Up to two lines. */
  title: string;
  /** One supporting line from the collection or product, when it has one. */
  body?: string;
  /** The button's words («اكتشفي المجموعة»، «عرض المنتج»). */
  action: string;
  /** The picture, drawn in the left half. */
  art: ReactNode;
  onPress: () => void;
  height: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { enter.setValue(1); return; }
    const run = Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [reduced, enter]);
  const corner = theme.radius.lg;
  const fill = theme.brandFill ?? theme.brand;
  const compact = height < 190;
  // A phone turned sideways: the eyebrow, the title and the button only (the body is in the accessibility label).
  const tight = height < 150;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={[eyebrow, title, body, action].filter(Boolean).join("، ")} onPress={onPress}
      style={({ pressed }) => [{ height, borderRadius: corner, overflow: "hidden", transform: [{ scale: pressed && !reduced ? 0.985 : 1 }] }, style]}>
      <LinearGradient colors={[theme.goldSoft, withAlpha(theme.goldSoft, 0.55), theme.surface]} locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      {/* The glow and the rays sit behind the picture (the left half in right-to-left). */}
      <View pointerEvents="none" style={{ position: "absolute", left: -height * 0.18, top: height * 0.12, width: height * 1.05, height: height * 1.05,
        borderRadius: height, backgroundColor: withAlpha(theme.gold, 0.28) }} />
      <Svg pointerEvents="none" width={44} height={36} viewBox="0 0 44 36" style={{ position: "absolute", left: "37%", top: height * 0.1 }}>
        {["M8 26 L2 32", "M18 18 L16 8", "M28 22 L38 14"].map((d) => <Path key={d} d={d} stroke={theme.gold} strokeWidth={3.2} strokeLinecap="round" />)}
      </Svg>
      <View style={[rtlRow, { flex: 1, alignItems: "stretch" }]}>
        <Animated.View style={{ flex: 1.05, paddingRight: compact ? 14 : 18, paddingLeft: 6, paddingVertical: tight ? 8 : compact ? 12 : 18, justifyContent: "center", gap: tight ? 2 : compact ? 4 : 6,
          opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
          {!!eyebrow && <T size={12} bold numberOfLines={1} color={theme.goldInk}>{eyebrow}</T>}
          <T size={compact ? 19 : 21} bold numberOfLines={2} style={{ lineHeight: compact ? 26 : 29 }} color={theme.ink}>{title}</T>
          {!!body && !tight && <T size={13} numberOfLines={compact ? 1 : 2} style={{ lineHeight: 19 }} color={theme.inkSoft}>{body}</T>}
          <View style={[rtlRow, { alignSelf: "flex-end", marginTop: tight ? 2 : compact ? 4 : 8, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: fill, gap: 6 }]}>
            <T size={13} bold numberOfLines={1} color={theme.onBrand}>{action}</T>
            <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="M19 12 H5 M11 6 L5 12 L11 18" stroke={theme.onBrand} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
          </View>
        </Animated.View>
        <Animated.View style={{ flex: 0.95, opacity: enter, transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] }}>
          {art}
        </Animated.View>
      </View>
    </Pressable>
  );
}
