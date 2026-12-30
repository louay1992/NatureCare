// The captain's day in numbers, for the flower of the bar and the round's page. Pure.
import { damascusDay } from "./operations34.ts";
import { isPrivate } from "./operations.ts";
import { isShipping } from "./shipping.ts";
import type { Order } from "./types.ts";

/** What he carries to customers' homes today: his own sales and the parcels of the shipping companies have their own pages. */
export const carried = (orders: Order[]) => orders.filter((o) => !isPrivate(o) && !isShipping(o));
/** Delivered since this round began: today, and after the last round he closed. */
export function deliveredThisRound(orders: Order[], closedAt?: string | null, now: number = Date.now()) {
  const today = damascusDay(now), from = closedAt ? Date.parse(closedAt) : 0;
  return orders.filter((o) => o.status === "delivered" && !!o.delivered_at && damascusDay(Date.parse(o.delivered_at)) === today && Date.parse(o.delivered_at) > from);
}
/** «سُلّم 3 من 9»: the leaves of the day's flower. What waits for another day is not of this one. */
export function dayCount(orders: Order[], { closedAt, postponed, now }: { closedAt?: string | null; postponed?: (o: Order) => boolean; now?: number } = {}) {
  const mine = carried(orders), delivered = deliveredThisRound(mine, closedAt, now).length;
  return { delivered, all: delivered + mine.filter((o) => o.status === "in_delivery" && !postponed?.(o)).length };
}
