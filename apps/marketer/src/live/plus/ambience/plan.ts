// The small decisions of the card's scene, kept apart from React Native so the unit tests run them directly:
// - when the server's answer changed what the card shows (an unchanged answer re-renders nothing);
// - which parts can be seen once a scene has settled (a settled visit mounts only those);
// - the weather's clock, moved at most about 60 times a second whatever the display's rate;
// - when the scene may move (the start gate, and holding it while the card is hidden or covered).
import type { Frame, Part, Track } from "@naturecare/ui/src/ambience";
import type { Ambience, Decision, Station } from "./model";

// ---- the server's answer ----
const sameStory = (a: readonly Station[], b: readonly Station[]) =>
  a.length === b.length && a.every((s, i) => s.title === b[i].title && s.body === b[i].body && s.image === b[i].image);

/** The same scene, cycle, window, texts and figures: nothing on the card would change. */
export function sameAmbience(a: Ambience | null | undefined, b: Ambience | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.scene === b.scene && a.layer === b.layer && a.cycle === b.cycle && a.until === b.until && a.title === b.title
    && a.greeting === b.greeting && a.subtitle === b.subtitle && a.intensity === b.intensity && a.year === b.year
    && a.years === b.years && a.firstName === b.firstName && sameStory(a.story, b.story);
}

/** The server's clock moves by the network's delay on every answer: within this, the correction is the same. */
export const SKEW_TOLERANCE_MS = 2000;

/** Whether a new answer changes anything the card shows or schedules (scene, its end, the next boundary, the clock's
 * correction beyond the network's jitter). Its arrival time alone does not. */
export function sameDecision(a: Decision | null | undefined, b: Decision | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return sameAmbience(a.ambience, b.ambience) && a.nextCheck === b.nextCheck && Math.abs(a.skew - b.skew) < SKEW_TOLERANCE_MS;
}

/** The new answer, keeping the previous scene's object when it is the same (so the card's props stay equal), and
 * whether subscribers must hear about it. */
export function mergeDecision(previous: Decision | null | undefined, next: Decision): { decision: Decision; changed: boolean } {
  const changed = !sameDecision(previous, next);
  const ambience = previous && sameAmbience(previous.ambience, next.ambience) ? previous.ambience : next.ambience;
  return { decision: ambience === next.ambience ? next : { ...next, ambience }, changed };
}

// ---- the settled frame ----
/** A track's settled value (p = 1: the last key). */
const rest = (track: Track | undefined, fallback: number) => (track?.length ? track[track.length - 1][1] : fallback);

/** Whether a part shows at all by day or in the evening (Ramadan's lantern). */
export const shownAt = (part: Part, evening: boolean) => !part.when || (part.when === "evening") === evening;

/** Whether a part can be seen once its scene has settled (p = 1): its opacity times its parents', and a scale that is not
 * zero. The parts that only play during the entrance (a page that flies off, a stamp lifted away) are left out of a
 * settled visit. */
export function visibleAtRest(part: Part, parentOpacity = 1): boolean {
  const opacity = rest(part.opacity, 1) * parentOpacity;
  const scale = rest(part.scale, 1);
  return opacity > 0.001 && Math.abs(scale * rest(part.sx, 1)) > 1e-4 && Math.abs(scale * rest(part.sy, 1)) > 1e-4;
}

/** Whether a part shows once settled, given its parent's settled opacity (the shared description's own reading,
 * core.js settledVisible, when the app has it). */
export type RestTest = (part: Part, parentOpacity: number) => boolean;

/** The parts to mount: every part shown at this time of day while an entrance can play; once settled, only those that
 * can be seen (children follow their parent's settled opacity). */
export function partsToMount(parts: readonly Part[], evening: boolean, settled: boolean, parentOpacity = 1, visible: RestTest = visibleAtRest): Part[] {
  return parts.filter((part) => shownAt(part, evening) && (!settled || visible(part, parentOpacity)));
}

/** A part's own settled opacity (its children multiply their own by it). */
export const restOpacity = (part: Part) => rest(part.opacity, 1);


// ---- a layer's frame ----
/** A frame as a transform string with fixed decimals (never an exponent, which Reanimated's parser rejects), holding only
 * the parts that move, so an unchanged frame compares equal and sends nothing. */
export function transformString(f: Frame, u: number, flags: number): string {
  "worklet";
  let t = "";
  if (flags & 1) t += `translateX(${(f.tx * u).toFixed(2)}px) `;
  if (flags & 2) t += `translateY(${(f.ty * u).toFixed(2)}px) `;
  if (flags & 4) t += `rotate(${f.rotate.toFixed(3)}deg) `;
  if (flags & 8) t += `scaleX(${f.sx.toFixed(4)}) `;
  if (flags & 16) t += `scaleY(${f.sy.toFixed(4)}) `;
  return t.trimEnd();
}

// ---- the weather's clock ----
/** The longest gap the clock accepts (a dropped frame or a resume never jumps the weather). */
export const MAX_FRAME_MS = 64;
/** Rain moves at up to 350 pt/s: one step per 60-Hz frame (a 90-Hz display keeps every frame, 120 Hz every second one). */
export const RAIN_STEP_MS = 11;
/** Snow falls at 9–29 pt/s: 30 steps a second move a flake at most about a point. */
export const SNOW_STEP_MS = 30;

/** The time the clock has waited, with this frame's gap. */
export function accumulate(waited: number, gap: number | null | undefined): number {
  "worklet";
  return waited + Math.min(MAX_FRAME_MS, gap ?? 16);
}

// ---- when the scene may move ----
export type Hold = {
  /** The card is scrolled away or covered by a window that Plus knows about (a sheet, the greeting, the panel). */
  still: boolean;
  /** Another window is over Plus («رتبتي», the preferences, a goal or a challenge). */
  covered: boolean;
  appActive: boolean;
  /** The rank badge plays (its scene comes first). */
  rankBusy: boolean;
  /** The screen has finished arriving and Plus's data is current or failed. */
  gate: boolean;
};

/** Whether the scene may move now: never before the screen has settled, never under a window or off screen, never while
 * the rank plays. */
export const sceneLive = (h: Hold) => h.gate && !h.still && !h.covered && h.appActive && !h.rankBusy;

/** The screen has settled for the scene: its arrival has finished and the programme is current, empty or failed. */
export const screenSettled = (arrived: boolean, data: { fetched: boolean; failed: boolean }) => arrived && (data.fetched || data.failed);

/** The entrance counts as seen once most of it has played (leaving Plus a moment after it started keeps it owed). */
export const SEEN_AT = 0.6;
