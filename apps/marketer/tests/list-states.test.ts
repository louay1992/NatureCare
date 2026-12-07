import assert from "node:assert/strict";
import test from "node:test";
import { customersEmpty, personalProductsEmpty, provinceView } from "../src/live/storefront/listStates.ts";

const neverHadCustomers = "تظهر هنا قائمة الزبائن الذين استلموا طلباً منكِ.";

test("customers: no customers at all keeps the never-had-any copy and offers no clear, even with a query", () => {
  assert.deepEqual(customersEmpty(0, ""), { title: "لا يوجد زبائن بعد", body: neverHadCustomers, clear: false });
  assert.deepEqual(customersEmpty(0, "سا"), { title: "لا يوجد زبائن بعد", body: neverHadCustomers, clear: false });
});

test("customers: a search with no match says so, explains, and offers to clear it", () => {
  const none = customersEmpty(3, "سا");
  assert.equal(none.title, "لا يوجد زبائن مطابقون");
  assert.notEqual(none.body, neverHadCustomers);
  assert.equal(none.clear, true);
  assert.equal(customersEmpty(3, "   ").clear, false, "nothing typed, nothing to clear");
});

test("personal shop: an empty catalogue keeps its team-specific copy and no clear", () => {
  assert.deepEqual(personalProductsEmpty({ total: 0, shown: 0, query: "", hasTeams: true }),
    { title: "لا منتجات متاحة", body: "ستظهر المنتجات المنشورة هنا.", clear: false });
  assert.deepEqual(personalProductsEmpty({ total: 0, shown: 0, query: "زيت", hasTeams: false }),
    { title: "لا منتجات متاحة", body: "راجعي الإدارة لربط حسابك بفريق فعّال.", clear: false });
});

test("personal shop: products but no match names the trimmed search and offers to clear; matches show nothing", () => {
  const none = personalProductsEmpty({ total: 5, shown: 0, query: " زيت ", hasTeams: true });
  assert.ok(none);
  assert.ok(none.title.includes("«زيت»"), none.title);
  assert.equal(none.clear, true);
  assert.equal(personalProductsEmpty({ total: 5, shown: 2, query: "زيت", hasTeams: true }), null);
  assert.equal(personalProductsEmpty({ total: 5, shown: 5, query: "", hasTeams: true }), null);
});

test("provinces: loading, failed, empty and ready; a loaded list wins over a stale error", () => {
  assert.equal(provinceView(null, ""), "loading");
  assert.equal(provinceView(null, "تعذّر"), "failed");
  assert.equal(provinceView([], ""), "empty");
  assert.equal(provinceView([], "تعذّر"), "failed");
  assert.equal(provinceView([{ id: "1", name: "دمشق" }], "تعذّر"), "ready");
});
