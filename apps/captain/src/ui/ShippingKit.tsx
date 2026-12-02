// Small shared pieces of the officer's shipping UI (sheet, receipt capture, share): the reduced-motion switch, haptics,
// the rise-in wrapper, press feedback, field label/error and the pill button. Transform/opacity use the native driver.
import React, { useEffect, type ReactNode } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ease, useReduceMotion } from "@naturecare/ui";
import { Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { NatureLogoLoader, shippingMotion } from "./ShippingMotion";

export const native = Platform.OS !== "web";

/** True when no motion should play: the app preference or the system setting. */
export function useStill() {
  const motion = useMotion();
  const kit = useReduceMotion();
  return !motion || kit;
}

export const buzz = (kind: "select" | "success" | "error") => {
  if (!native) return;
  const run = kind === "select" ? Haptics.selectionAsync() : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  void run.catch(() => {});
};

/** Content that arrives: rises 16dp (or only fades) while it fades in, after an optional delay. */
/** Rises (or fades) into place once. `instant`: already in place (content that arrives with its container's own motion). */
export function Reveal({ children, delay = 0, kind = "rise", ms = shippingMotion.stage.in, instant = false }: { children: ReactNode; delay?: number; kind?: "rise" | "fade"; ms?: number; instant?: boolean }) {
  const still = useStill() || instant;
  const t = useAnimatedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) { t.setValue(1); return; }
    const run = Animated.timing(t, { toValue: 1, duration: ms, delay, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [still, t, delay, ms]);
  return (
    <Animated.View style={{ opacity: t, transform: kind === "rise" ? [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] : [] }}>
      {children}
    </Animated.View>
  );
}

/** Press feedback shared by rows and buttons: scale 1 -> .96 -> 1 (spring), or only a dimmer face without motion. */
export function usePress() {
  const motion = useMotion();
  const scale = useAnimatedValue(1);
  return {
    scale,
    handlers: {
      onPressIn: () => { if (motion) Animated.timing(scale, { toValue: 0.96, duration: shippingMotion.press, useNativeDriver: native }).start(); },
      onPressOut: () => { Animated.spring(scale, { toValue: 1, speed: 30, bounciness: 8, useNativeDriver: native }).start(); },
    },
  };
}

export function FieldLabel({ children, optional }: { children: string; optional?: boolean }) {
  const { s } = useTheme();
  return <Text style={[s.muted, { fontWeight: "700", marginBottom: 4 }]}>{optional ? `${children} (اختياري)` : children}</Text>;
}

/** The single inline error of a field (or card). Announced once as an alert. */
export function FieldError({ message }: { message: string }) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <Reveal kind="fade">
      <Text selectable accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.red, fontSize: 13, marginTop: 4 }}>{message}</Text>
    </Reveal>
  );
}

/** A 48dp pill button: filled (the action colour), outline, or danger-outline. `busy` swaps the icon for the emblem loader. */
export function PillButton({ label, onPress, icon, kind = "primary", disabled, busy, testID, grow }: {
  label: string; onPress: () => void; icon?: string; kind?: "primary" | "outline" | "danger"; disabled?: boolean; busy?: boolean; testID?: string; grow?: boolean;
}) {
  const { colors } = useTheme();
  const still = useStill();
  const press = usePress();
  const filled = kind === "primary";
  const ink = filled ? "#fff" : kind === "danger" ? colors.red : colors.primary;
  return (
    <Animated.View style={{ flexGrow: grow ? 1 : 0, flexShrink: 1, transform: still ? [] : [{ scale: press.scale }] }}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }} disabled={disabled || busy}
        onPressIn={press.handlers.onPressIn} onPressOut={press.handlers.onPressOut} onPress={onPress}
        style={({ pressed }) => ({ minHeight: 48, borderRadius: 24, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 6,
          backgroundColor: filled ? colors.action : colors.card, borderWidth: filled ? 0 : 1, borderColor: kind === "danger" ? colors.red : colors.border,
          opacity: disabled ? 0.5 : still && pressed ? 0.85 : 1 })}>
        {busy ? <NatureLogoLoader variant="fetch" size={22} label={label} /> : icon ? <Icon name={icon} size={20} color={ink} /> : null}
        <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 15, color: ink, flexShrink: 1, textAlign: "center" }}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Row({ children, wrap, gap = 8 }: { children: ReactNode; wrap?: boolean; gap?: number }) {
  return <View style={{ flexDirection: "row-reverse", alignItems: "center", gap, flexWrap: wrap ? "wrap" : "nowrap" }}>{children}</View>;
}
