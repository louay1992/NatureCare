// Shared motion vocabulary (development plan §8). Durations follow purpose: feedback is fast, arrivals are calm,
// exits are faster than entrances, and nothing loops unless it represents waiting. Exits slow down at the end exactly as
// entrances do (owner's decision, 15 December 2026): both use `ease.out`, and there is no ease-in curve for UI.
import { Animated, Easing, Platform } from "react-native";

export const native = Platform.OS !== "web";

export const duration = {
  press: 120,
  feedback: 180,
  enter: 280,
  exit: 200,
  screen: 320,
  stagger: 45,
  brand: 1400,
  breathe: 1600,
  toast: 3600,
} as const;

export const ease = {
  /** Arrivals and exits: quick start, soft landing. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Two-way state changes. */
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  /** A small overshoot for pops and badges. */
  pop: Easing.bezier(0.34, 1.56, 0.64, 1),
  breathe: Easing.inOut(Easing.sin),
} as const;

/**
 * The kit's press dip on an Animated.Value (a scale): eased toward `toValue` over `ms` on the native driver, or, under
 * Reduce Motion, set at once. Reduce Motion asks for no movement, not for no answer: the controls that once skipped
 * their dip when it was on (`if (!reduced) Animated.timing(...)`) showed nothing at all under the finger, so a marketer
 * with it on could not tell that the copy button, a +/- or a payment card had taken her touch (review, 7 December
 * 2026). The instant step is the same press state as a `pressed ? 0.96 : 1` style, the house idiom elsewhere in the
 * kit, and the release lands the same way.
 */
export function pressTo(value: Animated.Value, toValue: number, ms: number, reduced: boolean) {
  if (reduced) { value.stopAnimation(); value.setValue(toValue); return; }
  Animated.timing(value, { toValue, duration: ms, easing: ease.out, useNativeDriver: native }).start();
}
