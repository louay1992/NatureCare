// Order statuses heard as they change (owner, 9 December 2026). Orders reach the phone by polling, a push or the order's
// own tracking; between two copies of the list, the order whose status moved plays the sound of its new status. A new
// order (her own send already has its sound) and the first copy read play nothing. Several changes at once play the one
// that matters most to her, never a burst.
import type { SoundId } from "@naturecare/ui";

const sounds: Record<string, SoundId> = {
  new: "st_new", assigned: "st_assigned", in_delivery: "st_in_delivery", no_answer: "st_no_answer", other: "st_other",
  delivered: "delivered", cancelled: "st_cancelled", returned: "st_returned", closed: "st_closed",
};
// Most important first: what she is paid for, then what needs her, then the rest of the road.
const weight: SoundId[] = ["delivered", "st_no_answer", "st_returned", "st_cancelled", "st_in_delivery", "st_assigned", "st_other", "st_closed", "st_new"];

export type StatusSnapshot = ReadonlyMap<string, string>;
export function statusSnapshot(orders: readonly { id: string; status: string }[]): StatusSnapshot {
  return new Map(orders.map((order) => [order.id, order.status]));
}

/** The sound for the move from `before` to `after`, or null (nothing moved, only new orders, or the first copy). */
export function orderStatusSound(before: StatusSnapshot | undefined, after: StatusSnapshot): SoundId | null {
  if (!before) return null;
  let best: SoundId | null = null;
  for (const [id, status] of after) {
    const was = before.get(id);
    if (was === undefined || was === status) continue;
    const sound = sounds[status];
    if (sound && (!best || weight.indexOf(sound) < weight.indexOf(best))) best = sound;
  }
  return best;
}
