// The motion and the brand of the shipping screens: the timing constants, NatureLogoLoader (the shared emblem as save, fetch and done),
// useDelayedFlag (no flash for a fast request) and useShake. Transform and opacity run on the native driver and nothing sets state per frame.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform } from "react-native";
import { useAnimatedValue } from "./animation";
import { useMotion } from "./primitives";
import { AnimatedLogo, useReduceMotion } from "@naturecare/ui";
import { flagStep, shippingMotion } from "./shippingMotionCore";

export { shippingMotion };

const native = Platform.OS !== "web";

/** True when no motion should play: the app preference or the system setting (the kit follows both). */
function useStill() {
  const appMotion = useMotion();
  const kit = useReduceMotion();
  return !appMotion || kit;
}

/**
 * The NatureCare emblem as a short state: `save` (petals pulse in turn, flower turns), `fetch` (gold ring redraws),
 * `done` (petals gather into a drawn check). A thin layer over the shared AnimatedLogo, so the emblem is never drawn twice.
 */
export function NatureLogoLoader({ variant, size = 24, active = true, label, onDone, testID }: {
  variant: "save" | "fetch" | "done"; size?: number; active?: boolean; label?: string; onDone?: () => void; testID?: string;
}) {
  const text = label ?? (variant === "save" ? "جارٍ حفظ الخطوة" : variant === "fetch" ? "جارٍ الجلب" : "تم");
  return <AnimatedLogo size={size} variant={variant} active={active} label={text} onDone={onDone} testID={testID} />;
}

/**
 * Keeps a waiting indicator from flashing: it turns on only after `delay` ms of `on`, and once shown stays at least
 * `minVisible` ms. Timers are cleared on unmount.
 */
export function useDelayedFlag(on: boolean, delay: number = shippingMotion.saveDelay, minVisible: number = shippingMotion.saveMin): boolean {
  const [shown, setShown] = useState(false);
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const step = flagStep(on, shown, since.current, Date.now(), delay, minVisible);
    if (step.kind === "wait-show") timer.current = setTimeout(() => { since.current = Date.now(); setShown(true); }, step.ms);
    else if (step.kind === "wait-hide") timer.current = setTimeout(() => setShown(false), step.ms);
    return () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  }, [on, shown, delay, minVisible]);
  return shown;
}

/** The failure shake of StateButton as a hook: translateX -6, 6, -4, 4, 0 at 55ms a step. A no-op with reduced motion. */
export function useShake(): { x: Animated.Value; run: () => void } {
  const x = useAnimatedValue(0);
  const still = useStill();
  const stillRef = useRef(still);
  useEffect(() => { stillRef.current = still; }, [still]);
  const run = useCallback(() => {
    if (stillRef.current) return;
    x.stopAnimation();
    x.setValue(0);
    Animated.sequence(shippingMotion.shakeOffsets.map(v =>
      Animated.timing(x, { toValue: v, duration: shippingMotion.shakeStep, easing: Easing.linear, useNativeDriver: native }))).start();
  }, [x]);
  return { x, run };
}
