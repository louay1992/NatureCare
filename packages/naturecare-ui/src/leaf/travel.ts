// An order that opens into its page: the leaf with its number grows until it is the whole page, and going back it returns into that number.
// Pure, measured by the captain's tests/travel.test.ts. Everything follows one value from 0 (in the list) to 1 (the page).

export type Box = { x: number; y: number; width: number; height: number };
const held = (v: number) => Math.min(1, Math.max(0, v));
/** The part of the way between two moments of it, 0 before and 1 after. */
export const part = (p: number, from: number, to: number) => held((p - from) / (to - from));
/** A leaf opens slowly out of its number and then quickly. */
export const grown = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : (p * p) / (p + 0.1 * (1 - p)));
/** When what does not travel comes to be seen. */
export const arriving = (p: number) => part(p, 0.7, 0.97);
const soft = (t: number) => 1 - (1 - t) ** 3;

/** Where on the way every curve is drawn from; between two of them it is straight, the same for all, so what must cancel out does. */
export const STEPS = [0, 0.03, 0.06, 0.1, 0.15, 0.2, 0.26, 0.33, 0.4, 0.48, 0.57, 0.67, 0.78, 0.89, 1];
/** An interpolation from one value to another along a curve. */
export const along = (from: number, to: number, curve: (p: number) => number = (p) => p) => ({ inputRange: STEPS, outputRange: STEPS.map((p) => from + (to - from) * curve(p)) });
const drawn = (value: (p: number) => number) => ({ inputRange: STEPS, outputRange: STEPS.map(value) });

/** The round corners of the opening stand this far outside the page at the end, so that none is left in the corners of the phone. */
export const OUTSIDE = 8, CORNER = 26;

/** The opening at one moment: wide first, then high. */
export function openingAt(p: number, from: Box, room: { width: number; height: number }) {
  const P = grown(p), x = soft(part(P, 0, 0.36)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return { left: mix(from.x, -OUTSIDE, x), right: mix(from.x + from.width, room.width + OUTSIDE, x), top: mix(from.y, -OUTSIDE, P), bottom: mix(from.y + from.height, room.height + OUTSIDE, P) };
}
/** The same, as the moves of two windows of the page's size that lie in one another, and of the page in them, which stays where it is. The outer
 *  one cuts at the left and above, the inner one at the right and below. */
export function openingMoves(from: Box, room: { width: number; height: number }) {
  const at = (p: number) => openingAt(p, from, room), w = room.width + OUTSIDE * 2, h = room.height + OUTSIDE * 2;
  return {
    outer: { x: drawn((p) => at(p).left + OUTSIDE), y: drawn((p) => at(p).top + OUTSIDE) },
    inner: { x: drawn((p) => at(p).right - w - at(p).left), y: drawn((p) => at(p).bottom - h - at(p).top) },
    page: { x: drawn((p) => room.width + OUTSIDE - at(p).right), y: drawn((p) => room.height + OUTSIDE - at(p).bottom) },
  };
}

/** A line can be grown out of only while it is in view: under the head and over the bar. */
export const inView = (box: Box | null, room: { top: number; bottom: number }) => !!box && box.width > 4 && box.height > 4 && box.y >= room.top && box.y + box.height <= room.bottom;

/** Only the same figures travel: one amount never turns into another on the way. */
export const sameFigures = (a?: string, b?: string) => { const only = (text?: string) => (text ?? "").replace(/[^\d]/g, ""); return !!only(a) && only(a) === only(b); };

/** When a piece that walks between the leaf and the paper passes the paper's edge, which moves in the same time: half way if it never does. */
export function meets(from: { y: number; edge: number }, to: { y: number; edge: number }) {
  const before = from.edge - from.y, after = to.edge - to.y;
  return before * after < 0 ? before / (before - after) : 0.5;
}
