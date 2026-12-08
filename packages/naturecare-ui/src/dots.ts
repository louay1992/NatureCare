// Rules of the page dots (PageDots.tsx; docs/marketer-page-dots.ar.md): which dots a long gallery shows, how small the
// edge dots of a shortened window are, and the place it says beside them. Pure, so the app's tests read them without a
// renderer. Latin digits, as every counter of the galleries (gallery.ts).

/** At most this many dots; a longer gallery shows a window of them around the item in front, and its place in words. */
export const DOTS_MAX = 7;
/** A dot, and the bar the item in front stretches into, inside a slot that never changes width. */
export const DOT = 6, BAR = 18, DOT_SLOT = 22;

/** The dots on screen: from `start` up to (not including) `end`. `compact` when some items have no dot. */
export function dotWindow(count: number, index: number, max = DOTS_MAX): { start: number; end: number; compact: boolean } {
  if (count <= max) return { start: 0, end: Math.max(0, count), compact: false };
  const at = Math.min(Math.max(0, index), count - 1);
  const start = Math.min(Math.max(0, at - Math.floor(max / 2)), count - max);
  return { start, end: start + max, compact: true };
}

/** An edge dot of a shortened window is smaller when more items lie beyond it, so the row reads as going on. */
export function dotScale(at: number, start: number, end: number, count: number): number {
  if (at === start && start > 0) return 0.6;
  if (at === end - 1 && end < count) return 0.6;
  return 1;
}

/** How far a dot is stretched toward the bar: 1 for the item in front, falling to 0 one item away. It follows the
 *  gallery's fractional position during a drag, so the bar slides from dot to dot under her finger. */
export function dotStretch(at: number, position: number): number {
  "worklet";
  return Math.max(0, Math.min(1, 1 - Math.abs(position - at)));
}

/** «3 من 12». */
export const dotPlace = (index: number, count: number) => `${index + 1} من ${count}`;
