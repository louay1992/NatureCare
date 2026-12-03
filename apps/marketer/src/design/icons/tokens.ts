// Motion tokens of the «متحرّك وتفاعلي» icon family (owner's brief, 3 December 2026, §11). Every animated icon takes its
// durations, curves and stagger from here, so the family keeps one rhythm. Pure (no React Native), so the ranges are
// tested with node. The «كلاسيكي» style never reads these: it keeps the icons exactly as they were.
//
// Ranges of the brief: press 100–180 ms, state 200–450 ms, entrance 350–650 ms, stagger 60–90 ms between neighbours.

export const iconTiming = {
  /** Finger down: the part that answers the press (a gear tooth, a handle, a dome) reaches its pose. */
  press: 110,
  /** Finger up: the part goes back. */
  release: 170,
  /** A short change of state on screen (a badge tick, a lid, a slash). */
  stateShort: 220,
  /** A change of state that carries weight (a bag receiving, a ring, a check morphing back). */
  state: 340,
  /** The longest change of state (a bell's clearer ring when a notification arrives). */
  stateLong: 440,
  /** An icon's entrance, once per real visit. */
  entrance: 520,
  /** A dependent part lags its lead by this much (the hub behind the gear frame, the clapper behind the dome). */
  lag: 70,
  /** How long a success check stays before the icon returns to rest. */
  hold: 760,
  /** How long a failure or refusal mark stays (reduced motion shows it still for the same time). */
  problem: 1100,
  /** Notifications arriving within this window of the last ring answer together: no second ring, the count of all. */
  batchWindow: 5000,
  /** Coming back to a place counts as a new visit after this long away (or after the background, or a launch). */
  revisitAfter: 30_000,
  /** After the style is switched, entrances are skipped for this long (nothing replays all at once). */
  quietAfterSwitch: 900,
  /** A flying thumbnail lands in the bag after this long (CartFly). The bag receives on landing, not before. */
  flight: 420,
  /** The bag stops waiting for a landing after this long (a flight that never reports back). */
  landingFallback: 700,
  /** A save finished while the gear was not on screen: it shows the check once if she comes back within this long. */
  recentSave: 6000,
} as const;

/** Delays between neighbouring icons entering together: 80, then 60 ms (shrinking gaps read as one wave, not a queue). */
export const iconStagger = [0, 80, 140, 200] as const;
export function staggerDelay(index: number) {
  if (index <= 0) return 0;
  return iconStagger[Math.min(index, iconStagger.length - 1)];
}

/** Cubic-bezier control points. strongOut for anything entering or settling, inOut for a part moving on screen. */
export const iconCurves = {
  strongOut: [0.23, 1, 0.32, 1],
  inOut: [0.77, 0, 0.175, 1],
} as const;

/** Low-bounce springs, only where the motion is physical (a bag's weight settling, a handle coming to rest). A finger
 *  lifting is not physical: it uses iconTiming.release with the strong ease-out. (Round 2: 300 ms each, ζ 0.75–0.78.) */
export const iconSprings = {
  weight: { duration: 300, dampingRatio: 0.78 },
  swing: { duration: 300, dampingRatio: 0.75 },
} as const;

/** Amplitudes, in degrees or icon units (24-unit grid). Kept small: the part moves, the icon never grows. */
export const iconAmplitude = {
  /** One tooth of the eight-tooth gear: after a full adjust step the gear looks the same, so nothing has to swing back. */
  gearTooth: 45,
  gearPress: 18,
  gearRecoil: 12,
  bellGreet: 9,
  bellRing: 14,
  bellArrive: 20,
  /** The clapper swings with the dome (factor 1) and lags it; its offset from the dome stays within clapperSlack°. */
  clapperFactor: 1,
  /** 4° at the clapper's 17-unit radius ≈ 1.2 units: it never leaves the bell's mouth. */
  clapperSlack: 4,
  bagDrop: 1.6,
  bagLift: 1.4,
  handleSwing: 10,
  handleOpen: 16,
  refuse: 6,
  badgePulse: 1.18,
} as const;
