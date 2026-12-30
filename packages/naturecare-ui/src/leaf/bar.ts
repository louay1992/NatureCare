// The outline of the bottom bar: a white leaf that floats over the page and rises round the day's flower. One hollow, always round the same
// circle, drawn with true arcs that leave each other on their tangents. x runs from the left of the bar, y from its upper edge. Pure,
// measured by the captain's tests/leaf.test.ts.

/** The free ring round the flower, and the shoulder that leads the flat edge into it. */
const GAP = 4, SHOULDER = 20;
/** The bar's corners: round, and sharp at the bottom left. */
const ROUND = 30, SHARP = 11;

const at = (v: number) => Math.round(v * 100) / 100;

/** `flower` is the circle the bar makes room for: its centre and its radius. */
export function barOutline(width: number, height: number, flower: { x: number; y: number; r: number }) {
  const r = Math.min(ROUND, height / 2), n = flower.r + GAP, f = SHOULDER;
  const far = Math.sqrt((n + f) ** 2 - (f - flower.y) ** 2), k = n / (n + f), y = flower.y + (f - flower.y) * k;
  const left = flower.x - far, right = flower.x + far;
  return `M0 ${at(r)}A${at(r)} ${at(r)} 0 0 1 ${at(r)} 0H${at(left)}A${f} ${f} 0 0 1 ${at(flower.x - far * k)} ${at(y)}`
    + `A${at(n)} ${at(n)} 0 0 0 ${at(flower.x + far * k)} ${at(y)}A${f} ${f} 0 0 1 ${at(right)} 0`
    + `H${at(width - r)}A${at(r)} ${at(r)} 0 0 1 ${at(width)} ${at(r)}V${at(height - r)}A${at(r)} ${at(r)} 0 0 1 ${at(width - r)} ${at(height)}`
    + `H${SHARP}A${SHARP} ${SHARP} 0 0 1 0 ${at(height - SHARP)}Z`;
}

/** How many of the flower's 24 leaves are lit: as much of the day as is delivered, and one from the first delivery on. */
export function litLeaves(delivered: number, all: number) {
  if (all <= 0) return 0;
  return Math.min(24, Math.max(delivered > 0 ? 1 : 0, Math.round((24 * delivered) / all)));
}
