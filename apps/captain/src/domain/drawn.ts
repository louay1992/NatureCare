// What a moving part shows, written as the browser writes it (services/steady.web.ts says why). Pure.

const PX = new Set(["translateX", "translateY", "perspective"]);
type Step = Record<string, number | string>;
/** The only two things a motion may write by itself: they move a part without moving anything else on the page. */
const ALONE = new Set(["transform", "opacity"]);
/** Whether every moving thing of a part is one of those two. */
export const alone = (keys: string[]) => keys.length > 0 && keys.every((key) => ALONE.has(key));
/** `[{ translateY: 4 }, { scale: 2 }]` as `translateY(4px) scale(2)`. */
export const transformOf = (steps: unknown) => (Array.isArray(steps) ? (steps as Step[]).map((step) => {
  const [kind] = Object.keys(step), to = step[kind];
  return `${kind}(${typeof to === "number" && PX.has(kind) ? `${to}px` : to})`;
}).join(" ") : typeof steps === "string" ? steps : "");

/** How far apart two steps of a motion that the browser carries stand; between them it goes straight. */
const STEP = 1000 / 48, LONGEST = 96;
/** The moments, in milliseconds, at which a motion of `ms` is looked at beforehand: the first and the last are its start and its end. */
export function steps(ms: number) {
  const n = Math.max(1, Math.min(LONGEST, Math.ceil(ms / STEP)));
  return Array.from({ length: n + 1 }, (_, i) => (ms * i) / n);
}
/** When a motion that has no end of its own (a spring) has come to rest. */
export function restAfter(stands: (ms: number) => boolean, longest = 4000) {
  let t = 0;
  while (t < longest && !stands(t)) t += STEP;
  return t;
}
