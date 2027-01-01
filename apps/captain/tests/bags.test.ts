import test from "node:test";
import assert from "node:assert/strict";
import { bagOf, bagsOf, bagsLeft, changeToCarry, fillBag, nextBag, putIn, takeOut } from "../src/domain/bags.ts";
import { cashNotes } from "../src/domain/round-count.ts";
import { reconcilePrepared, type Prepared } from "../src/domain/picking.ts";
import { emptyRound, phaseOf, roundTitle } from "../src/domain/day.ts";
import type { Order } from "../src/domain/types.ts";

const item = (id: string, qty: number, name = "منتج " + id) => ({ id, product_id: "p" + id, qty, unit_price: 1, list_price: 1, products: { name } });
const order = (no: number, more: Partial<Order> = {}) => ({ id: "o" + no, order_no: no, status: "in_delivery", total: 1000, customer_name: "زبون", order_items: [item(no + "a", 2), item(no + "b", 1)], created_at: "2026-12-30T07:00:00Z", ...more }) as unknown as Order;

test("a bag is begun, short, ready, and says what is in it", () => {
  const o = order(45);
  assert.deepEqual([bagOf(o, {}).state, bagOf(o, {}).have, bagOf(o, {}).all], ["none", 0, 3]);
  const some = putIn({}, o, "45a", 1);
  assert.deepEqual([bagOf(o, some).state, bagOf(o, some).have], ["short", 1]);
  assert.equal(bagOf(o, fillBag({}, o)).state, "ready");
  assert.equal(bagOf(o, putIn(fillBag({}, o), o, "45b", 0)).state, "short");
  assert.throws(() => putIn({}, o, "45a", 3), /عدد/, "never more than the order holds");
  assert.throws(() => putIn({}, o, "zz", 1));
});

test("the new orders are packed before he sets out, and setting out keeps what he packed", () => {
  const fresh = order(52, { status: "assigned" }), packed = fillBag({}, fresh);
  assert.deepEqual(reconcilePrepared([fresh], packed), packed);
  assert.equal(bagOf({ ...fresh, status: "in_delivery" }, reconcilePrepared([{ ...fresh, status: "in_delivery" }], packed)).state, "ready");
  assert.deepEqual(reconcilePrepared([{ ...fresh, status: "no_answer" }], packed), {}, "a bag that comes back is checked anew");
});

test("a piece that left the order after he packed it is to be taken out of the bag", () => {
  const before = order(45), packed = fillBag({}, before);
  const less = { ...before, order_items: [{ ...before.order_items[0], qty: 1 }] } as Order;
  const kept = reconcilePrepared([less], packed), bag = bagOf(less, kept);
  assert.equal(bag.state, "fix");
  assert.deepEqual(bag.out.map((x) => [x.name, x.qty]), [["منتج 45a", 1], ["منتج 45b", 1]]);
  assert.deepEqual([bag.have, bag.all, bag.held], [1, 1, 3]);
  let clean = kept; for (const x of bag.out) clean = takeOut(clean, less, x.id);
  assert.deepEqual([bagOf(less, clean).state, bagOf(less, clean).out], ["ready", []]);
  const old: Prepared = { "45b": { product: "p45b", quantity: 1 } };
  assert.deepEqual(reconcilePrepared([less], old), {}, "what was kept before this version cannot say whose bag it was in");
});

test("the round's bags first, then those of the new orders; the next one that needs him", () => {
  const list = [order(54, { status: "assigned" }), order(48), order(45), order(9, { status: "delivered" }), order(7, { order_source: "captain_sale" })];
  const bags = bagsOf(list, fillBag({}, list[2]));
  assert.deepEqual(bags.map((b) => b.order.order_no), [45, 48, 54]);
  assert.equal(bagsLeft(bags), 2);
  assert.equal(nextBag(bags)?.order.order_no, 48);
  assert.equal(nextBag(bags, "o48")?.order.order_no, 54, "after this one, the one that follows it");
  assert.equal(nextBag(bags, "o54")?.order.order_no, 48);
  assert.equal(nextBag(bagsOf([list[2]], fillBag({}, list[2]))), undefined);
  const fast = (o: Order) => o.order_no === 54;
  assert.equal(nextBag(bags, undefined, undefined, fast)?.order.order_no, 54, "a fast order's bag comes before all, as its line in the list says");
  assert.equal(nextBag(bags, "o54", undefined, fast)?.order.order_no, 48);
  assert.equal(nextBag(bags, undefined, fast, fast)?.order.order_no, 48, "not while it is stopped");
  assert.equal(bagsLeft(bags, (o) => o.order_no === 54), 1, "a stopped order's bag is not waited for");
});

test("the change to carry covers the nearest round amount above each customer's", () => {
  // Each customer hands him the largest notes there are, 500 of the new pound: he gives back what is over the bill.
  const it = changeToCarry([order(1, { total: 1864 }), order(2, { total: 3105 }), order(3, { total: 900, payment_method: "shamcash_cod" }), order(4, { total: 1500 })]);
  assert.deepEqual(it.lines.map((l) => [l.order.order_no, l.gives, l.back]), [[1, 2000, 136], [2, 3500, 395]]);
  assert.equal(it.total, 540, "up to a sum that notes can make: the smallest is 10");
  for (const bills of [[1864, 3105], [1490], [1499], [1001], [1010, 2020, 3030, 4040, 5050], [1001, 1001, 1001, 1001, 1001]]) {
    const { total, notes } = changeToCarry(bills.map((total, i) => order(10 + i, { total })));
    assert.equal(notes.reduce((n, [note, count]) => n + note * count, 0), total, `the notes make the whole sum for ${bills}`);
    assert.ok(notes.every(([note, count]) => note < 500 && cashNotes.includes(note as never) && count > 0), "notes that exist, small enough to give back");
  }
  assert.equal(changeToCarry([]).total, 0);
});

test("the day opens on what he has to do now, and says it in its name", () => {
  const at = "2026-12-30T08:00:00Z", now = Date.parse("2026-12-30T10:00:00Z");
  const fresh = order(1, { status: "assigned" }), out = order(2), done = order(3, { status: "delivered", delivered_at: at });
  assert.deepEqual([phaseOf([fresh, out], { now }), phaseOf([fresh, done], { now }), phaseOf([done], { now }), phaseOf([], { now })], ["round", "prep", "close", "round"]);
  assert.equal(phaseOf([done], { now, closedAt: "2026-12-30T09:00:00Z" }), "round", "a closed round is not closed again");
  assert.equal(phaseOf([fresh, out], { now, postponed: (o) => o.id === "o2" }), "prep");
  assert.equal(roundTitle("round", { left: 6, bags: 0 }), "بقي 6 طلبات");
  assert.deepEqual([roundTitle("prep", { left: 0, bags: 5 }), roundTitle("prep", { left: 0, bags: 0 }), roundTitle("close", { left: 0, bags: 0 }), roundTitle("round", { left: 0, bags: 0 })], ["بقي 5 أكياس", "الأكياس جاهزة", "أغلق جولتك", ""]);
});

test("a round without an order in it says why, and where to go", () => {
  assert.deepEqual(emptyRound({ stopped: 2, fresh: 1, delivered: 3 }), { title: "كل ما بقي متوقف", text: "لا طلب تستطيع تسليمه الآن. راجع أسباب الإيقاف أدناه." });
  assert.equal(emptyRound({ stopped: 0, fresh: 0, delivered: 3 }).go, "close");
  assert.deepEqual([emptyRound({ stopped: 0, fresh: 4, delivered: 0 }).go, emptyRound({ stopped: 0, fresh: 4, delivered: 0 }).text], ["prep", "معك 4 طلبات. جهّز أكياسها ثم انطلق."]);
  assert.equal(emptyRound({ stopped: 0, fresh: 0, delivered: 0 }).title, "لا طلبات معك الآن");
});
