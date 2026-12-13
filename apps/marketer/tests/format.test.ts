import assert from "node:assert/strict";
import test from "node:test";
import { formatAmount, formatDate, formatDay, formatMoney, formatPhone, formatQty, keepTimes, keepUnit, unbroken } from "../src/design/format.ts";
import { collectionProducts, localPhone, relatedOf } from "../src/live/model.ts";

test("money uses Latin digits, grouping and the currency suffix", () => {
  assert.equal(formatMoney(1234567), "1,234,567 ل.س");
  assert.equal(formatMoney(1500.5), "1,500.5 ل.س");
  assert.equal(formatMoney(0), "0 ل.س");
  assert.equal(formatMoney(-2500), "\u202A-2,500\u202C ل.س", "the minus stays before the digits in an Arabic line");
  assert.equal(formatMoney(Number.NaN), "—");
});
test("quantities and phones", () => {
  assert.equal(formatQty(12000), "12,000");
  assert.equal(formatPhone("0912345678"), "0912 345 678");
  assert.equal(formatPhone("abc"), "abc");
});
test("phone input normalises every common way a Syrian number is typed", () => {
  for (const raw of ["0912345678", "+963912345678", "00963 912 345 678", "912345678", "٠٩١٢٣٤٥٦٧٨", "0912-345-678"])
    assert.equal(localPhone(raw), "0912345678", raw);
});
test("date is a fixed Latin format", () => {
  assert.match(formatDate("2026-11-28T10:05:00Z"), /^2026\/11\/28 · \d\d:\d\d$/);
  assert.equal(formatDate("not a date"), "");
});

import { registerProblems } from "../src/live/model.ts";
test("registration form checks every field before calling the server", () => {
  const ok = { name: "سلمى محمد", phone: "٠٩٣٣ ٠٠٠ ١١١", province: "p1", password: "Secret-pass1", confirm: "Secret-pass1", code: "dam2026" };
  assert.deepEqual(registerProblems(ok), {});
  const bad = registerProblems({ name: " ", phone: "123", province: "", password: "short", confirm: "", code: "x" });
  assert.deepEqual(Object.keys(bad).sort(), ["code", "name", "password", "phone", "province"]);
  assert.ok(registerProblems({ ...ok, confirm: "other-pass" }).confirm);
});

import { expectedProfit, withdrawalProblem } from "../src/live/model.ts";
test("expected profit counts only orders not yet delivered", () => {
  const line = { name: "x", qty: 2, unit_price: 110, profit: 10 };
  const o = (status: string) => ({ status, items: [line], adjustments: [] });
  assert.equal(expectedProfit([o("assigned"), o("in_delivery"), o("delivered"), o("returned"), o("cancelled")]), 40);
});
test("a withdrawal follows the console rules and never exceeds the balance", () => {
  const s = { balance: 100, settings: { enabled: true, min: 20, note: "" } };
  assert.equal(withdrawalProblem("50", s), "");
  assert.equal(withdrawalProblem("٥٠", s), "", "Arabic digits are accepted");
  assert.match(withdrawalProblem("10", s), /أقل مبلغ/);
  assert.match(withdrawalProblem("150", s), /أكبر من رصيدك/);
  assert.match(withdrawalProblem("1.234", s), /صحيحاً/);
  assert.match(withdrawalProblem("50", { ...s, settings: { ...s.settings, enabled: false } }), /غير مفعّل/);
  assert.match(withdrawalProblem("5", { ...s, balance: -3 }), /أقل مبلغ|أكبر/);
});

test("a withdrawal accepts every amount with two decimals, like the supervisor's money cards (NC355-09)", () => {
  const s = { balance: 1000, settings: { enabled: true, min: 0.01 } } as Parameters<typeof withdrawalProblem>[1];
  const refused: string[] = [];
  for (let cents = 1; cents <= 10000; cents++) {
    const text = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
    if (withdrawalProblem(text, s) !== "") refused.push(text);
  }
  assert.deepEqual(refused.slice(0, 5), [], `${refused.length} valid amounts refused`);
});

test("collections keep the administration's order and only products still in the catalogue", () => {
  const p = (id: string) => ({ id, name: id, category_id: "c", description: "", price: 1, max_profit: 0, max_order_qty: null, media: [] });
  const catalog = { products: [p("a"), p("b"), p("c")], categories: [], provinces: [], areas: [], collections: [{ id: "x", name: "اختيارات", kind: "curated" as const, product_ids: ["c", "gone", "a"] }] };
  assert.deepEqual(collectionProducts(catalog, "x").map((q) => q.id), ["c", "a"]);
  assert.deepEqual(collectionProducts(catalog, "missing"), []);
  const withRel = { ...p("a"), complements: ["b", "a", "gone"], alternatives: ["c"] };
  const r = relatedOf(catalog, withRel);
  assert.deepEqual([r.complements.map((q) => q.id), r.alternatives.map((q) => q.id)], [["b"], ["c"]], "never itself or a product that left the catalogue");
});

test("amount and day helpers used by one-line rows", () => {
  assert.equal(formatAmount(45000), "45,000");
  assert.equal(formatAmount(-1500), "\u202A-1,500\u202C");
  assert.equal(formatAmount(Number.NaN), "—");
  assert.match(formatDay("2026-11-27T10:00:00Z"), /^2026\/11\/27$/);
  assert.equal(formatDay("not a date"), "");
});

test("units stay glued to their figures and signed money keeps its currency after the number", async () => {
  const { keepUnit, signedMoney } = await import("../src/design/format.ts");
  assert.equal(keepUnit("أُضيف 15,000 ل.س · 90 نقطة · بقيت 3 قطع فقط"), "أُضيف 15,000\u00A0ل.س · 90\u00A0نقطة · بقيت 3\u00A0قطع فقط");
  assert.equal(signedMoney(36000), "\u2066+36,000\u2069\u00A0ل.س");
  assert.equal(signedMoney(Number.NaN), "—");
});

test("an order line keeps its quantity, its amount and a phone number whole on a narrow screen", () => {
  assert.equal(keepTimes("سيروم فيتامين سي × 1"), "سيروم فيتامين سي\u00A0×\u00A01");
  assert.equal(keepUnit(formatMoney(80000)), "80,000\u00A0ل.س");
  assert.equal(unbroken(formatPhone("0933111333")), "0933\u00A0111\u00A0333");
});

test("dates and times read in Damascus time whatever the device's time zone", () => {
  assert.equal(formatDate("2026-11-28T10:05:00Z"), "2026/11/28 · 13:05");
  assert.equal(formatDate("2026-12-07T22:30:00Z"), "2026/12/08 · 01:30");
  assert.equal(formatDay("2026-12-07T22:30:00Z"), "2026/12/08");
});
