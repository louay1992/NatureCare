// The bags of the round: one for every order, with the order's own number. What he put in is kept on this phone only; an order that changed
// after he packed it says which piece leaves the bag. The new orders are packed before he sets out. Pure.
import type { Prepared } from "./picking.ts";
import { isPrivate } from "./operations.ts";
import { cashNotes } from "./round-count.ts";
import { take } from "./stand.ts";
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";
import type { Item, Order } from "./types.ts";

export type BagItem = { id: string; product: string; name: string; /** What the order holds, and what of it is in the bag. */ need: number; put: number; item: Item };
export type BagState = "none" | "short" | "fix" | "ready";
export type Bag = { order: Order; items: BagItem[]; /** In the bag, and no longer in the order. */ out: { id: string; name: string; qty: number }[]; have: number; all: number; /** Every piece in it, those to take out included. */ held: number; state: BagState };

const productOf = (item: Item) => item.product_id || "name:" + item.products.name;
const whole = (n: unknown) => Math.max(0, Math.floor(Number(n) || 0));

export function bagOf(order: Order, prepared: Prepared): Bag {
  const items = order.order_items.map((item): BagItem => {
    const product = productOf(item), old = prepared[item.id], need = whole(item.qty);
    return { id: item.id, product, name: item.products.name, need, put: old?.product === product ? Math.min(need, whole(old.quantity)) : 0, item };
  }).filter((it) => it.need > 0);
  const own = new Map(items.map((it) => [it.id, it]));
  const out = Object.entries(prepared).flatMap(([id, line]) => {
    if (line.order !== order.id) return [];
    const it = own.get(id), extra = whole(line.quantity) - (it && it.product === line.product ? it.need : 0);
    return extra > 0 ? [{ id, name: line.name || it?.name || "", qty: extra }] : [];
  });
  const all = items.reduce((n, it) => n + it.need, 0), have = items.reduce((n, it) => n + it.put, 0);
  return { order, items, out, have, all, held: have + out.reduce((n, x) => n + x.qty, 0), state: out.length ? "fix" : all > 0 && have === all ? "ready" : have ? "short" : "none" };
}
/** This many of the piece are in the bag now. */
export function putIn(prepared: Prepared, order: Order, id: string, count: number): Prepared {
  const it = bagOf(order, prepared).items.find((x) => x.id === id);
  if (!it) throw Error("تغيّر الطلب. افتح الكيس من جديد.");
  if (!Number.isSafeInteger(count) || count < 0 || count > it.need) throw Error("راجع عدد القطع");
  const next = { ...prepared };
  if (count) next[id] = { product: it.product, quantity: count, order: order.id, name: it.name };
  else delete next[id];
  return next;
}
export const fillBag = (prepared: Prepared, order: Order) => bagOf(order, prepared).items.reduce((next, it) => putIn(next, order, it.id, it.need), prepared);
/** The piece that left the order is out of the bag. */
export function takeOut(prepared: Prepared, order: Order, id: string): Prepared {
  const line = prepared[id], it = bagOf(order, prepared).items.find((x) => x.id === id && x.product === line?.product), next = { ...prepared };
  if (!line || line.order !== order.id) return prepared;
  if (it && it.need > 0) next[id] = { ...line, quantity: it.need };
  else delete next[id];
  return next;
}

/** Those he packs: what goes out in this round, then what was given to him and has not left yet, each by number. */
export function bagsOf(orders: Order[], prepared: Prepared) {
  const by = (status: Order["status"]) => orders.filter((o) => o.status === status && !isPrivate(o)).sort((a, b) => a.order_no - b.order_no);
  return [...by("in_delivery"), ...by("assigned")].map((order) => bagOf(order, prepared));
}
export const bagsLeft = (bags: Bag[], stopped?: (order: Order) => boolean) => bags.filter((bag) => bag.state !== "ready" && !stopped?.(bag.order)).length;
/** The next bag that needs him: after `from` in their order, else the first. */
export function nextBag(bags: Bag[], from?: string, stopped?: (order: Order) => boolean, first?: (order: Order) => boolean) {
  const waiting = (bag: Bag) => bag.state !== "ready" && bag.order.id !== from && !stopped?.(bag.order), at = bags.findIndex((bag) => bag.order.id === from);
  return bags.find((bag) => first?.(bag.order) && waiting(bag)) ?? bags.find((bag, i) => i > at && waiting(bag)) ?? bags.find(waiting);
}

/** By product: how many of it go into which bags. What is still to be given out comes first. */
export function piecesOf(bags: Bag[]) {
  const rows = new Map<string, { product: string; name: string; item: Item; left: number; bags: { bag: Bag; it: BagItem }[] }>();
  for (const bag of bags) for (const it of bag.items) {
    const row = rows.get(it.product) ?? { product: it.product, name: it.name, item: it.item, left: 0, bags: [] };
    row.left += it.need - it.put; row.bags.push({ bag, it }); rows.set(it.product, row);
  }
  return [...rows.values()].sort((a, b) => Number(b.left > 0) - Number(a.left > 0) || a.name.localeCompare(b.name, "ar"));
}

// Every bill is paid with the largest notes, and what goes back is less than one of them. The 25 is left out: with the others it makes no sum
// that they do not make alone, and one kind less is one pile less to gather.
const ROUND = cashNotes[0], NOTES = [200, 100, 50, 10] as const, LEAST = 10;
/** Small money to take with him: what he gives back if every customer hands him the nearest round amount above his bill. */
export function changeToCarry(orders: Order[], replies?: Record<string, OrderReply>) {
  const lines = orders.flatMap((order) => {
    const it = take(order, replies?.[order.id]);
    if (it.kind !== "cash" || it.sham) return [];
    const gives = Math.ceil(it.due / ROUND) * ROUND;
    return gives > it.due ? [{ order, gives, back: gives - it.due }] : [];
  });
  const total = Math.ceil(lines.reduce((n, l) => n + l.back, 0) / LEAST) * LEAST, notes: [number, number][] = [];
  let left = total;
  for (const note of NOTES) {
    // More than half in the largest notes, and enough of the small ones to give back an exact sum.
    const count = note === LEAST ? Math.round(left / note) : Math.floor((left * 0.6) / note);
    if (count) { notes.push([note, count]); left -= note * count; }
  }
  return { lines, total, notes };
}
