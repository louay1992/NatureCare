// The one clock behind every loading placeholder (Skeleton.tsx). A sweep is a constant motion, so it runs linearly: 1.4 s
// across, then a 0.35 s rest so the light reads as passing rather than flickering. The loop starts with the first
// placeholder that needs it and stops with the last one, and it pauses while the app is in the background.
import { Animated, AppState, Easing, Platform, type NativeEventSubscription } from "react-native";

export const SWEEP_MS = 1400;
export const SWEEP_REST_MS = 350;

export const skeletonClock = new Animated.Value(0);
let users = 0;
let loop: Animated.CompositeAnimation | null = null;
let appState: NativeEventSubscription | null = null;

function run() {
  if (loop || !users || AppState.currentState === "background") return;
  skeletonClock.setValue(0);
  loop = Animated.loop(Animated.sequence([
    Animated.timing(skeletonClock, { toValue: 1, duration: SWEEP_MS, easing: Easing.linear, useNativeDriver: Platform.OS !== "web" }),
    Animated.delay(SWEEP_REST_MS),
  ]));
  loop.start();
}
function halt() {
  loop?.stop();
  loop = null;
}

/** Keeps the clock running while the returned release has not been called. */
export function retainSkeletonClock(): () => void {
  users += 1;
  if (!appState) appState = AppState.addEventListener("change", (state) => (state === "active" ? run() : state === "background" ? halt() : undefined));
  run();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users = Math.max(0, users - 1);
    if (users) return;
    halt();
    appState?.remove();
    appState = null;
  };
}

/** How many placeholders hold the clock (tests). */
export function skeletonClockUsers() { return users; }

export { shouldAnnounce, skeletonSheen } from "./skeletonRules";
