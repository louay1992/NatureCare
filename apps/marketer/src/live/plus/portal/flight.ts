// The flight's geometry, pure (worklets, also plain functions for tests/portal-flight.test.ts): where the flower is, how
// it sways and how it settles on the way into NatureCare Plus and back out (PortalFlight.tsx).
import type { Rect } from "@naturecare/ui";

export const FLIGHT = {
  /** How high the flower's arc rises above the straight line at its middle (dp); the way back from Back is lower. */
  arc: 26,
  backArc: 18,
  /** Its sway at the top of the arc (degrees, toward where it is going): upright at both ends, so its light from the top
   * of the screen matches the mark it leaves and the flower it lands on. */
  sway: 14,
  /** Its settle as it lands: a swell of this share of its size, gone by the landing frame. */
  settle: 0.06,
  settleMs: 200,
  /** Closing, the flower is home this much before the surface has shrunk away, so it never creeps on after it (ms). */
  homeEarly: 60,
} as const;

/** The Plus header's flower and word before the header has reported them (its own layout: 16 dp padding, the 48 dp Back
 * button, an 8 dp gap, the 40 dp flower, or 36 dp below 380 dp, and «PLUS» at its real size 8 dp left of it, all centred
 * in the 64 dp bar). The flight is retargeted to the measured place as soon as the header reports it. */
export function markEstimate(width: number, word: { width: number; height: number }) {
  const size = width < 380 ? 36 : 40;
  const logo = { x: width - 16 - 48 - 8 - size, y: 32 - size / 2, width: size, height: size };
  return { width, logo, word: { x: logo.x - 8 - word.width, y: 32 - word.height / 2, width: word.width, height: word.height } };
}

export function lerp(a: number, b: number, k: number) {
  "worklet";
  return a + (b - a) * k;
}

/** A rectangle between two, `k` of the way, lifted by `arc` at the middle. */
export function between(a: Rect, b: Rect, k: number, arc: number): Rect {
  "worklet";
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) - Math.sin(Math.PI * k) * arc, width: lerp(a.width, b.width, k), height: lerp(a.height, b.height, k) };
}

/** Where the flower is: on its way (`k` from `from` to `to`), or, after Back on the way in (`back`), on its return (`r`)
 * from where it was (`src`) to the mark's kept place (`home`). Every value is passed in, so the style that calls it reads
 * the shared values itself and follows them. */
export function flowerAt(s: { back: number; k: number; r: number; from: Rect; to: Rect; src: Rect; home: Rect }): Rect {
  "worklet";
  return s.back ? between(s.src, s.home, s.r, FLIGHT.backArc) : between(s.from, s.to, s.k, FLIGHT.arc);
}

/** The sway in degrees at progress `k`, toward `dir` (1 clockwise, -1 the other way). */
export function swayAt(k: number, dir: number) {
  "worklet";
  return Math.sin(Math.PI * k) * FLIGHT.sway * dir;
}

/** The landing swell (a share of the size) at the settle's progress `k` (0 → 1). */
export function landingBump(k: number) {
  "worklet";
  return Math.sin(Math.PI * Math.max(0, Math.min(1, k))) * FLIGHT.settle;
}

/** Where «PLUS»'s centre is, `k` of the way: it turns about the flower (`logo`, where the flower is now) from where it
 * sat by the flower it leaves to where it sits by the one it lands on, the short way round, its distance from the
 * flower's centre blending between the two. So it slides round the flower's rim and never crosses its leaves. */
export function orbit(s: { fromWord: Rect; fromLogo: Rect; toWord: Rect; toLogo: Rect; logo: Rect; k: number }) {
  "worklet";
  const ox0 = s.fromWord.x + s.fromWord.width / 2 - (s.fromLogo.x + s.fromLogo.width / 2);
  const oy0 = s.fromWord.y + s.fromWord.height / 2 - (s.fromLogo.y + s.fromLogo.height / 2);
  const ox1 = s.toWord.x + s.toWord.width / 2 - (s.toLogo.x + s.toLogo.width / 2);
  const oy1 = s.toWord.y + s.toWord.height / 2 - (s.toLogo.y + s.toLogo.height / 2);
  const a0 = Math.atan2(oy0, ox0);
  let turn = Math.atan2(oy1, ox1) - a0;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn <= -Math.PI) turn += 2 * Math.PI;
  const a = a0 + turn * s.k;
  const r = lerp(Math.hypot(ox0, oy0), Math.hypot(ox1, oy1), s.k);
  return { x: s.logo.x + s.logo.width / 2 + r * Math.cos(a), y: s.logo.y + s.logo.height / 2 + r * Math.sin(a) };
}
