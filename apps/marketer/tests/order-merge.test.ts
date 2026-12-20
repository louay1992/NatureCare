// A light sync reads only the first page of her orders (marketer_order_window, newest first by (created_at, id)) and
// merges it into the list on screen by id (performance plan, PR 2). The full history is read again every 10 minutes and
// on pull to refresh. Rows that did not change keep their objects, so an unchanged list is the same array and nothing
// downstream re-renders or is written to the phone.
import assert from "node:assert/strict";
import test from "node:test";
import { mergeOrderPage, orderInstant, shareOrders } from "../src/live/workspaceSync.ts";
import type { Order } from "../src/live/model.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 19, 10, minute)).toISOString().replace("Z", "+00:00");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function order(n: number, minute = n, status = "pending"): Order {
  return { id: id(n), order_no: 1000 + n, status, customer_name: "زبونة " + n, customer_address: "دمشق", customer_phone: "0933000000",
    created_at: at(minute), delivery_fee: 5000, total: 90000, assignment_reason: null, items: [{ name: "منتج", qty: 1, unit_price: 85000, profit: 9000 }] };
}
/** Newest first, as the server sends them. */
const newestFirst = (rows: Order[]) => [...rows].sort((a, b) => orderInstant(b.created_at) - orderInstant(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

test("merge by id keeps the older pages she already has", () => {
  const all = newestFirst(Array.from({ length: 650 }, (_, i) => order(i + 1)));
  const firstPage = all.slice(0, 300);
  const merged = mergeOrderPage(all, { rows: firstPage.map((o) => ({ ...o })), complete: false });
  assert.equal(merged.length, 650);
  assert.deepEqual(merged.map((o) => o.id), all.map((o) => o.id));
  assert.equal(merged, all, "nothing changed: the same array comes back");
  // A new order arrives on top of the first page; the 350 older ones stay below it.
  const fresh = order(651);
  const withNew = mergeOrderPage(all, { rows: [fresh, ...firstPage.slice(0, 299)], complete: false });
  assert.equal(withNew.length, 651);
  assert.equal(withNew[0].id, fresh.id);
  assert.deepEqual(withNew.slice(300).map((o) => o.id), all.slice(299).map((o) => o.id));
});

test("a status update replaces the order in place and keeps every other object", () => {
  const all = newestFirst(Array.from({ length: 40 }, (_, i) => order(i + 1)));
  const page = all.slice(0, 20).map((o) => ({ ...o }));
  page[5] = { ...page[5], status: "in_delivery", status_at: at(59) };
  const merged = mergeOrderPage(all, { rows: page, complete: false });
  assert.notEqual(merged, all);
  assert.equal(merged.length, 40);
  assert.equal(merged[5].status, "in_delivery");
  assert.equal(merged[5].id, all[5].id);
  merged.forEach((o, i) => { if (i !== 5) assert.equal(o, all[i], `row ${i} keeps its object`); });
  // A change deep in the row (a return, an adjustment) counts too.
  const returned = all.slice(0, 20).map((o) => ({ ...o }));
  returned[2] = { ...returned[2], refunded_total: 20000 };
  assert.equal(mergeOrderPage(all, { rows: returned, complete: false })[2].refunded_total, 20000);
});

test("a deleted or hidden order goes away after the full re-read, and at once when it was inside the first page", () => {
  const all = newestFirst(Array.from({ length: 30 }, (_, i) => order(i + 1)));
  // Order 25 (inside the first page) was hidden: the first page skips it, so it cannot still exist.
  const hiddenInPage = all.slice(0, 11).filter((o) => o.id !== id(25));
  const merged = mergeOrderPage(all, { rows: hiddenInPage, complete: false });
  assert.equal(merged.length, 29);
  assert.ok(!merged.some((o) => o.id === id(25)));
  // Order 3 (an older page) was deleted: a light read cannot know, the full re-read can.
  const light = mergeOrderPage(all, { rows: all.slice(0, 10), complete: false });
  assert.ok(light.some((o) => o.id === id(3)));
  const full = mergeOrderPage(light, { rows: all.filter((o) => o.id !== id(3)), complete: true });
  assert.equal(full.length, 29);
  assert.ok(!full.some((o) => o.id === id(3)));
  // A complete first page is her whole list.
  const short = mergeOrderPage(all, { rows: all.slice(0, 4), complete: true });
  assert.deepEqual(short.map((o) => o.id), all.slice(0, 4).map((o) => o.id));
  assert.equal(short[0], all[0], "an unchanged row keeps its object in a full read too");
});

test("orders created in the same millisecond keep the server's (created_at, id) order", () => {
  const a = { ...order(1), created_at: "2026-12-19T10:00:00.123401+00:00" };
  const b = { ...order(2), created_at: "2026-12-19T10:00:00.123409+00:00" };
  const c = { ...order(3), created_at: "2026-12-19T10:00:00.1234+00:00" };
  assert.ok(orderInstant(b.created_at) > orderInstant(a.created_at));
  assert.ok(orderInstant(a.created_at) > orderInstant(c.created_at));
  assert.equal(orderInstant("2026-12-19T10:00:00+00:00") + 500_000, orderInstant("2026-12-19T10:00:00.5+00:00"));
  assert.equal(orderInstant("2026-12-19T10:00:00Z"), orderInstant("2026-12-19T12:00:00+02:00"));
  // The page ends at b: a (older by 8 µs) is below the page and stays; c is older still.
  const merged = mergeOrderPage([b, a, c], { rows: [b], complete: false });
  assert.deepEqual(merged.map((o) => o.id), [b.id, a.id, c.id]);
});

test("an empty or malformed page never empties her list", () => {
  const all = newestFirst(Array.from({ length: 5 }, (_, i) => order(i + 1)));
  assert.equal(mergeOrderPage(all, { rows: [], complete: false }), all);
  assert.deepEqual(mergeOrderPage(all, { rows: [], complete: true }), []);
});

test("shareOrders keeps unchanged objects and returns the same array when nothing changed", () => {
  const all = newestFirst(Array.from({ length: 5 }, (_, i) => order(i + 1)));
  assert.equal(shareOrders(all, all.map((o) => ({ ...o }))), all);
  const next = all.map((o) => ({ ...o }));
  next.reverse();
  const shared = shareOrders(all, next);
  assert.notEqual(shared, all, "a new order of rows is a change");
  shared.forEach((o) => assert.equal(o, all.find((p) => p.id === o.id)));
});
