// The rules of the moving gallery of cards (CardGallery.tsx), first built for the rewards store of «مكافآتي» and shared
// with «استثماري المختار» and «الفرص الجماعية» (owner's brief, 6 December 2026). Pure, so they are tested without React
// Native (apps/marketer/tests/reward-gallery.test.ts).
//
// Geometry: `position` is a fractional index (2.5 = halfway between the third and the fourth item). Both apps lay rows
// out right to left, so a later item waits on the LEFT of the centre and a drag to the RIGHT brings it in:
// position = start + dx / step.

/** How far past an allowed edge the finger may pull, in steps: it gives less and less, and never half a step. */
function rubber(over: number) {
  return 0.5 * (1 - 1 / (1 + over * 0.6));
}

/** The gallery's position while the finger is down: it follows the drag one to one (dx and step in dp), at most one
 * item each way from where the drag started, and resists past the first and the last item. */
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

/** Where the gallery settles when the finger lifts: the nearest item, or after a flick the next item in the flick's
 * direction (a flick back after a forward drag returns to where she was). Never past the ends, never more than one step. */
export function galleryTarget(start: number, position: number, velocity: number, count: number) {
  if (count <= 0) return 0;
  const lo = Math.max(0, start - 1), hi = Math.min(count - 1, start + 1);
  const target = velocity >= FLICK ? Math.floor(position) + 1 : velocity <= -FLICK ? Math.ceil(position) - 1 : Math.round(position);
  return Math.min(hi, Math.max(lo, target));
}

/** The pose of a card `distance` items from the centre (index − position; positive = later, on the left). The centred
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

/** The index of the item she was browsing, kept by id; the first item when it left the results (a new filter, a search,
 * a refresh). */
export function focusIndex(ids: readonly string[], focus: string | undefined) {
  const at = focus ? ids.indexOf(focus) : -1;
  return at < 0 ? 0 : at;
}

/** The items drawn around the centre (two each way), so a long list stays light. Inclusive bounds. */
export function galleryWindow(index: number, count: number, reach = 2): [number, number] {
  if (count <= 0) return [0, -1];
  return [Math.max(0, index - reach), Math.min(count - 1, index + reach)];
}

/** «3 من 7»: where she is in the gallery (Latin digits, as everywhere in both apps). */
export const galleryCounter = (index: number, count: number) => `${index + 1} من ${count}`;

/** How far the page scrolls to bring a row fully into view with a margin above it (positive: down), or null when it
 * already is. The row and the view are measured on the screen, so the page's own layout never enters the sum. */
export function revealDelta(rowY: number, rowHeight: number, viewTop: number, viewHeight: number, margin: number) {
  if (rowY >= viewTop && rowY + rowHeight <= viewTop + viewHeight) return null;
  return rowY - viewTop - margin;
}
