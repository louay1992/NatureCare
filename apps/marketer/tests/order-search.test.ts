import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../src/live/model.ts";
import { defaultOrderFilters, filteredOrders, matchesCustomer, matchesOrder, orderDate } from "../src/live/storefront/orderHistory.ts";
import { notificationDestination } from "../src/live/storefront/notificationDestination.ts";

const first: Order = { id: "a", order_no: 123, status: "delivered", customer_phone: "0933100199",
  customer_name: "ريم القباني", customer_address: "عنوان", total: 100, delivery_fee: 10,
  created_at: "2026-11-01T08:00:00Z", delivered_at: "2026-11-15T21:30:00Z", area_id: "a1", area: "المزة",
  assignment_reason: null, items: [{ name: "كريم", qty: 2, unit_price: 45, profit: 8 }] };

test("phone pasted from WhatsApp matches locally saved numbers without broadening a name search", () => {
  for (const value of ["0933100199", "٠٩٣٣ ١٠٠ ١٩٩", "+963 933 100 199", "00963 (933) 100-199", "٣٣١٠٠", "ريم", "١٢٣"]) {
    assert.equal(matchesOrder(first, value), true, value);
  }
  for (const value of ["هبة", "09abc", "+963 933 100 198", "9999", "---"]) {
    assert.equal(matchesOrder(first, value), false, value);
  }
  assert.equal(matchesCustomer("ريم", "+963 933 100 199", "٠٩٣٣١٠٠١٩٩"), true);
});

test("region, Damascus status dates and numeric sorting combine over the complete history", () => {
  const other = { ...first, id: "b", order_no: 124, area_id: "a2", total: 200,
    delivered_at: "2026-11-15T20:30:00Z", items: [{ ...first.items[0], qty: 1 }] };
  const history = [first, other];
  assert.deepEqual(filteredOrders(history, { ...defaultOrderFilters, from: "2026-11-16", until: "2026-11-16" }).map((o) => o.id), ["a"]);
  assert.deepEqual(filteredOrders(history, { ...defaultOrderFilters, area: "a2", sort: "amountHigh" }).map((o) => o.id), ["b"]);
  assert.deepEqual(filteredOrders(history, { ...defaultOrderFilters, sort: "amountHigh" }).map((o) => o.id), ["b", "a"]);
  assert.deepEqual(filteredOrders(history, { ...defaultOrderFilters, sort: "quantityHigh" }).map((o) => o.id), ["a", "b"]);
  assert.deepEqual(history, [first, other]);
  assert.equal(orderDate("٢٠٢٦-١١-٣٠"), "2026-11-30");
  assert.throws(() => orderDate("2026-02-30"));
});

test("native notification links map only known marketer destinations and reject ambiguous references", () => {
  const id = "00112233-4455-4677-8899-aabbccddeeff";
  assert.deepEqual(notificationDestination("/marketer.html?order=" + id), { kind: "order", id });
  assert.deepEqual(notificationDestination("/marketer.html?pickup=" + id), { kind: "pickup", id });
  assert.deepEqual(notificationDestination("/marketer.html?notification=1"), { kind: "activity" });
  for (const link of ["/captain.html?order=" + id, "/marketer.html?order=broken", "/marketer.html?order=" + id + "&pickup=" + id, undefined]) {
    assert.equal(notificationDestination(link), null);
  }
});
