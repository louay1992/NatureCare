// The store as an animated button (owner, 2 December 2026: «زر متجرك animated logo تفاعلي» in place of an initial that
// said nothing). The NatureCare emblem assembles on first sight and hands over to the store's own logo; a press squeezes
// it and lights a gold ring, and the ring settles as the finger lifts. A label says where it leads.
import React, { useRef } from "react";
import { Animated, Pressable, View, type ImageSourcePropType } from "react-native";
import Svg, { Path } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { digits, rtlRow, T } from "./internal";

export function StoreButton({ image, label = "متجرك", hint, badge = 0, onPress, testID }: {
  image?: ImageSourcePropType; label?: string; hint?: string; badge?: number; onPress: () => void; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const press = useRef(new Animated.Value(0)).current;
  const to = (v: number, ms: number) => {
    if (reduced) { press.setValue(v); return; }
    Animated.timing(press, { toValue: v, duration: ms, easing: ease.out, useNativeDriver: native }).start();
  };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + (badge ? `، ${digits(badge)}` : "")} accessibilityHint={hint}
      onPress={onPress} onPressIn={() => to(1, duration.press)} onPressOut={() => to(0, duration.feedback)} hitSlop={4}>
      <Animated.View style={[rtlRow, { gap: 8, minHeight: 48, paddingStart: 4, paddingEnd: 12, borderRadius: 24, backgroundColor: theme.surface,
        borderWidth: 1, borderColor: theme.line, transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) }],
        shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 }]}>
        <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
          <Animated.View pointerEvents="none" style={{ position: "absolute", width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: theme.gold,
            opacity: press, transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.08] }) }] }} />
          <View style={{ width: 36, height: 36, borderRadius: 18, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft }}>
            <AnimatedLogo size={36} image={image} label="" />
          </View>
          {badge > 0 && (
            <View style={{ position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
              backgroundColor: theme.danger, borderWidth: 2, borderColor: theme.surface }}>
              <T size={10} bold center fixed color="#FFFFFF" style={{ lineHeight: 13 }}>{badge > 9 ? "9+" : digits(badge)}</T>
            </View>
          )}
        </View>
        <T size={14} bold fixed numberOfLines={1}>{label}</T>
        <Svg width={14} height={14} viewBox="0 0 24 24"><Path d="M15 5 L8 12 L15 19" stroke={theme.inkSoft} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
      </Animated.View>
    </Pressable>
  );
}
