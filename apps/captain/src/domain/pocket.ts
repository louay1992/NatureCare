// «من الكيس»: which order the bag in his hand belongs to. He touches its number, or types how it begins. Pure.
import type { NameParts, NumberTone } from "../../../../packages/naturecare-ui/src/leaf/Numbers";
import { adminPayment, awaitingPayment, cashDue, doorLine } from "./model.ts";
import { cleanAddress } from "./location.ts";
import type { Order } from "./types.ts";

/** What else is known about an order that decides how its number stands. */
export type Signals = { /** The customer objects or asked to change: nothing is handed over. */ stopped?: boolean; /** Its goods are not all with him. */ held?: boolean; /** It changed since he last looked. */ changed?: boolean; /** The result of a delivery is not known yet. */ unknown?: boolean };

/** One word on the number, and its tone: what he must know before he takes the bag out. */
export function bagWord(order: Order, known: Signals = {}): { word?: string; tone: NumberTone } {
  if (known.stopped) return { word: "متوقف", tone: "stop" };
  if (known.unknown) return { word: "غير مؤكد", tone: "wait" };
  if (awaitingPayment(order)) return { word: "لم يُدفع", tone: "wait" };
  if (known.held) return { word: "ناقص", tone: "" };
  if (known.changed) return { word: "عُدّل", tone: "" };
  if (cashDue(order) <= 0) return { word: "مدفوع", tone: "free" };
  return { tone: "" };
}
const done = (order: Order) => order.status === "delivered" || order.status === "cancelled" || order.status === "returned";
/** Those he may be holding: what goes out in this round, by number. */
export const inHand = (orders: Order[]) => orders.filter((order) => order.status === "in_delivery").sort((a, b) => a.order_no - b.order_no);
/** The orders whose number begins with what he typed: what he carries first, then by number; one with exactly that number stands alone. */
export function found(orders: Order[], typed: string) {
  if (!typed) return [];
  const mine = orders.filter((order) => order.status !== "cancelled" && order.status !== "returned" && String(order.order_no).startsWith(typed));
  const rank = (order: Order) => (order.status === "in_delivery" ? 0 : done(order) ? 2 : 1);
  return mine.sort((a, b) => rank(a) - rank(b) || a.order_no - b.order_no);
}
/** One order is meant: the only one that begins so, or the one with exactly that number. */
export const meant = (hits: Order[], typed: string) => hits.find((order) => String(order.order_no) === typed) ?? (hits.length === 1 ? hits[0] : undefined);

/** Where it goes, in one line. The home's own address when he climbs, else what the customer wrote, else the area. */
export function placeOf(order: Order, area?: string | null) {
  return doorLine(order.door_address) || cleanAddress(order.customer_address) || area || order.governorate || "";
}
/** What he takes there, in his words. */
export function takes(order: Order, money: (n: number) => string) {
  const due = cashDue(order);
  if (awaitingPayment(order)) return "لا تسلّمه قبل أن يصل الدفع";
  if (due > 0) return "تحصّل " + money(due);
  return adminPayment(order) || order.payment_method === "shamcash_prepaid" ? "مدفوع بشام كاش، لا تحصّل شيئاً" : "مدفوع، لا تحصّل شيئاً";
}

const words = (name: string) => name.trim().replace(/\s+/g, " ");
/** Two customers with nearly one name on the same day: what tells this one from the other, to be drawn with a line under it. */
export function nameParts(name: string, others: readonly string[]): NameParts | string {
  const own = words(name), first = own.split(" ")[0];
  const like = others.map(words).find((other) => other !== own && first.length > 1 && other.split(" ")[0] === first && Math.abs(other.length - own.length) <= 4 && shared(own, other) >= Math.min(own.length, other.length) * 0.6);
  if (!like) return own;
  let start = 0, tail = 0;
  while (start < own.length && own[start] === like[start]) start++;
  while (tail < own.length - start && tail < like.length - start && own[own.length - 1 - tail] === like[like.length - 1 - tail]) tail++;
  let end = Math.max(start + 1, own.length - tail);
  while (end < own.length && own[end] !== " ") end++;
  if (start >= own.length) return own;
  return [own.slice(0, start), own.slice(start, end), own.slice(end)];
}
function shared(a: string, b: string) {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  let m = 0;
  while (m < a.length - n && m < b.length - n && a[a.length - 1 - m] === b[b.length - 1 - m]) m++;
  return n + m;
}
