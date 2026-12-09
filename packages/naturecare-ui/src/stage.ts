// The home's hero stage (owner's brief, 8 December 2026): one frame of a fixed height in which the marketer's panels take
// turns. The frame never grows or shrinks between panels, so nothing under it moves; only the content inside changes.
// These are the stage's rules, kept apart from its drawing so they can be tested: the height for a screen and a text
// size, the story segments under the panels, the turn a drag asks for, the step from one panel to the next.

/** The stage at the default text size on a phone of 360pt and wider (owner's choice: 232). */
export const STAGE_HEIGHT = 232;
/** The row of controls at the foot of the stage: arrows, segments, pause. */
export const STAGE_FOOTER = 44;
/** How long a panel stays before the next one comes, unless she holds it, pauses or turns it herself. */
export const STAGE_DWELL = 7000;
/** Most segments drawn at once; a longer stage shows a window around the panel in front. */
export const STAGE_SEGMENTS_MAX = 9;

export const stageMotion = {
  /** A panel's content arriving (each line `stagger` after the one above it). */
  enter: 300,
  /** The content leaving: shorter than the arrival. */
  exit: 180,
  stagger: 48,
  /** How far the content travels as it arrives or leaves, in the direction of the turn. */
  shift: 22,
  /** The backdrop (glow and watermark) settles more slowly than the text, for depth. */
  backdrop: 620,
  /** A drag turns the panel past this share of the stage's width, or on a flick faster than `flick` pt/s. */
  turnShare: 0.28,
  flick: 480,
  /** Past the first or the last panel the drag is resisted. */
  resist: 0.32,
} as const;

/**
 * The stage's height for a screen `width` points wide and the text scale she reads at (the system size, capped as the
 * apps' text is, times the app's own size). One height for every panel: the larger text gets a taller frame, still the
 * same for all of them, and a narrow phone a little more room for the lines that wrap there.
 */
export function stageHeight(width: number, textScale: number): number {
  const scale = Number.isFinite(textScale) ? Math.max(1, Math.min(1.85, textScale)) : 1;
  const narrow = width > 0 && width < 340 ? 16 : 0;
  return Math.round(STAGE_HEIGHT + (scale - 1) * 190 + narrow);
}

/** The panel `by` steps from `index`, wrapping round both ends. */
export function stageStep(index: number, by: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + by) % count) + count) % count;
}

export type StageSegment = {
  /** The panel's place in the whole stage. */
  index: number;
  state: "seen" | "current" | "ahead";
  /** An edge of the window with more panels beyond it: drawn shorter and fainter. */
  edge: boolean;
};

/** The segments under the stage: one per panel, or a window of `max` around the one in front of a longer stage. */
export function stageSegments(count: number, index: number, max = STAGE_SEGMENTS_MAX): StageSegment[] {
  if (count < 2) return [];
  const current = Math.max(0, Math.min(count - 1, index));
  const size = Math.min(count, Math.max(3, max));
  const start = Math.max(0, Math.min(count - size, current - Math.floor(size / 2)));
  return Array.from({ length: size }, (_, offset) => {
    const at = start + offset;
    return {
      index: at,
      state: at < current ? "seen" : at === current ? "current" : "ahead",
      edge: (offset === 0 && start > 0) || (offset === size - 1 && start + size < count),
    };
  });
}

/**
 * The turn a drag asks for when she lets go: +1 for the next panel, -1 for the previous one, 0 to settle back. In
 * Arabic the next panel lies to the left, so it comes with a drag to the right, as in every gallery of both apps.
 */
export function stageRelease(dx: number, vx: number, width: number): -1 | 0 | 1 {
  "worklet";
  const far = Math.abs(dx) > Math.max(40, width * stageMotion.turnShare);
  const flick = Math.abs(vx) > stageMotion.flick && Math.sign(vx) === Math.sign(dx) && Math.abs(dx) > 12;
  if (!far && !flick) return 0;
  return dx > 0 ? 1 : -1;
}

/** A finger still for longer than this (ms) before it lifts is not flicking, whatever its last move's speed was. */
export const STAGE_STILL = 100;

/**
 * The release speed to judge (pt/s): Gesture Handler keeps the last move's velocity through a hold (on the web it is not
 * updated on the lift at all), so a slow short drag, a pause and a lift would read as a flick and turn the panel. A speed
 * whose last move is more than STAGE_STILL old counts as zero, as the deck's releaseSpeed does.
 */
export function stageReleaseSpeed(vx: number, sinceMove: number): number {
  "worklet";
  if (!Number.isFinite(vx) || sinceMove > STAGE_STILL) return 0;
  return vx;
}

/** The drag as the content follows it: one to one, resisted when the stage has a single panel. */
export function stageDrag(dx: number, count: number): number {
  "worklet";
  return count > 1 ? dx : dx * stageMotion.resist;
}

/** What a screen reader hears for the stage's place. */
export const stagePlace = (index: number, count: number) => `البطاقة ${index + 1} من ${count}`;
