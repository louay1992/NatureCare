// Android draws the clock over the head of a page and its own keys over its foot. Whatever stands in front says what lies under them: their
// marks are light on a leaf and in the night, and dark on white paper. What is drawn later, or deeper in a page, stands in front.
import { useEffect, useState } from "react";

export type Marks = "light" | "dark";
/** On a page of the theme's own ground. */
export const marksOnPaper = (dark: boolean): Marks => (dark ? "light" : "dark");
type Said = { top?: Marks; foot?: Marks };
const said = new Map<number, Said>();
let places = 0, shown = "", draw: (top: Marks, foot: Marks) => void = () => {};

const front = (side: keyof Said) => [...said].filter(([, one]) => one[side]).sort(([a], [b]) => a - b).at(-1)?.[1][side] ?? "light";
function tell() {
  const top = front("top"), foot = front("foot"), now = top + foot;
  if (now === shown) return;
  shown = now;
  draw(top, foot);
}
/** How the phone is told: the app gives it once. */
export function drawPhoneBars(how: typeof draw) { draw = how; shown = ""; tell(); }

// One that leaves is mostly followed at once by the one that takes its place: only when that one has spoken is it known what stands there now.
const claim = () => { const place = ++places; return { say: (one: Said) => { said.set(place, one); tell(); }, leave: () => { said.delete(place); queueMicrotask(tell); } }; };
/** Without a side, what lies under it goes on speaking for that side. */
export function usePhoneBars(top?: Marks, foot?: Marks) {
  const [mine] = useState(claim);
  useEffect(() => { mine.say({ top, foot }); }, [mine, top, foot]);
  useEffect(() => mine.leave, [mine]);
}
