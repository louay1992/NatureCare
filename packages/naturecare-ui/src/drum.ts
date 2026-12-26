// The pump counter's drum, as pure rules: how a figure is printed, which way the wheels roll, the path a wheel takes
// on its strip (rolling through 9→0 or 0→9 instead of rewinding), when each place starts, and which wheels enter or
// leave when the number of digits changes. PumpCounter draws them.

/** A wheel's strip prints 0–9 twice, so a roll of up to nine steps either way stays on it, and one more 0 at its foot:
 *  a down roll caught between 9 and 10 starts just past position 19, and the half below must still show a figure. */
export const DRUM_FIGURES = 21;
export function drumStrip(): string[] {
  return Array.from({ length: DRUM_FIGURES }, (_, index) => String(index % 10));
}
export type RollDirection = 1 | -1;

/** The figure as every amount in the apps reads: Latin digits, thousands grouped with commas, up to two decimals. A
 *  counter never shows a negative figure. */
export function pumpFigure(value: number): string {
  const v = Number.isFinite(value) ? Math.max(0, value) : 0;
  const [whole, fraction] = (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "").split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
}

export function rollDirection(previous: number, next: number): RollDirection | 0 {
  return next > previous ? 1 : next < previous ? -1 : 0;
}

const mod10 = (n: number) => ((n % 10) + 10) % 10;
const EPSILON = 1e-9;

/**
 * A wheel's path on its strip of two turns (positions 0–19, position p shows figure p mod 10). Moving up it rolls
 * forward from the first turn; moving down it rolls backward from the second, so a wrap rolls through and the longest
 * roll (just under ten steps) still lands on the strip. `from` may be fractional: a roll caught mid-flight carries on
 * from where the wheel is (moving it to the same figure on the other turn is invisible). `whole`: a wheel whose figure
 * stays turns once all the way round instead of standing still (see wholeTurn).
 */
export function drumRoll(from: number, to: number, direction: RollDirection, whole = false): { start: number; end: number; steps: number } {
  const at = mod10(from);
  let steps = direction === 1 ? mod10(to - at) : mod10(at - to);
  if (steps < EPSILON || steps > 10 - EPSILON) steps = whole ? 10 : 0;
  if (!steps) return { start: at, end: at, steps: 0 };
  if (direction === 1) return { start: at, end: at + steps, steps };
  return { start: at + 10, end: at + 10 - steps, steps };
}

/** Whether the figure moved while its last wheel kept its digit (8 to 18): a pump's units wheel has then gone round. */
export function wholeTurn(previous: string, next: string): boolean {
  return !!previous && previous !== next && previous.at(-1) === next.at(-1);
}

export type DrumFlight = { start: number; end: number; t0: number; delay: number; duration: number };

/** Where a rolling wheel is at `now` (ms), given its easing; null when nothing is in flight. */
export function flightPosition(flight: DrumFlight | null, now: number, ease: (t: number) => number): number | null {
  if (!flight) return null;
  const elapsed = now - flight.t0 - flight.delay;
  if (elapsed <= 0) return flight.start;
  if (elapsed >= flight.duration) return flight.end;
  return flight.start + (flight.end - flight.start) * ease(elapsed / flight.duration);
}

/** How a counter rolls: `default` for balances and goals (a calm meter), `brisk` where the figure answers her typing
 *  (the product page's customer price, owner's brief of 7 December 2026: every wheel lands within 220–320 ms), `meter` where the run
 *  itself is the point (the profit rates as a plan is chosen, owner's decision of 25 December 2026: 450–720 ms, and the
 *  units go round once when only a higher place changed, as a fuel pump's do). */
export type RollPace = "default" | "brisk" | "meter";

/** The units lead and each higher place follows (30ms, 20ms brisk, 40ms meter); a longer roll takes a little longer (capped). */
export function rollTiming(steps: number, place: number, pace: RollPace = "default"): { delay: number; duration: number } {
  if (pace === "brisk") return { delay: Math.max(0, place) * 20, duration: steps > 0 ? Math.min(320, 220 + steps * 11) : 0 };
  if (pace === "meter") return { delay: Math.max(0, place) * 40, duration: steps > 0 ? Math.min(720, 420 + steps * 30) : 0 };
  return { delay: Math.max(0, place) * 30, duration: steps > 0 ? Math.min(440, 240 + steps * 20) : 0 };
}

/** A place that grows in or collapses away when the digit count changes, at the brisk pace: quicker than the kit's
 *  duration.enter (280ms) and duration.exit (200ms) that the default pace uses, so it keeps up with brisk rolls
 *  (220–320ms). Both ways ease out (PumpCounter). */
export const briskSlotTiming = { enter: 220, leave: 160 } as const;

export type DrumSlot = {
  /** Stable from the right of the figure, so wheels keep their identity when a leading digit comes or goes. */
  key: string;
  char: string;
  /** The figure on a wheel; null for a separator. */
  digit: number | null;
  /** Digits to the right of this one (the units are 0): what the stagger counts. */
  place: number;
  state: "stay" | "enter" | "leave";
};

function slotsOf(text: string): DrumSlot[] {
  const chars = text.split("");
  let digitsRight = 0;
  const out: DrumSlot[] = [];
  for (let index = chars.length - 1; index >= 0; index--) {
    const char = chars[index];
    const isDigit = /\d/.test(char);
    const position = chars.length - 1 - index;
    // A separator counts the digits to its right too, so it shares the place of the digit on its left.
    out.unshift({ key: (isDigit ? "d" : "s") + position, char, digit: isDigit ? Number(char) : null, place: digitsRight, state: "stay" });
    if (isDigit) digitsRight += 1;
  }
  return out;
}

/** The wheels to draw for `next`, with those of `previous` that no longer exist kept as leaving (they collapse). */
export function drumSlots(previous: string, next: string): DrumSlot[] {
  const now = slotsOf(next);
  if (!previous) return now;
  const before = slotsOf(previous);
  const kept = new Set(before.map(({ key }) => key));
  const present = new Set(now.map(({ key }) => key));
  const merged = [
    ...now.map((slot) => (kept.has(slot.key) ? slot : { ...slot, state: "enter" as const })),
    ...before.filter(({ key }) => !present.has(key)).map((slot) => ({ ...slot, state: "leave" as const })),
  ];
  const position = (slot: DrumSlot) => Number(slot.key.slice(1));
  // Left to right: the highest position first; where a separator and a digit swap at one position, the leaving one first.
  return merged.sort((a, b) => position(b) - position(a) || (a.state === "leave" ? -1 : b.state === "leave" ? 1 : 0));
}

/** The next slots, with the wheels of an earlier change that are still collapsing (not in the new figure) kept leaving,
 *  so a second change mid-collapse does not snap the row narrower. */
export function carryLeaving(previous: DrumSlot[], next: DrumSlot[]): DrumSlot[] {
  const present = new Set(next.map(({ key }) => key));
  const leaving = previous.filter((slot) => slot.state === "leave" && !present.has(slot.key));
  if (!leaving.length) return next;
  const position = (slot: DrumSlot) => Number(slot.key.slice(1));
  return [...next, ...leaving].sort((a, b) => position(b) - position(a) || (a.state === "leave" ? -1 : b.state === "leave" ? 1 : 0));
}
