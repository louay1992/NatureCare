// The rules behind the two ways of showing the rewards store of «مكافآتي» (owner's brief, 6 December 2026): the moving
// gallery of cards (the default) and the list of rows. Pure, so they are tested without React Native
// (tests/reward-gallery.test.ts). Both views read the same filtered rewards (club.ts › clubRewards) in the same order,
// with the same honest standing; only the presentation differs.
//
// Geometry of the gallery: `position` is a fractional index (2.5 = halfway between the third and the fourth reward).
// The app lays rows out right to left (rtlRow), so a later reward waits on the LEFT of the centre and a drag to the
// RIGHT brings it in: position = start + dx / step.
import { pointsCount } from "../../design/format.ts";
import type { Reward } from "../programme.ts";
import { offerBadge, stockLine } from "../storefront/club.ts";

export type Standing = { text: string; tone: "warning" | "success" | "soft" };

/** Where she stands with this reward, in one honest line, against her REDEEMABLE balance (`available`; the level points
 * belong to the level and never count here). */
export function rewardStanding(r: Pick<Reward, "quantity" | "points">, available: number): Standing {
  if (r.quantity <= 0) return { text: "بانتظار عودة التوفر", tone: "warning" };
  if (r.points <= available) return { text: "برصيدك الآن", tone: "success" };
  return { text: `ينقصكِ ${pointsCount(r.points - available)}`, tone: "soft" };
}

/** The standing a store card or row shows: sold out first, then the real stock of a limited offer, then her balance. */
export function offerStanding(r: Pick<Reward, "quantity" | "points" | "badge">, available: number): Standing {
  if (r.quantity <= 0) return { text: "نفدت الكمية", tone: "warning" };
  if (offerBadge(r) === "limited") return { text: stockLine(r.quantity), tone: "warning" };
  return rewardStanding(r, available);
}

/** How far past an allowed edge the finger may pull, in steps: it gives less and less, and never half a step. */
function rubber(over: number) {
  return 0.5 * (1 - 1 / (1 + over * 0.6));
}

/** The gallery's position while the finger is down: it follows the drag one to one (dx and step in dp), at most one
 * reward each way from where the drag started, and resists past the first and the last reward. */
export function galleryPosition(start: number, dx: number, step: number, count: number) {
  if (!(step > 0) || count <= 0) return start;
  const raw = start + dx / step;
  const lo = Math.max(0, start - 1), hi = Math.min(count - 1, start + 1);
  if (raw > hi) return hi + rubber(raw - hi);
  if (raw < lo) return lo - rubber(lo - raw);
  return raw;
}

/** A release faster than this (dp per ms, as PanResponder's vx reports) is a flick. */
export const FLICK = 0.35;

/** Where the gallery settles when the finger lifts: the nearest reward, or after a flick the next reward in the flick's
 * direction (a flick back after a forward drag returns to where she was). Never past the ends, never more than one step. */
export function galleryTarget(start: number, position: number, velocity: number, count: number) {
  if (count <= 0) return 0;
  const lo = Math.max(0, start - 1), hi = Math.min(count - 1, start + 1);
  const target = velocity >= FLICK ? Math.floor(position) + 1 : velocity <= -FLICK ? Math.ceil(position) - 1 : Math.round(position);
  return Math.min(hi, Math.max(lo, target));
}

/** The pose of a card `distance` rewards from the centre (index − position; positive = later, on the left). The centred
 * card stands straight; a card leaving or waiting leans its top outwards by up to 3°, a little smaller and lower, as in
 * the reference reel. Tied to the drag itself, so stopping halfway leaves both cards half turned. Reduced motion keeps
 * the cards flat: they only slide with the finger. */
export function cardPose(distance: number, reduced: boolean) {
  "worklet";
  if (reduced) return { rotate: 0, scale: 1, lift: 0, fade: 1 };
  const d = Math.max(-1.6, Math.min(1.6, distance));
  const far = Math.abs(d);
  return { rotate: 0 - d * 3, scale: 1 - far * 0.06, lift: far * 10, fade: 1 - Math.min(1, far) * 0.18 };
}

/** The index of the reward she was browsing, kept by id; the first reward when it left the results (a new filter, a
 * search, a refresh). */
export function focusIndex(ids: readonly string[], focus: string | undefined) {
  const at = focus ? ids.indexOf(focus) : -1;
  return at < 0 ? 0 : at;
}

/** The rewards drawn around the centre (two each way), so a long store stays light. Inclusive bounds. */
export function galleryWindow(index: number, count: number, reach = 2): [number, number] {
  if (count <= 0) return [0, -1];
  return [Math.max(0, index - reach), Math.min(count - 1, index + reach)];
}

/** «جائزة واحدة»، «جائزتان»، «3 جوائز»، «11 جائزة»، «104 جوائز» (Latin digits, as everywhere in the app). */
export function rewardsCount(n: number) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v === 1) return "جائزة واحدة";
  if (v === 2) return "جائزتان";
  const tail = v % 100;
  return `${v} ${tail >= 3 && tail <= 10 ? "جوائز" : "جائزة"}`;
}

/** «3 من 7»: where she is in the gallery. */
export const galleryCounter = (index: number, count: number) => `${index + 1} من ${count}`;

export type RowPlace = { id: string; y: number; height: number };

/** The row she is looking at in the list (the first whose middle is on screen), to centre the same reward when she
 * switches to the cards. `top` and `height`: the visible part of the page, in the same coordinates as the rows. */
export function rowInView(rows: readonly RowPlace[], top: number, height: number) {
  return rows.find((row) => row.y + row.height / 2 >= top && row.y + row.height / 2 <= top + height)?.id;
}

/** The scroll offset that brings a row fully into view with a margin above it, or null when it already is. */
export function revealScroll(rowY: number, rowHeight: number, viewTop: number, viewHeight: number, margin: number) {
  if (rowY >= viewTop && rowY + rowHeight <= viewTop + viewHeight) return null;
  return Math.max(0, rowY - margin);
}
