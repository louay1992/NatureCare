import assert from "node:assert/strict";
import test from "node:test";
import { newEntry, offlineEstimate, ordersCount, outboxCounts, outboxStates, priceMoved, quoteChange, readOutbox, type OutboxEntry } from "../src/live/storefront/outboxModel.ts";
import { meaningWords, orderMeaning, pickupMeaning } from "../src/live/storefront/meaning.ts";
import { canChangeOrder, editChanges, editDraft, editPayload, editTotals, undoEdit } from "../src/live/storefront/orderEdit.ts";
import { changesCount, sinceLabel } from "../src/live/storefront/changes.ts";
import type { Catalog, Order } from "../src/live/model.ts";

const catalog: Catalog = {
  categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1", delivery_fee: 5000 }, { id: "a2", name: "قرى", province_id: "pr1" }],
  products: [
    { id: "p1", name: "كريم", category_id: "c", description: "", price: 45000, max_profit: 5000, max_order_qty: 5, media: [] },
    { id: "p2", name: "شامبو", category_id: "c", description: "", price: 30000, max_profit: 3000, max_order_qty: null, media: [] },
  ],
};

test("offline estimate prices the cart from the saved catalogue and flags what it cannot price", () => {
  const e = offlineEstimate(catalog, [{ product_id: "p1", qty: 2, profit: 1000 }, { product_id: "p2", qty: 1, profit: 0 }], "pr1", "a1");
  assert.deepEqual([e.items_total, e.delivery_fee, e.total, e.profit, e.place], [122000, 5000, 127000, 2000, "دمشق · المزة"]);
  assert.deepEqual(e.lines.map((l) => [l.name, l.qty, l.unit_price]), [["كريم", 2, 46000], ["شامبو", 1, 30000]]);
  const unknownFee = offlineEstimate(catalog, [{ product_id: "p2", qty: 1, profit: 0 }, { product_id: "gone", qty: 1, profit: 0 }], "pr1", "a2");
  assert.deepEqual([unknownFee.delivery_fee, unknownFee.total, unknownFee.missing], [null, null, ["gone"]]);
});

test("a fresh quote is sent as is when it matches, and asks her when the price or the fee moved", () => {
  const expected = { items_total: 122000, delivery_fee: 5000, total: 127000, profit: 2000 };
  assert.equal(quoteChange(expected, { items_total: 122000, delivery_fee: 5000, total: 127000 }), null);
  assert.match(quoteChange(expected, { items_total: 124000, delivery_fee: 5000, total: 129000 }) ?? "", /سعر المنتجات/);
  assert.match(quoteChange(expected, { items_total: 122000, delivery_fee: 6000, total: 128000 }) ?? "", /أجرة التوصيل/);
  assert.match(quoteChange(expected, { items_total: 1, delivery_fee: 2, total: 3 }) ?? "", /وأجرة/);
  assert.equal(quoteChange({ ...expected, delivery_fee: null, total: null }, { items_total: 122000, delivery_fee: 9000, total: 131000 }), null, "an unknown fee is not a change");
  assert.ok(priceMoved("تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا"));
  assert.equal(priceMoved("منتج غير متاح أو تسعيره يحتاج مراجعة"), false);
});

test("the queue keeps one request id, restores interrupted sends and forgets old confirmations", () => {
  const estimate = offlineEstimate(catalog, [{ product_id: "p1", qty: 1, profit: 0 }], "pr1", "a1");
  const packet = { p_request: "req-1", p_revision: "", p_province: "pr1", p_area: "a1", p_customer: { name: "سلمى", phone: "0944000111", address: "المزة", note: "" }, p_items: [{ product_id: "p1", qty: 1, profit: 0 }] };
  const entry = newEntry(packet, estimate, 1000);
  assert.equal(entry.id, "req-1");
  assert.equal(entry.state, "queued");
  const now = 10 * 24 * 3600_000;
  const stored: OutboxEntry[] = [
    { ...entry, state: "sending" },
    { ...entry, id: "old", packet: { ...packet, p_request: "old" }, state: "sent", sentAt: now - 25 * 3600_000 },
    { ...entry, id: "fresh", packet: { ...packet, p_request: "fresh" }, state: "sent", sentAt: now - 3600_000 },
  ];
  const read = readOutbox([...stored, { junk: true }, null], now);
  assert.deepEqual(read.map((e) => [e.id, e.state]), [["req-1", "queued"], ["fresh", "sent"]]);
  assert.deepEqual(readOutbox("nope", now), []);
  assert.deepEqual(outboxCounts([...read, { ...entry, id: "f", state: "failed" }, { ...entry, id: "r", state: "review" }]), { waiting: 1, attention: 2, sent: 1, open: 3 });
});

test("every badge is one of four meanings, each state with its word", () => {
  assert.deepEqual(Object.keys(meaningWords).sort(), ["attention", "done", "info", "problem"]);
  const statuses = ["new", "assigned", "in_delivery", "no_answer", "closed", "other", "delivered", "cancelled", "returned", "mystery", undefined];
  assert.deepEqual(statuses.map(orderMeaning), ["attention", "info", "info", "attention", "attention", "attention", "done", "problem", "problem", "info", "info"]);
  assert.deepEqual([pickupMeaning("pending"), pickupMeaning("paid"), pickupMeaning("rejected"), pickupMeaning("pending", true)], ["attention", "done", "problem", "info"]);
  assert.deepEqual(Object.fromEntries(Object.entries(outboxStates).map(([key, state]) => [key, state.meaning])),
    { queued: "attention", sending: "info", sent: "done", failed: "problem", review: "attention", blocked: "attention" });
  assert.ok(Object.values(outboxStates).every((s) => s.label.length > 3));
});

const order: Order = {
  id: "o1", order_no: 120, status: "assigned", customer_name: "ريم", customer_phone: "0933111222", customer_address: "المزة شارع 1", customer_note: null,
  created_at: "2026-12-01T10:00:00Z", delivery_fee: 5000, total: 125000, assignment_reason: null, items_total: 120000,
  items: [{ product_id: "p1", name: "كريم", qty: 2, unit_price: 50000, profit: 5000 }, { product_id: "p2", name: "شامبو", qty: 1, unit_price: 20000, profit: 0 }],
};

test("order edit: only before delivery, saved prices, live totals and a readable list of changes", () => {
  assert.deepEqual(["new", "assigned", "in_delivery", "delivered", "cancelled"].map((status) => canChangeOrder({ status })), [true, true, false, false, false]);
  const draft = editDraft(order, (id) => (id === "p1" ? 1 : null));
  assert.equal(draft.lines[0].max, 2, "a lowered maximum never forces a lower quantity than the order has");
  assert.deepEqual(editChanges(order, draft), []);
  draft.lines[0].qty = 1;
  draft.lines[1].removed = true;
  draft.customer.address = "المزة شارع 9";
  draft.customer.note = "اتصلي قبل الوصول";
  assert.deepEqual(editTotals(order, draft), { items_total: 50000, total: 55000, profit: 5000, pieces: 1 });
  assert.deepEqual(editChanges(order, draft).map((c) => [c.label, c.before, c.after]), [
    ["كريم", "× 2", "× 1"], ["شامبو", "× 1", "أُزيل"], ["العنوان", "المزة شارع 1", "المزة شارع 9"], ["الملاحظة", "—", "اتصلي قبل الوصول"],
  ]);
  assert.deepEqual(editPayload(draft).items, [{ product_id: "p1", qty: 1 }]);
  // Each reviewed change can be taken back on its own; the others stay.
  const restored = undoEdit(order, draft, "line:p2");
  assert.equal(restored.lines[1].removed, false);
  assert.equal(restored.lines[1].qty, 1);
  assert.deepEqual(editChanges(order, restored).map((c) => c.key), ["line:p1", "address", "note"]);
  const noted = undoEdit(order, restored, "note");
  assert.equal(noted.customer.note, "");
  assert.deepEqual(editChanges(order, noted).map((c) => c.key), ["line:p1", "address"]);
  assert.equal(undoEdit(order, noted, "missing"), noted, "an unknown change leaves the draft");
  const all = ["line:p1", "address"].reduce((d, key) => undoEdit(order, d, key), noted);
  assert.deepEqual(editChanges(order, all), []);
});

test("Arabic counts and the age of the saved copy", () => {
  assert.deepEqual([1, 2, 3, 10, 11].map(changesCount), ["تغيير واحد", "تغييران", "3 تغييرات", "10 تغييرات", "11 تغييراً"]);
  assert.deepEqual([1, 2, 4, 12].map(ordersCount), ["طلب واحد", "طلبان", "4 طلبات", "12 طلباً"]);
  const m = 60_000;
  assert.deepEqual([0, 1, 2, 5, 25, 60, 120, 300, 24 * 60, 48 * 60, 5 * 24 * 60].map((n) => sinceLabel(0, n * m)),
    ["الآن", "قبل دقيقة", "قبل دقيقتين", "قبل 5 دقائق", "قبل 25 دقيقة", "قبل ساعة", "قبل ساعتين", "قبل 5 ساعات", "أمس", "قبل يومين", "قبل 5 أيام"]);
});
