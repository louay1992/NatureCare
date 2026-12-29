import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addedUnitPrice,
  canEditItems,
  canHandOff,
  canRestore,
  cartPayload,
  cartProblem,
  cartTotals,
  editLines,
  editProblem,
  editSummary,
  editChangeList,
  undoEditLine,
  isRestored,
  privateOpen,
  withdrawalCheck,
} from "../src/domain/operations.ts";
import { orderActionAllowed } from "../src/domain/model.ts";
import type { CatalogProduct, Order } from "../src/domain/types.ts";

const order = (patch: Partial<Order> = {}): Order => ({
  id: "o1",
  order_no: 7,
  captain_id: "c1",
  status: "in_delivery",
  customer_name: "سارة",
  customer_phone: "0991234567",
  total: 247,
  items_total: 240,
  delivery_fee: 7,
  created_at: "2026-11-29T10:00:00Z",
  order_items: [{ id: "i1", product_id: "rose", qty: 2, unit_price: 120, list_price: 120, products: { name: "Rose" } }],
  ...patch,
});
const product = (patch: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id: "oil",
  name: "Oil",
  admin_price: 50,
  profit_cap: 20,
  available: 4,
  ...patch,
});

test("restored, private and allowed actions", () => {
  assert.equal(isRestored(order({ status: "assigned", restored_at: "2026-11-29T11:00:00Z" })), true);
  assert.equal(isRestored(order({ status: "in_delivery", restored_at: "2026-11-29T11:00:00Z" })), false, "the label ends when the order moves on");
  const mine = order({ order_source: "captain_sale" });
  assert.deepEqual([canHandOff(mine), canEditItems(mine), canRestore({ ...mine, status: "cancelled" })], [false, false, false]);
  assert.deepEqual([canHandOff(order()), canEditItems(order()), canHandOff(order({ status: "delivered" }))], [true, true, false]);
  assert.equal(orderActionAllowed(order({ order_source: "marketer_app", status: "cancelled" }), "assigned"), true, "marketer orders can now be restored");
  assert.equal(orderActionAllowed(order({ order_source: "captain_sale", status: "cancelled" }), "assigned"), false);
  const list = privateOpen([
    order({ id: "a", order_source: "captain_sale", created_at: "2026-11-29T09:00:00Z" }),
    order({ id: "b", order_source: "captain_sale", status: "delivered" }),
    order({ id: "c", order_source: "captain_sale", created_at: "2026-11-29T12:00:00Z" }),
    order({ id: "d" }),
  ]);
  assert.deepEqual(list.map((o) => o.id), ["c", "a"]);
});

test("private cart: ceiling like a marketer without margin, totals, payload", () => {
  const lines = [
    { product: product(), qty: 2, profit: 10 },
    { product: product({ id: "rose", name: "Rose", admin_price: 100, profit_cap: null }), qty: 1, profit: 0 },
  ];
  assert.equal(cartProblem(lines, true), null);
  assert.deepEqual(cartTotals(lines, true), { total: 220, owed: 200, profit: 20, pieces: 3 });
  assert.deepEqual(cartTotals(lines, false), { total: 200, owed: 200, profit: 0, pieces: 3 }, "without the preference no profit is added");
  assert.deepEqual(cartPayload(lines, false).map((l) => l.profit), [0, 0]);
  assert.match(cartProblem([{ product: product(), qty: 5, profit: 0 }], true) || "", /المتاح/);
  for (const profit_cap of [null,0,20]) {
    assert.equal(cartProblem([{ product: product({profit_cap}), qty: 1, profit: 211.29 }], true), null);
    assert.ok(cartProblem([{ product: product({profit_cap}), qty: 1, profit: 0.001 }], true));
  }
  assert.equal(cartProblem([{ product: product(), qty: 1, profit: 11 }], false), null, "profit is ignored when the preference is off");
  assert.match(cartProblem([], true) || "", /أضف/);
});

test("line edits: unit price of an added product and the summary", () => {
  const m = order({ order_source: "marketer_app" });
  assert.equal(addedUnitPrice(m, product({ marketer: { price: 55, max_profit: 11, saved_profit: 4 } })), 59);
  assert.equal(addedUnitPrice(m, product({ marketer: { price: 55, max_profit: 11, saved_profit: null } })), null, "waits for her approval");
  assert.equal(addedUnitPrice(order(), product()), 50, "operations orders use the administration price");
  const draft = [...editLines(m).map((l) => ({ ...l, qty: 3 })), { product_id: "oil", name: "Oil", qty: 1, unit_price: null, existing: false }];
  const s = editSummary(m, draft);
  assert.deepEqual(s.changes, ["Rose 2←3", "+ Oil ×1"]);
  assert.equal(s.pending, 1);
  assert.equal(s.total, 3 * 120 + 7);
  assert.deepEqual(editSummary(m, []).changes, ["− Rose ×2"]);
  // The review rows: before ← after, one per product, each undone on its own.
  assert.deepEqual(editChangeList(m, draft).map((c) => [c.key, c.before, c.after]), [["line:" + editLines(m)[0].product_id, "× 2", "× 3"], ["line:oil", "غير موجود", "جديد × 1"]]);
  assert.deepEqual(editChangeList(m, []).map((c) => c.after), ["أُزيل"]);
  assert.deepEqual(editChangeList(m, editLines(m)), []);
  const lessOil = undoEditLine(m, draft, "line:oil");
  assert.deepEqual(lessOil.map((l) => l.product_id), [editLines(m)[0].product_id]);
  assert.deepEqual(editChangeList(m, undoEditLine(m, lessOil, "line:" + editLines(m)[0].product_id)), []);
  assert.deepEqual(editChangeList(m, undoEditLine(m, [], "line:" + editLines(m)[0].product_id)), [], "a removed product comes back");
  assert.match(editProblem([]) || "", /إلغاء الطلب/);
});

test("withdrawal: custody must cover the full amount", () => {
  assert.deepEqual(withdrawalCheck({ amount: 100000 }, 97000), { allowed: false, missing: 3000 });
  assert.deepEqual(withdrawalCheck({ amount: 100000 }, 100000), { allowed: true, missing: 0 });
});
