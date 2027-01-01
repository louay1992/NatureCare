// The bags in his hand, in a half ring around the flower he holds: where each one stands, and which one his finger is on. Pure, so that node
// reads it too.
import type { Spot } from "./held";

/** As many as the half ring shows: the first of his round. */
export const FAN = 6;
/** As near as a finger comes to a bag to be on it, in points. */
export const REACH = 58;
/** Each bag as large as its neighbours allow. */
export const BAG = { width: 74, height: 60 };

/** `up`: over the flower of the bottom bar, the first bag at the right. `left`: beside the flower of a bar that stands at the right, the first above. */
export type FanSide = "up" | "left";
export type FanPlan = { spots: (Spot & { /** How far it has turned while it still lies in the flower, in degrees. */ turn: number })[]; width: number; height: number; ring: number };

/** `at` is the middle of the flower, `room` what is free around it: the screen without the phone's own edges. */
export function fanPlan(count: number, at: Spot, side: FanSide, room: { left: number; right: number; top: number; bottom: number }): FanPlan {
  const n = Math.min(count, FAN), up = side === "up";
  const ring = Math.max(92, Math.min(152, up ? Math.min(at.x - room.left, room.right - at.x) - 36 : Math.min(at.y - room.top, room.bottom - at.y) - 34));
  const spread = Math.min(150, 34 + n * 23), step = n > 1 ? spread / (n - 1) : 0, middle = up ? 90 : 180;
  const apart = n > 1 ? Math.floor(2 * ring * Math.sin((step * Math.PI) / 360)) - 4 : 999;
  const spots = Array.from({ length: n }, (_, i) => {
    // The angle is counted from the right, against the clock: the first bag lies at the right, or above.
    const deg = n > 1 ? middle - spread / 2 + step * i : middle, rad = (deg * Math.PI) / 180;
    return { x: at.x + Math.cos(rad) * ring - (up ? 0 : 6), y: at.y - Math.sin(rad) * ring - (up ? 6 : 0), turn: (middle - deg) * 0.7 };
  });
  return { spots, width: up ? Math.min(BAG.width, apart) : BAG.width, height: up ? BAG.height : Math.min(BAG.height, apart), ring };
}

/** The bag under the finger, or -1. */
export function bagAt(spots: readonly Spot[], finger: Spot) {
  let best = -1, near = REACH;
  spots.forEach((spot, i) => { const far = Math.hypot(spot.x - finger.x, spot.y - finger.y); if (far < near) { near = far; best = i; } });
  return best;
}
