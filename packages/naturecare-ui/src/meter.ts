// The pump meter's rules (المتاح للقبض), kept pure so they are tested without a device: what stays available after a
// request, the share of the balance it leaves (the gauge), by how much a request goes over, where the quick picks land
// on the gauge, and the one moment a warning plays. PumpMeter draws them.

export type PumpMeterModel = {
  /** What the request leaves: never below zero. */
  remaining: number;
  /** The request as read (0 when empty, unreadable or not positive). */
  requested: number;
  /** remaining / available, in [0, 1]: 1 is a full gauge. 0 when there is no balance. */
  ratio: number;
  /** How much the request goes beyond the available amount (0 when it does not). */
  over: number;
  isOver: boolean;
  /** Where each mark (a quick-pick amount) leaves the gauge, as a share in (0, 1), largest first. */
  ticks: number[];
  /** The same ticks with the label of their pick («¼», «½»), when it has one. */
  tickMarks: { at: number; label?: string }[];
};

/** A quick-pick amount, optionally labelled for its tick. */
export type MeterMark = number | { amount: number; label?: string };

// Money is compared in piastres, so 100.3 − 0.1 is 100.2 and not 100.19999.
const cents = (n: number) => Math.round(n * 100);

export function pumpMeterModel({ available, requested, marks = [] }: { available: number; requested?: number | null; marks?: MeterMark[] }): PumpMeterModel {
  const have = Number.isFinite(available) ? Math.max(0, cents(available)) : 0;
  const ask = typeof requested === "number" && Number.isFinite(requested) && requested > 0 ? cents(requested) : 0;
  const left = Math.max(0, have - ask);
  const labelled = new Map<number, string | undefined>();
  if (have > 0) {
    for (const mark of marks) {
      const amount = typeof mark === "number" ? mark : mark.amount;
      if (!Number.isFinite(amount)) continue;
      const share = 1 - cents(amount) / have;
      if (share > 0 && share < 1 && !labelled.has(share)) labelled.set(share, typeof mark === "number" ? undefined : mark.label);
    }
  }
  const ticks = [...labelled.keys()].sort((a, b) => b - a);
  return {
    remaining: left / 100,
    requested: ask / 100,
    ratio: have > 0 ? left / have : 0,
    over: Math.max(0, ask - have) / 100,
    isOver: ask > have,
    ticks,
    tickMarks: ticks.map((at) => ({ at, label: labelled.get(at) })),
  };
}

/** The warning (a shake and one haptic) plays when the request crosses the available amount, never per keystroke. */
export function meterCrossing(wasOver: boolean, isOver: boolean): "over" | "back" | null {
  if (!wasOver && isOver) return "over";
  if (wasOver && !isOver) return "back";
  return null;
}
