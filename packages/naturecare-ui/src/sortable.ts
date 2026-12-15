// Reordering a short list by dragging a row (SortableList): where the dragged row lands and how far the rows it passes
// step aside. Pure, so the same rules drive the list on the UI thread (as worklets) and its tests.

/** The list with the item at `from` moved to `to` (the others keep their order). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

/** The place a row dragged from `from` by `dy` points (rows of `height`), within the list. */
export function dragTarget(from: number, dy: number, height: number, count: number) {
  "worklet";
  if (count <= 0 || height <= 0) return from;
  return Math.max(0, Math.min(count - 1, Math.round(from + dy / height)));
}

/** How far the row at `index` steps aside while the row from `from` hovers over `to`: one row up or down, or none. */
export function dragShift(index: number, from: number, to: number, height: number) {
  "worklet";
  if (index === from) return 0;
  if (from < to && index > from && index <= to) return -height;
  if (from > to && index >= to && index < from) return height;
  return 0;
}

/**
 * Where the row dragged from `index` is drawn for a finger `dy` away: 1:1 inside the list, and past either end it
 * resists more the further she pulls (Apple's rubber band, constant 0.55, over the list's height) instead of leaving it.
 */
export function dragOffset(dy: number, index: number, count: number, height: number) {
  "worklet";
  const min = -index * height, max = (count - 1 - index) * height, size = Math.max(height, count * height);
  const band = (over: number) => (over * size * 0.55) / (size + 0.55 * over);
  if (dy < min) return min - band(min - dy);
  if (dy > max) return max + band(dy - max);
  return dy;
}
