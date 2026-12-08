// The finger maths of the shop's media, as pure rules (apps/marketer/tests/apple-gestures.test.ts): the full-screen
// viewer's pinch and pan (Gallery's Zoomable, also the shipping receipt), the pagers that turn one picture or card
// at a time (the product gallery's stage, the viewer at 1x, the home carousel), and the panorama's glide.
//
// The rules are physics.ts's (the kit's): past a bound the picture gives with Apple's rubber band instead of stopping
// dead, a release is judged by where it is heading (projection at iOS's normal deceleration), and the panorama keeps
// turning after she lets go, slowing at the same rate. Right to left: a finger moving right (positive dx) brings the
// next picture in from the left, as the design standard's «forward enters from the left».
import { DECELERATION, project, rubberClamp, rubberband } from "../../../../../packages/naturecare-ui/src/physics.ts";

export const ZOOM = {
  min: 1,
  max: 4,
  /** A double tap's zoom, and back to 1. */
  double: 2.5,
  /** A pinch past min or max gives at most this much scale (the rubber band's reach). */
  give: 1,
} as const;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** How far the zoomed picture may move from the centre on each axis: half of what the zoom adds to its size. */
export function zoomBounds(scale: number, size: { width: number; height: number }): { x: number; y: number } {
  const extra = Math.max(0, scale - 1);
  return { x: (extra * Math.max(0, size.width)) / 2, y: (extra * Math.max(0, size.height)) / 2 };
}

/** A pinch's scale as drawn: inside [min, max] as the fingers say, past them the rubber band of the excess. */
export function pinchScale(raw: number): number {
  if (!Number.isFinite(raw)) return ZOOM.min;
  return rubberClamp(raw, ZOOM.min, ZOOM.max, ZOOM.give);
}

/** Where a pinch settles once let go: the scale inside [min, max]. */
export function restScale(scale: number): number {
  return clamp(Number.isFinite(scale) ? scale : ZOOM.min, ZOOM.min, ZOOM.max);
}

/** One axis of a pan as drawn: one to one inside ±bound, the rubber band of the excess past it (`size` the view's
 *  size on that axis). At 1x the bound is 0, so a pan gives a little and comes back instead of hitting a wall. */
export function panAxis(value: number, bound: number, size: number): number {
  const b = Math.max(0, bound);
  return rubberClamp(value, -b, b, Math.max(1, size));
}

/** Where a pan comes to rest once let go: carried on by its speed (px per ms) at iOS's normal deceleration, then
 *  clamped into ±bound, so a flick glides and a release past the edge springs back to it. */
export function panRest(value: number, velocity: number, bound: number): number {
  const b = Math.max(0, bound);
  return clamp(project(value, velocity, DECELERATION.normal), -b, b);
}

/** A pager's drag as drawn: one to one toward a page that exists, the rubber band toward an end (`width` the page). */
export function pagerTrack(dx: number, width: number, canNext: boolean, canPrev: boolean): number {
  if ((dx > 0 && !canNext) || (dx < 0 && !canPrev)) return rubberband(dx, Math.max(1, width));
  return dx;
}

/** The page a horizontal release turns to: +1 the next (finger moving right), −1 the previous, 0 stays. Judged by where
 *  the release is heading: a slow drag must pass half the page, a short quick flick turns it, and a drag that ends moving
 *  back stays. Like a paging scroll view, a release lands on one of the two pages it is between: a page dragged toward
 *  the next and flung back returns to where it started, never past it. A side with no page never turns. */
export function pagerStep({ offset, velocity, width, canNext, canPrev }: {
  offset: number; velocity: number; width: number; canNext: boolean; canPrev: boolean;
}): -1 | 0 | 1 {
  if (!(width > 0)) return 0;
  const heading = project(offset, velocity, DECELERATION.normal);
  if (heading > width / 2 && canNext && offset >= 0) return 1;
  if (heading < -width / 2 && canPrev && offset <= 0) return -1;
  return 0;
}

export const PANORAMA = {
  /** How far up or down she can look (radians). */
  pitchLimit: 1.4,
  /** Past it the view gives at most this much (radians) and comes back. */
  pitchGive: 0.35,
  /** The yaw's speed is multiplied by this every ms after she lets go (iOS's normal deceleration). */
  rate: DECELERATION.normal,
  /** Below this yaw speed (radians per ms) the glide has stopped. */
  restSpeed: 0.00003,
  /** The pitch returns inside its limit with this time constant (ms): critically damped, no bounce. */
  settle: 70,
} as const;

/** The pitch as drawn while dragging: inside ±pitchLimit as the finger says, the rubber band past it. */
export function panoramaPitch(raw: number): number {
  return rubberClamp(raw, -PANORAMA.pitchLimit, PANORAMA.pitchLimit, PANORAMA.pitchGive);
}

export type Glide = { yaw: number; pitch: number; speed: number };

/** One step of the panorama after she lets go, `dt` ms later: the yaw carries on with a speed that decays at `rate`
 *  (exactly integrated, so the frame rate does not change where it ends), and a pitch past its limit returns inside it.
 *  `done` once both have come to rest. */
export function panoramaGlide(state: Glide, dt: number): Glide & { done: boolean } {
  const step = Math.max(0, Math.min(64, dt));
  const decay = Math.pow(PANORAMA.rate, step);
  const travelled = (state.speed * (decay - 1)) / Math.log(PANORAMA.rate);
  const speed = state.speed * decay;
  const target = clamp(state.pitch, -PANORAMA.pitchLimit, PANORAMA.pitchLimit);
  const pitch = target + (state.pitch - target) * Math.exp(-step / PANORAMA.settle);
  const still = Math.abs(speed) < PANORAMA.restSpeed;
  const settled = Math.abs(pitch - target) < 0.0005;
  return { yaw: state.yaw + travelled, pitch: settled ? target : pitch, speed: still ? 0 : speed, done: still && settled };
}
