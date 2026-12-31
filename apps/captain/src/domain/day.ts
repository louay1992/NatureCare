// The captain's day in numbers, for the flower of the bar and the round's page. Pure.
import { countAr, ORDERS } from "./arabic.ts";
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

export type Phase = "prep" | "round" | "close";
export const BAGS = { one: "كيس واحد", two: "كيسان", few: "أكياس", many: "كيسًا" };
type Day = { closedAt?: string | null; postponed?: (o: Order) => boolean; now?: number };
/** What he carries now and may deliver in this round: what waits for another day is not of it. */
export const inRound = (orders: Order[], postponed?: (o: Order) => boolean) => carried(orders).filter((o) => o.status === "in_delivery" && !postponed?.(o));
/** Where his day stands: on the way while he carries anything, else packing what is new, else closing what he delivered. */
export function phaseOf(orders: Order[], { closedAt, postponed, now }: Day = {}): Phase {
  const mine = carried(orders);
  if (inRound(mine, postponed).length) return "round";
  if (mine.some((o) => o.status === "assigned" && !postponed?.(o))) return "prep";
  return deliveredThisRound(mine, closedAt, now).length ? "close" : "round";
}
/** The head of the round says the news itself; empty when there is none, and the day stands there. */
export function roundTitle(phase: Phase, { left, bags }: { left: number; bags: number }) {
  if (phase === "prep") return bags ? "بقي " + countAr(bags, BAGS) : "الأكياس جاهزة";
  if (phase === "close") return "أغلق جولتك";
  return left ? "بقي " + countAr(left, ORDERS) : "";
}
/** No order he can go to: why, and where he goes from here. */
export function emptyRound({ stopped, fresh, delivered }: { stopped: number; fresh: number; delivered: number }): { title: string; text: string; go?: Phase } {
  if (stopped) return { title: "كل ما بقي متوقف", text: "لا طلب تستطيع تسليمه الآن. راجع أسباب الإيقاف أدناه." };
  if (delivered) return { title: "سلّمت كل طلباتك", text: fresh ? `بقي ${countAr(fresh, ORDERS)} لم تبدأها. ابدأها أو أغلق جولتك.` : "عدّ نقدك ثم أغلق جولتك.", go: "close" };
  if (fresh) return { title: "لم تبدأ جولتك بعد", text: `معك ${countAr(fresh, ORDERS)}. جهّز أكياسها ثم انطلق.`, go: "prep" };
  return { title: "لا طلبات معك الآن", text: "يصلك إشعار فور إسناد طلب إليك، ويظهر هنا." };
}
