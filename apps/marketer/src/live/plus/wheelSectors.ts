// All angles are clockwise relative to the 12 o'clock pin. The server owns eligibility,
// the quantity/weight of every segment and the draw. Geometry never picks a prize.
import { wheelOdds } from "./wheelJourney.ts";

export type Slice = { id: string; weight?: number; remaining: number };

export function wheelSectors<T extends Slice>(prizes: readonly T[]) {
  const odds = wheelOdds([...prizes]);
  const live = prizes.map((prize, i) => ({ prize, percent: odds[i] })).filter(entry => entry.percent > 0);
  let before = 0;
  return live.map(({ prize, percent }, rank) => {
    // Centre the first positive slice on the fixed pin.
    const offset = -1.8 * live[0].percent;
    const start = offset + 3.6 * before;
    before += percent;
    const end = offset + (rank + 1 === live.length ? 360 : 3.6 * before);
    const sweep = end - start;
    const mid = (start + end) / 2;
    // A circle against the radial edges, also clear of the hub & rim, bounds the
    // upright label block. Tiny slices keep their true width and use their legend.
    const room = Math.min(46, 99 * Math.sin(Math.min(180, sweep) * Math.PI / 360) - 2);
    return { prize, percent, rank, start, end, mid, sweep, room: Math.max(0, room) };
  });
}

export function wheelStop(current: number, middle: number) {
  return current + 360 * 4 + ((-middle - current) % 360 + 360) % 360;
}

// Only the server's exclusive special sector can replace the dial. Rounding a tiny
// competing chance to zero would incorrectly promise the member a guaranteed prize.
export function guaranteedGift<T extends Slice & {role?:string}>(prizes:readonly T[]) {
  const live=prizes.filter(p=>(p.weight??p.remaining)>0);
  return live.length===1 && (live[0].role==="choice"||live[0].role==="grand") ? live[0] : undefined;
}

// Round only for display. Keep small positive odds distinct from zero and certainty.
export function wheelPercent(percent: number) {
  if (percent > 0 && percent < .01) return "أقل من 0.01٪";
  if (percent < 100 && percent > 99.99) return "أكثر من 99.99٪";
  return Number(percent.toFixed(2)) + "٪";
}

export function sectorAtPin(angle:number, edges:readonly number[]) {
  "worklet";
  if(!edges.length)return -1;
  const cursor=((-angle-edges[0])%360+360)%360+edges[0];
  let i=0;
  while(i+1<edges.length&&cursor>=edges[i+1])i++;
  return i;
}
