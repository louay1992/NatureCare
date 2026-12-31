// Shipping replacement availability, the «reminded today» record, and preferences.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findReassignableOrders, itemsKey, matchesOf, markReminded, normalizeReminded, remindedToday } from "../src/domain/shipping-match.ts";
import { defaults, normalizePreferences } from "../src/domain/preferences.ts";
import { defaultPickupReminderTemplate } from "../src/domain/shipping.ts";
import type { Order, ShippingStage } from "../src/domain/types.ts";

let n = 0;
const item = (product_id: string | undefined, qty: number) => ({ id: "i" + ++n, product_id, qty, unit_price: 1, list_price: 1, products: { name: "x" } });
const order = (stage: ShippingStage, extra: Partial<Order> = {}): Order => ({
  id: "o" + ++n, order_no: n, captain_id: "c1", status: stage === "awaiting_handoff" ? "assigned" : "in_delivery", customer_name: "سارة", customer_phone: "0944", items_total: 1, delivery_fee: 1, total: 2,
  created_at: "2026-11-20T10:00:00Z", fulfillment_type: "shipping", shipping_stage: stage, shipping_company_id: "co1", province_id: "p1",
  order_items: [item("a", 2), item("b", 1)], ...extra,
} as Order);

test("items key ignores order and splits, and refuses unknown products", () => {
  const a = order("arrived", { order_items: [item("a", 1), item("b", 1), item("a", 1)] });
  const b = order("arrived", { order_items: [item("b", 1), item("a", 2)] });
  assert.equal(itemsKey(a), itemsKey(b));
  assert.equal(itemsKey(order("arrived", { order_items: [item(undefined, 1)] })), null);
  assert.equal(itemsKey(order("arrived", { order_items: [] })), null);
});

test("the orders one parcel could change places with, by their numbers", () => {
  const parcel = order("arrived"), a = order("awaiting_handoff"), b = order("awaiting_handoff"), all = [b, parcel, a, order("awaiting_handoff", { province_id: "p2" }), order("in_transit"), order("awaiting_confirmation")];
  assert.deepEqual(matchesOf(parcel, all).map((o) => o.id), [a.id, b.id]);
  assert.deepEqual(matchesOf(a, all).map((o) => o.shipping_stage), ["arrived", "in_transit"]);
  assert.deepEqual(matchesOf(order("delivered_by_carrier"), all), []);
  // The same rule as the mark on the list.
  const marked = findReassignableOrders(all); for (const o of all) assert.equal(matchesOf(o, all).length > 0, marked.has(o.id));
});

test("a parcel at the company matches a confirmed order with the same items, company, province and captain", () => {
  const parcel = order("arrived"), fresh = order("awaiting_handoff", { order_items: [item("b", 1), item("a", 2)] });
  assert.deepEqual(findReassignableOrders([parcel, fresh]), new Set([parcel.id, fresh.id]));
  for (const stage of ["handed_to_carrier", "in_transit", "delivery_failed", "return_started"] as const)
    assert.ok(findReassignableOrders([order(stage), fresh]).has(fresh.id), stage);
});

test("no match when anything differs", () => {
  const parcel = order("arrived");
  const ok = order("awaiting_handoff");
  const cases: Partial<Order>[] = [
    { order_items: [item("a", 3), item("b", 1)] }, { order_items: [item("a", 2)] }, { shipping_company_id: "co2" }, { province_id: "p2" }, { captain_id: "c2" },
  ];
  for (const c of cases) assert.equal(findReassignableOrders([parcel, { ...ok, ...c }]).size, 0, JSON.stringify(c));
  // The new order must be awaiting hand-over with status assigned; two parcels or two new orders never pair.
  assert.equal(findReassignableOrders([parcel, { ...ok, status: "no_answer" }]).size, 0);
  assert.equal(findReassignableOrders([parcel, order("arrived")]).size, 0);
  assert.equal(findReassignableOrders([ok, order("awaiting_handoff")]).size, 0);
  assert.equal(findReassignableOrders([{ ...parcel, status: "delivered" }, ok]).size, 0);
  assert.equal(findReassignableOrders([order("awaiting_confirmation", { status: "assigned" }), ok]).size, 0);
  assert.equal(findReassignableOrders([{ ...parcel, fulfillment_type: "delivery" }, ok]).size, 0);
  assert.equal(findReassignableOrders([parcel, { ...ok, id: parcel.id }]).size, 0);
});

test("one parcel can match several new orders", () => {
  const parcel = order("in_transit"), a = order("awaiting_handoff"), b = order("awaiting_handoff");
  assert.deepEqual(findReassignableOrders([parcel, a, b]), new Set([parcel.id, a.id, b.id]));
});

test("each candidate's items are read at most once, even when many orders share one item set", () => {
  let reads = 0;
  const orders = Array.from({ length: 120 }, (_, i) => {
    const candidate = order(i < 60 ? "in_transit" : "awaiting_handoff");
    const items = candidate.order_items;
    return { ...candidate, get order_items() { reads++; return items; } };
  });
  assert.equal(findReassignableOrders(orders).size, orders.length);
  assert.equal(reads, orders.length);
});

test("reminded-today record expires at midnight and stays small", () => {
  let raw = markReminded("", "2026-12-02", "a");
  raw = markReminded(raw, "2026-12-02", "b");
  raw = markReminded(raw, "2026-12-02", "a");
  assert.deepEqual([...remindedToday(raw, "2026-12-02")].sort(), ["a", "b"]);
  assert.equal(remindedToday(raw, "2026-12-03").size, 0);
  assert.deepEqual([...remindedToday(markReminded(raw, "2026-12-03", "c"), "2026-12-03")], ["c"]);
  assert.equal(normalizeReminded(raw), raw);
  assert.equal(normalizeReminded("junk"), "");
  assert.equal(normalizeReminded(5), "");
});

test("preferences: new shipping keys are backward compatible", () => {
  assert.equal(defaults.ordersMode, "delivery");
  assert.equal(defaults.pickupReminderTemplate, "");
  const old = normalizePreferences({ theme: "night", haptics: false });
  assert.equal(old.ordersMode, "delivery");
  assert.equal(old.pickupReminderTemplate, "");
  assert.equal(old.pickupReminded, "");
  assert.equal(normalizePreferences({ ordersMode: "shipping" }).ordersMode, "shipping");
  assert.equal(normalizePreferences({ ordersMode: "other" }).ordersMode, "delivery");
  assert.equal(normalizePreferences({ pickupReminderTemplate: "  مرحباً {name}  " }).pickupReminderTemplate, "مرحباً {name}");
  assert.equal(normalizePreferences({ pickupReminderTemplate: 5 }).pickupReminderTemplate, "");
  assert.equal(normalizePreferences({ pickupReminderTemplate: "x".repeat(900) }).pickupReminderTemplate.length, 600);
  assert.equal(normalizePreferences({ pickupReminded: "2026-12-02:a,b" }).pickupReminded, "2026-12-02:a,b");
  assert.equal(normalizePreferences({ pickupReminded: "bad" }).pickupReminded, "");
  assert.ok(defaultPickupReminderTemplate.includes("{name}"));
});

test("search matches name, phone, number, waybill and company; digits in any script", async () => {
  const { shippingSearchMatches: m } = await import("../src/domain/shipping-match.ts");
  const o = { customer_name: "سارة العلي", customer_phone: "0944 123 456", order_no: 1042, waybill_no: "AB-777" };
  assert.ok(m(o, ""));
  assert.ok(m(o, "سارة"));
  assert.ok(m(o, "١٠٤٢"));
  assert.ok(m(o, "ab-777"));
  assert.ok(m(o, "0944123456"));
  assert.ok(m(o, "الأمل", "الأمل للشحن"));
  assert.ok(m(o, "سارة 777"));
  assert.equal(m(o, "خالد"), false);
  assert.equal(m(o, "الأمل"), false);
  // The governorate and the area too, and the letters people write in more than one way.
  assert.ok(m(o, "حمص", "الأمل للشحن", "حمص الزهرة"));
  assert.ok(m(o, "ساره الزهره", null, "حمص الزهرة"));
  assert.ok(m(o, "الامل العلى", "الأمل للشحن"));
  assert.equal(m(o, "طرطوس", "الأمل للشحن", "حمص الزهرة"), false);
});
