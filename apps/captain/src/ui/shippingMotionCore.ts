// The pure parts of the shipping motion kit (no react-native import, so node tests can load them): the timing
// constants of docs/design/captain-shipping-ui.ar.md section 3 and the arithmetic behind the delayed loader.

export const shippingMotion = {
  press: 90,
  select: 180,
  stage: { out: 200, in: 280 },
  journey: 400,
  success: 480,
  shakeStep: 55,
  shakeOffsets: [-6, 6, -4, 4, 0],
  saveDelay: 400,
  saveMin: 600,
  slowHint: 8000,
  timeout: 20000,
  closeAfterSuccess: 900,
} as const;

/** Milliseconds a waiting indicator that has been visible since `shownAt` must stay before it may hide. */
export function remainingVisible(shownAt: number, now: number, minVisible: number): number {
  return Math.max(0, minVisible - (now - shownAt));
}

/** What a delayed flag should do when `on` changes: show after `delay`, or hide after the minimum visible time. */
export type FlagStep = { kind: "wait-show"; ms: number } | { kind: "wait-hide"; ms: number } | { kind: "cancel" } | { kind: "none" };
export function flagStep(on: boolean, shown: boolean, shownAt: number, now: number, delay: number, minVisible: number): FlagStep {
  if (on) return shown ? { kind: "none" } : { kind: "wait-show", ms: Math.max(0, delay) };
  return shown ? { kind: "wait-hide", ms: remainingVisible(shownAt, now, minVisible) } : { kind: "cancel" };
}

/** Total length of one shake in ms (steps x step time). */
export const shakeTotal = shippingMotion.shakeOffsets.length * shippingMotion.shakeStep;
