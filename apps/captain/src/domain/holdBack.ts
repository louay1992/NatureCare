// A page he takes back with the finger: pulled down from its leaf, or drawn in from either edge of the phone. Pure, measured by
// tests/hold-back.test.ts; HoldBack.tsx moves what these say.

export type Hold = { /** How small it is, and where its upper corner lies then. */ s: number; x: number; y: number };
export type How = "down" | "left" | "right";
export const AT_REST: Hold = { s: 1, x: 0, y: 0 };
/** From this near to the edge of the phone a finger draws the page. */
export const EDGE = 28;

/** What a finger that went down at one place and has moved this far means. `onLeaf`: it stands on the leaf of a page that is at its beginning. */
export function holdOf({ at, dx, dy, width, onLeaf }: { at: number; dx: number; dy: number; width: number; onLeaf: boolean }): How | null {
  const level = Math.abs(dx) > Math.abs(dy) * 1.4;
  if (at < EDGE && dx > 9 && level) return "right";
  if (at > width - EDGE && dx < -9 && level) return "left";
  return onLeaf && dy > 9 && dy > Math.abs(dx) * 1.4 ? "down" : null;
}
/** How far he has taken it, the way it goes. */
export const drawn = (how: How, dx: number, dy: number) => Math.max(0, how === "down" ? dy : how === "right" ? dx : -dx);
/** It gets smaller under the finger that holds it, and what the finger took hold of stays under it. */
export function heldAt(how: How, from: { x: number; y: number }, dx: number, dy: number): Hold {
  const d = drawn(how, dx, dy);
  if (!d) return AT_REST;
  const s = 1 - 0.42 * (1 - 1 / (1 + d / (how === "down" ? 420 : 380)));
  return { s, x: dx + from.x * (1 - s), y: dy + from.y * (1 - s) };
}
/** Let go: whether it goes back. `speed` in pixels a millisecond, the way it goes; where a throw would carry it counts. */
export const goesBack = ({ how, d, speed, width }: { how: How; d: number; speed: number; width: number }) => d > 24 && d + speed * 124 > (how === "down" ? 150 : width * 0.4);
/** Where a part of the held page stands when nobody holds it. */
export const unheld = <B extends { x: number; y: number; width: number; height: number }>(box: B, { s, x, y }: Hold): B => ({ ...box, x: (box.x - x) / s, y: (box.y - y) / s, width: box.width / s, height: box.height / s });
