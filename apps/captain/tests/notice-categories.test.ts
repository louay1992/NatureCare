// The captain's notification filters (owner's notification-centre audit, 6 December 2026): a return the administration
// recorded on one of his orders (server kind order_return, 20261205140000) belongs with «الطلبات», as do the other order
// events; anything unknown stays out of every category and shows under «الكل» only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeCategory, noticeGroup, noticeGroups, noticeLine, noticeSplit, noticeUnread, noticeWay } from "../src/domain/notices.ts";

test("a return on his order is filed under «الطلبات» with the other order events", () => {
  assert.equal(noticeCategory("order_return"), "orders");
  for (const kind of ["new_order", "order_assigned", "order_edit", "order_removed", "staff_order"]) assert.equal(noticeCategory(kind), "orders");
});

test("the other families keep their own filters; an unknown kind joins none", () => {
  assert.equal(noticeCategory("status"), "status");
  assert.equal(noticeCategory("payment"), "payments");
  assert.equal(noticeCategory("invoice_rejected"), "invoices");
  assert.equal(noticeCategory("something_new"), undefined);
  for (const kind of ["incentive_cycle", "incentive_tier", "incentive_approved", "incentive_paid"]) assert.equal(noticeCategory(kind), "incentives");
});

const notice = (more: object) => ({ id: "n", kind: "order", level: "info", title: "تعديل", body: "", created_at: "2026-12-29T10:00:00Z", read_by: [], ...more });
test("the page asks for a few parts only: every category is in one of them, and an unknown kind stays under «الكل»", () => {
  assert.equal(noticeGroup("order_edit"), "orders");
  assert.equal(noticeGroup("admin_note"), "orders");
  assert.equal(noticeGroup("price_decision"), "orders");
  for (const kind of ["payment", "incentive_paid", "invest_deposit_assigned"]) assert.equal(noticeGroup(kind), "money", kind);
  for (const kind of ["stock_transfer", "invoice_rejected"]) assert.equal(noticeGroup(kind), "stock", kind);
  assert.equal(noticeGroup("peer_transfer"), "peers");
  assert.equal(noticeGroup("something_new"), undefined);
  // Only the parts that hold something, and none at all when there is nothing to choose between.
  assert.deepEqual(noticeGroups([notice({}), notice({ kind: "payment" }), notice({ kind: "zzz" })]).map((g) => g.label), ["الكل", "الطلبات", "المال"]);
  assert.deepEqual(noticeGroups([notice({}), notice({ kind: "status" })]), []);
});
test("one touch leads to what the notice is about, and only where he may go", () => {
  const all = { exchanges: true, peers: true, stock: true, deposits: true, incentives: true };
  assert.deepEqual(noticeWay(notice({ order_id: "o1" }), all), { to: "order", id: "o1" });
  assert.deepEqual(noticeWay(notice({ order_id: "o1", exchange_id: "x1" }), all), { to: "exchange", id: "x1" });
  assert.deepEqual(noticeWay(notice({ order_id: "o1", title: "طلب تبديل جديد" }), all), { to: "exchange" });
  assert.deepEqual(noticeWay(notice({ kind: "peer_transfer", peer_transfer_id: "p1" }), all), { to: "peer", id: "p1" });
  assert.deepEqual(noticeWay(notice({ kind: "peer_stock_request", peer_stock_request_id: "s1" }), all), { to: "stock-request", id: "s1" });
  assert.deepEqual(noticeWay(notice({ kind: "stock_transfer", stock_transfer_id: "t1" }), all), { to: "transfers" });
  assert.deepEqual(noticeWay(notice({ kind: "invoice_approved", inventory_invoice_id: "i1" }), all), { to: "invoices" });
  assert.deepEqual(noticeWay(notice({ kind: "incentive_paid" }), all), { to: "incentives" });
  assert.deepEqual(noticeWay(notice({ kind: "invest_deposit_assigned" }), all), { to: "deposits" });
  assert.equal(noticeWay(notice({ kind: "invest_deposit_assigned" }), { ...all, deposits: false }), null);
  assert.equal(noticeWay(notice({ kind: "zzz" }), all), null);
});
test("a line says what the notice says and since when, without a stop in its middle", () => {
  assert.equal(noticeLine("عدّها ثم أكّد الاستلام.", "قبل 35 دقيقة"), "عدّها ثم أكّد الاستلام، قبل 35 دقيقة");
  assert.equal(noticeLine("", "أمس"), "أمس");
  assert.equal(noticeUnread(notice({ read_by: ["me@x"] }), "Me@X"), false);
  assert.equal(noticeUnread(notice({ read_by: [] }), "me@x"), true);
});
test("a read mark that arrives while he stands on the page moves no notice from its place", () => {
  const a = notice({ id: "a" }), b = notice({ id: "b" }), c = notice({ id: "c", read_by: ["me@x"] }), ids = (list: { id: string }[]) => list.map((n) => n.id);
  const opened = noticeSplit([a, b, c], [], "me@x");
  assert.deepEqual([ids(opened.fresh), ids(opened.seen), opened.stood], [["a", "b"], ["c"], ["a", "b"]]);
  const marked = noticeSplit([{ ...a, read_by: ["me@x"] }, b, c], opened.stood, "me@x");
  assert.deepEqual([ids(marked.fresh), ids(marked.seen)], [["a", "b"], ["c"]]);
  assert.equal(marked.stood, opened.stood, "nothing new, so nothing to keep again");
  const late = noticeSplit([notice({ id: "d" }), a, b, c], opened.stood, "me@x");
  assert.deepEqual([ids(late.fresh), late.stood], [["d", "a", "b"], ["a", "b", "d"]]);
});
