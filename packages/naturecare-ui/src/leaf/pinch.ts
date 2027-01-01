// Two fingers on his round: drawn together they gather it into one statement, drawn apart they open it again. Pure: how far the page gives under
// them, and when it turns.

export type Point = { pageX: number; pageY: number };
export const apart = ([a, b]: readonly Point[]) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
export const between = ([a, b]: readonly Point[]) => ({ x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 });
/** `ratio`: how far apart they are now, beside how far they were. Without motion it asks for a clear gesture, because nothing answers on the way. */
export function turns(ratio: number, gathered: boolean, still = false) {
  return gathered ? ratio > (still ? 1.3 : 1.16) : ratio < (still ? 0.74 : 0.86);
}
/** The page gives with them as far as it may turn, and hardly the other way, where there is nothing. */
export function gives(ratio: number, gathered: boolean) {
  const way = ratio - 1, can = gathered ? way > 0 : way < 0;
  return 1 + (can ? Math.max(-0.05, Math.min(0.05, way * 0.3)) : (way * 0.06) / (1 + Math.abs(way) * 4));
}
