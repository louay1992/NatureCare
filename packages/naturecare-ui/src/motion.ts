// Shared motion vocabulary (development plan §8). Durations follow purpose: feedback is fast, arrivals are calm,
// exits are faster than entrances, and nothing loops unless it represents waiting.
import { Easing, Platform } from "react-native";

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
  /** Arrivals: quick start, soft landing. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Exits: accelerate away. */
  in: Easing.bezier(0.4, 0, 1, 1),
  /** Two-way state changes. */
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  /** A small overshoot for pops and badges. */
  pop: Easing.bezier(0.34, 1.56, 0.64, 1),
  breathe: Easing.inOut(Easing.sin),
} as const;
