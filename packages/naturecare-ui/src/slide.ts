// Slide-to-confirm decisions, kept pure so they are tested without a device. The layout is right to left: the thumb
// starts on the right and travels left, so a move towards the end is a negative dx and the thumb's offset runs from 0
// down to −travel.

export const slideRules = {
  /** Armed at 82% of the travel: letting go sends. */
  arm: 0.82,
  /** Once armed, it disarms only below 78% (no flicker on the line). */
  disarm: 0.78,
  /** A fast fling towards the end sends from 60%. */
  fling: 0.6,
  /** px per ms towards the end that count as a fling. */
  flingVelocity: 0.5,
  /** The chevron becomes the send glyph from here. */
  morph: 0.7,
  /** Light haptic ticks. */
  ticks: [1 / 3, 2 / 3] as readonly number[],
  /** The most the thumb gives past the end, in dp. */
  stretch: 12,
  /** Pulled back past the start it gives no more than the track's inset, so it never meets the wall. */
  startStretch: 4,
  /** Without dragging: a tap arms, a second tap within this many ms sends. */
  tapWindow: 3000,
  /** A touch that moves less than this (dp) is a tap. */
  tapSlop: 8,
};

// Rubber band: the further past the edge, the less it gives, approaching the stretch but never reaching it.
const give = (over: number, stretch: number) => stretch * (1 - 1 / (1 + over / (stretch * 3)));

/** The thumb's translateX for a finger moved by dx (≤ 0 is towards the end), with resistance past either end. */
export function slideOffset(dx: number, travel: number, stretch: number = slideRules.stretch, startStretch: number = slideRules.startStretch): number {
  const end = -Math.max(0, travel);
  if (dx > 0) return give(dx, startStretch);
  if (dx < end) return end - give(end - dx, stretch);
  return dx === 0 ? 0 : dx;
}

/** The share of the travel covered, in [0, 1]. */
export function slideProgress(offset: number, travel: number): number {
  if (!(travel > 0)) return 0;
  return Math.min(1, Math.max(0, -offset / travel));
}

export function slidePhase(progress: number, wasArmed: boolean): "idle" | "armed" {
  return progress >= (wasArmed ? slideRules.disarm : slideRules.arm) ? "armed" : "idle";
}

/** What letting go does. velocity: px per ms towards the end (negative is back towards the start). */
export function slideRelease({ progress, velocity }: { progress: number; velocity: number }): "send" | "return" {
  if (velocity <= -slideRules.flingVelocity) return "return";
  if (progress >= slideRules.arm) return "send";
  if (progress >= slideRules.fling && velocity >= slideRules.flingVelocity) return "send";
  return "return";
}

/** The light ticks to play as the thumb reaches `progress`: only those above the highest already played, so a wobble
 *  back and forth is silent. `highest` starts at 0 and is reset when she lets go. */
export function firedTicks(highest: number, progress: number, ticks: readonly number[] = slideRules.ticks): { play: number[]; highest: number } {
  const play = ticks.filter((tick) => tick > highest && tick <= progress);
  return { play, highest: play.length ? play[play.length - 1] : highest };
}

/** A tap on the thumb: the first arms the slide (it glides to the end and waits), a second one before `armedUntil`
 *  sends. */
export function slideTap(armedUntil: number | null, now: number): "arm" | "send" {
  return armedUntil != null && now <= armedUntil ? "send" : "arm";
}

/** The ticks crossed moving from one progress to the next, in the order they were crossed. */
export function crossedTicks(previous: number, next: number, ticks: readonly number[] = slideRules.ticks): number[] {
  if (next > previous) return ticks.filter((tick) => previous < tick && tick <= next);
  if (next < previous) return ticks.filter((tick) => next <= tick && tick < previous).reverse();
  return [];
}
