import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amount,
  snapshot,
  totals,
  validateCustomer,
  createDemoOrder,
} from "../src/domain/orders.ts";
import type { Product, Customer, Region } from "../src/domain/orders.ts";
const product: Product = {
  id: "p",
  name: "منتج",
  subtitle: "",
  category: "",
  base: 55000,
  maxPercent: 100,
  suggestedProfit: 10000,
  available: true,
  tone: "#000",
  kind: "bottle",
};
const regions: Region[] = [
  { id: "a", provinceId: "d", name: "أ", fee: 5000, driver: "c" },
  { id: "b", provinceId: "r", name: "ب", fee: 8000, driver: null },
];
const customer: Customer = {
  name: "اسم تجريبي",
  phone: "٠٩٠٠٠٠٠٠٠٠",
  provinceId: "d",
  regionId: "a",
  address: "عنوان توضيحي للاختبار",
  note: "",
};
test("cash profit cap is based on marketer-visible base", () => {
  assert.equal(snapshot(product, 1, 55000).profit, 55000);
  assert.throws(() => snapshot(product, 1, 55001));
  assert.throws(() => snapshot(product, 1, -1));
});
test("zero profit is allowed; quantity remains bounded", () => {
  assert.equal(snapshot(product, 1, 0).profit, 0);
  for (const q of [0, -1, 1.5, 100, NaN])
    assert.throws(() => snapshot(product, q, 0));
});
test("Arabic and Persian amounts normalize without silently discarding invalid text", () => {
  assert.equal(amount("١٢٣"), 123);
  assert.equal(amount("۱۲۳"), 123);
  for (const text of ["12.5", "12x", "-1", "", "1,000"])
    assert.throws(() => amount(text));
});
test("line totals separate customer amount, profit and delivery", () => {
  assert.deepEqual(totals([snapshot(product, 2, 10000)], 5000), {
    products: 130000,
    profit: 20000,
    pieces: 2,
    total: 135000,
  });
});
test("changing catalog prices does not change existing line snapshot", () => {
  const line = snapshot(product, 2, 10000);
  const changed = { ...product, base: 80000 };
  assert.equal(totals([{ ...line, quantity: 3 }]).products, 195000);
  assert.equal(snapshot(changed, 1, 10000).base, 80000);
});
test("unavailable product is rejected", () =>
  assert.throws(() => snapshot({ ...product, available: false }, 1, 0)));
test("province and region must match; phone normalizes", () => {
  assert.equal(validateCustomer(customer, regions).id, "a");
  assert.throws(() =>
    validateCustomer({ ...customer, provinceId: "r" }, regions),
  );
  assert.throws(() => validateCustomer({ ...customer, phone: "099" }, regions));
});
const input = {
  requestId: "request-1",
  id: "demo-1",
  createdAt: "2026-11-28T00:00:00Z",
  customer,
  lines: [snapshot(product, 2, 10000)],
};
test("assigned order stores a copy of price and fee", () => {
  const o = createDemoOrder([], input, regions);
  input.lines[0].quantity = 3;
  assert.equal(o.lines[0].quantity, 2);
  assert.equal(o.fee, 5000);
  assert.equal(o.status, "assigned");
  input.lines[0].quantity = 2;
});
test("unassigned region accepts order without inventing a driver", () => {
  const o = createDemoOrder(
    [],
    { ...input, customer: { ...customer, provinceId: "r", regionId: "b" } },
    regions,
  );
  assert.equal(o.status, "awaiting_assignment");
  assert.equal(o.driver, null);
});
test("retry returns the same order before revalidation or repricing", () => {
  const o = createDemoOrder([], input, regions);
  const retry = createDemoOrder([o], { ...input, lines: [] }, [
    { ...regions[0], fee: 99999 },
  ]);
  assert.strictEqual(retry, o);
  assert.equal(retry.fee, 5000);
});
test("empty order cannot be submitted", () =>
  assert.throws(() => createDemoOrder([], { ...input, lines: [] }, regions)));
test("unsafe totals and fractional fees are rejected", () => {
  assert.throws(() =>
    totals([
      snapshot(
        { ...product, base: Number.MAX_SAFE_INTEGER, maxPercent: 0 },
        2,
        0,
      ),
    ]),
  );
  assert.throws(() => totals([], 2.2));
});
