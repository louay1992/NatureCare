// Small shared pieces of the shipping screens: the reduced-motion switch, haptics, what rises into place, and press feedback. FieldError,
// PillButton and usePress are only for the older money screens that still call them.
import React, { type ReactNode } from "react";
import { Animated, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { L, Landing, LeafButton, useLeaf, useReduceMotion } from "@naturecare/ui";
import { useMotion } from "./primitives";
import { useAnimatedValue } from "./animation";
import { shippingMotion } from "./ShippingMotion";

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

/** Rises (or fades) into place once. `instant`: already in place (content that arrives with its container's own motion). */
export function Reveal({ children, delay = 0, kind = "rise", ms = shippingMotion.stage.in, instant = false }: { children: ReactNode; delay?: number; kind?: "rise" | "fade"; ms?: number; instant?: boolean }) {
  const still = useStill() || instant;
  return <Landing play={!still} from={kind === "rise" ? { y: 16 } : "fade"} ms={ms} delay={delay}>{children}</Landing>;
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

/** What is wrong with a field, said under it once. */
export function FieldError({ message }: { message: string }) {
  const c = useLeaf();
  if (!message) return null;
  return <Reveal kind="fade"><L selectable size={14} weight={700} color={c.red} accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ marginTop: 4 }}>{message}</L></Reveal>;
}

/** The kit's small button by the names the older screens call it. */
export function PillButton({ kind = "primary", grow, ...props }: { label: string; onPress: () => void; icon?: string; kind?: "primary" | "outline" | "danger"; disabled?: boolean; busy?: boolean; testID?: string; grow?: boolean }) {
  return <LeafButton {...props} size="small" kind={kind === "primary" ? "main" : kind === "danger" ? "danger" : "second"} style={{ flexGrow: grow ? 1 : 0 }} />;
}
