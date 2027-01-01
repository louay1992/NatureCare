import test from "node:test";
import assert from "node:assert/strict";
import { bagWord, found, inHand, meant, nameParts, placeOf, takes } from "../src/domain/pocket.ts";
import { dayCount } from "../src/domain/day.ts";
import type { Order } from "../src/domain/types.ts";

const order = (no: number, more: Partial<Order> = {}) => ({ id: "o" + no, order_no: no, status: "in_delivery", total: 1000, customer_name: "زبون " + no, order_items: [], created_at: "2026-12-30T07:00:00Z", ...more }) as unknown as Order;

test("«من الكيس» holds what he carries now, by number", () => {
  assert.deepEqual(inHand([order(51), order(45), order(9, { status: "assigned" }), order(48), order(7, { status: "delivered" })]).map((o) => o.order_no), [45, 48, 51]);
});

test("typing a number finds what begins with it, what he carries first; a cancelled order is not found", () => {
  const all = [order(41, { status: "delivered" }), order(47, { status: "assigned" }), order(45), order(4), order(43, { status: "cancelled" }), order(5)];
  assert.deepEqual(found(all, "4").map((o) => o.order_no), [4, 45, 47, 41]);
  assert.deepEqual(found(all, ""), []);
  assert.equal(meant(found(all, "4"), "4")?.order_no, 4, "the exact number is meant, though others begin so");
  assert.equal(meant(found(all, "45"), "45")?.order_no, 45);
  assert.equal(meant(found([order(45), order(48)], "4"), "4"), undefined, "two begin so: he goes on typing");
  assert.equal(meant(found([order(3020)], "3"), "3")?.order_no, 3020, "only one begins so");
});

test("one word on the number says what he must know before he takes the bag out", () => {
  assert.deepEqual(bagWord(order(1)), { tone: "" });
  assert.deepEqual(bagWord(order(1), { stopped: true, held: true }), { word: "متوقف", tone: "stop" });
  assert.deepEqual(bagWord(order(1), { held: true }), { word: "ناقص", tone: "" });
  assert.deepEqual(bagWord(order(1, { payment_method: "shamcash_prepaid", payment_status: "due" })), { word: "لم يُدفع", tone: "wait" });
  assert.deepEqual(bagWord(order(1, { order_source: "personal_wallet" })), { word: "مدفوع", tone: "free" });
});

test("what he takes is never an amount when nothing is due", () => {
  const money = (n: number) => n + " ل.س";
  assert.equal(takes(order(1, { total: 90000 }), money), "تحصّل 90000 ل.س");
  assert.equal(takes(order(1, { order_source: "personal_wallet" }), money), "مدفوع، لا تحصّل شيئاً");
  assert.match(takes(order(1, { payment_method: "shamcash_prepaid", payment_status: "due" }), money), /^لا تسلّمه/);
});

test("where it goes: his home's address when the captain climbs, else what the customer wrote, else the area", () => {
  assert.equal(placeOf(order(1, { customer_address: "شارع الجلاء" }), "المزة"), "شارع الجلاء");
  assert.equal(placeOf(order(1), "المزة"), "المزة");
  assert.match(placeOf(order(1, { door_address: { street: "الجلاء", building: "14", floor: "3" }, customer_address: "x" } as Partial<Order>), ""), /بناء 14، الطابق 3/);
});

test("two customers with nearly one name: what differs is marked", () => {
  assert.deepEqual(nameParts("سمر حمدان", ["سمر حمد", "ريما سعد"]), ["سمر حمد", "ان", ""]);
  assert.equal(nameParts("ريما سعد", ["سمر حمدان"]), "ريما سعد");
  assert.equal(nameParts("سمر حمدان", ["سمر حمدان"]), "سمر حمدان", "the same name twice has no part that tells them apart");
});

test("the day's flower counts what he delivered since the round began and what he still carries", () => {
  const now = Date.parse("2026-12-30T12:00:00Z"), at = (h: number) => `2026-12-30T${String(h).padStart(2, "0")}:00:00Z`;
  const all = [order(1, { status: "delivered", delivered_at: at(8) }), order(2, { status: "delivered", delivered_at: at(11) }), order(3), order(4), order(5, { status: "assigned" }), order(6, { status: "delivered", delivered_at: "2026-12-28T09:00:00Z" })];
  assert.deepEqual(dayCount(all, { now }), { delivered: 2, all: 4 });
  assert.deepEqual(dayCount(all, { now, closedAt: at(9) }), { delivered: 1, all: 3 }, "a closed round's orders are not of this one");
  assert.deepEqual(dayCount(all, { now, postponed: (o) => o.order_no === 4 }), { delivered: 2, all: 3 }, "what waits for another day is not of this one");
  assert.deepEqual(dayCount([], { now }), { delivered: 0, all: 0 });
});
