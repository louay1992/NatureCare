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

/**
 * The bar that stands at the side of a wide screen: how high each of its places is and how large its flower, in the height there is. It gives up
 * its words first, and never what a finger needs. `heart` is the box of the flower with its word.
 */
/** Where a name stands in a line that runs from the right: how far its right edge is from the line's own. It says the same however wide the
 *  line becomes, which a name that only moves does not tell in a browser. Nothing while a name before it is not measured. */
export function fromRight(widths: readonly (number | undefined)[], at: number, inset: number, gap: number): number | undefined {
  let far = inset;
  for (let i = 0; i < at; i++) {
    const width = widths[i];
    if (width === undefined) return undefined;
    far += width + gap;
  }
  return at < 0 ? undefined : far;
}

export function railPlan(words: boolean, tabs: number, room: number): { words: boolean; tab: number; flower: number; heart: number; gap: number; pad: number } {
  const gap = 4, pad = 8, all = (tab: number, heart: number) => pad * 2 + tabs * (tab + gap) + heart;
  if (words && all(66, 98) <= room) return { words: true, tab: 66, flower: 70, heart: 98, gap, pad };
  if (words && all(58, 90) <= room) return { words: true, tab: 58, flower: 64, heart: 90, gap, pad };
  if (all(56, 72) <= room) return { words: false, tab: 56, flower: 64, heart: 72, gap, pad };
  const tab = Math.max(48, Math.min(56, Math.floor((room - pad * 2 - 58) / Math.max(1, tabs)) - gap));
  return { words: false, tab, flower: 54, heart: 58, gap, pad };
}

/** How many of the flower's 24 leaves are lit: as much of the day as is delivered, and one from the first delivery on. */
export function litLeaves(delivered: number, all: number) {
  if (all <= 0) return 0;
  return Math.min(24, Math.max(delivered > 0 ? 1 : 0, Math.round((24 * delivered) / all)));
}

/** Past an end a thing still follows the finger, less and less, and never further than `most`. */
export const band = (past: number, most: number) => (past * most) / (most + Math.abs(past));
/** The light of the bar under a finger that slides along it: where its left edge stands, and which place it is nearest to. `mids` are the middles
 *  of the places. */
export function lensUnder(x: number, mids: readonly number[], lens: number) {
  let near = 0;
  mids.forEach((mid, i) => { if (Math.abs(mid - x) < Math.abs(mids[near] - x)) near = i; });
  const low = Math.min(...mids) - lens / 2, high = Math.max(...mids) - lens / 2, left = x - lens / 2;
  return { near, left: left < low ? low + band(left - low, 40) : left > high ? high + band(left - high, 40) : left };
}
