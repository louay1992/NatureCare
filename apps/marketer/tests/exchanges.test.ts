import { test } from "node:test";
import assert from "node:assert/strict";
import { childItem, estimate, moneyInput, needsProof, newDraft, previewData, proofProblem, reasonsFor, settlement, solutionProblem, submission,
  type Draft, type Exchange } from "../src/live/exchanges/model.ts";
import { walletRecords } from "../src/live/storefront/walletRecords.ts";

const item = { item_id: "line", product_id: "p1", qty: 3, remaining: 3, held: 0, returned: 0, name: "كريم", paid: 50000, profit: 5000 };
const product = { id: "p2", name: "زيت", price: 48000, cap: 3000, available: 2 };
const quote = { paid: 100000, old_profit: 10000, price: 48000, cap: 3000, profit: 2000, total: 100000, customer_delta: 0, profit_delta: -6000, available: 2 };
const base: Draft = { ...newDraft("request", "line"), qty: 2, note: "  ملاحظة  ", reason: "defect", photos: ["proof"], solution: "other", product, profit: "٢٠٠٠" };

test("damage follows the order's actual delivery mode. Photo exemptions never exempt the reason note", () => {
  for (const shipping of [true, false]) {
    assert.deepEqual(reasonsFor(shipping), ["defect", shipping ? "shipping_damage" : "delivery_damage", "wrong", "entry", "preference"]);
    assert.match(proofProblem({ ...base, reason: shipping ? "delivery_damage" : "shipping_damage" }, shipping), /سبب/);
    for (const reason of reasonsFor(shipping)) {
      const d = { ...base, reason, actual: null, receivedAsRecorded: true };
      assert.equal(needsProof(reason), !(reason === "entry" || reason === "preference"));
      assert.match(proofProblem({ ...d, note: " " }, shipping), /ملاحظة/);
      assert.equal(proofProblem(d, shipping), "");
      assert.equal(proofProblem({ ...d, photos: [] }, shipping).includes("صورة"), needsProof(reason));
    }
  }
});

test("wrong delivery requires the received SKU or explicit unknown, even for a same-product correction", () => {
  const wrong = { ...base, reason: "wrong", solution: "same" } as const;
  assert.match(proofProblem(wrong, false), /غير معروف/);
  assert.equal(submission("o", undefined, { ...wrong, actual: null }, quote).actual_id, null);
  assert.equal(submission("o", undefined, { ...wrong, actual: product }, quote).actual_id, "p2");
  assert.equal("replacement_id" in previewData("o", undefined, wrong), false);
  const reset = { ...wrong, actual: product, ...newDraft("another", "new-line") };
  assert.equal(reset.actual, undefined);
  assert.equal(reset.product, undefined);
  assert.equal(reset.reason, undefined);
  assert.deepEqual(reset.photos, []);
});

test("catalogue comparison and settlement distinguish per-piece profit, total adjustments and the marketer fee", () => {
  assert.deepEqual(estimate(item, 2, product), { profit: 3000, difference: 2000, deduction: 4000, even: 2000 });
  assert.deepEqual(estimate(item, 2, { ...product, price: 40000, cap: 7000 }), { profit: 5000, difference: -10000, deduction: 0, even: null });
  assert.equal(solutionProblem(base, item), "");
  assert.match(solutionProblem({ ...base, profit: "3001" }, item), /ربحاً/);
  assert.match(solutionProblem({ ...base, product: { ...product, cap: 6000 }, profit: "5001" }, item), /ربحاً/);
  assert.deepEqual(settlement(quote, 7500), { after: -3500, delta: -13500 });
  assert.deepEqual(submission("o", "parent", base, quote), {
    order_id: "o", item_id: "line", qty: 2, parent_id: "parent", request_id: "request", note: "ملاحظة",
    photos: ["proof"], reason: "defect", lot: "", actual_id: undefined, replacement_id: "p2", solution: "other",
    profit: 2000, customer_delta: 0, profit_delta: -6000,
  });
});

test("entry passes an agreed total, never a manually chosen profit or stale proof. Waiting sends neither", () => {
  const entry: Draft = { ...base, reason: "entry", actual: product };
  assert.match(proofProblem(entry, false), /أكّدي/);
  assert.match(solutionProblem(entry, item), /المبلغ/);
  const values = submission("o", undefined, { ...entry, agreed: "١٠٠٬٠٠٠" }, quote);
  assert.ok("agreed" in values);
  assert.equal(values.agreed, 100000);
  assert.equal("profit" in values, false);
  assert.equal(values.actual_id, undefined);
  assert.deepEqual(values.photos, []);
  assert.deepEqual(previewData("o", undefined, { ...entry, solution: "wait" }),
    { order_id: "o", item_id: "line", parent_id: undefined, qty: 2, reason: "entry", solution: "wait" });
  for (const invalid of ["", "40,0", "2.333", "-1", "3e3"]) assert.equal(moneyInput(invalid), null);
  assert.equal(moneyInput("۱٬۰۰۰٫۵"), 1000.5);
});

test("follow-up claims reuse the replacement price and remaining pieces and cannot reopen a refund", () => {
  const parent = { id: "parent", status: "closed", qty: 2, replacement_id: "p2", replacement_name: "زيت", item_id: "line", solution: "other", quote } as Exchange;
  const child = { parent_id: "parent", qty: 1, status: "review" } as Exchange;
  assert.deepEqual(childItem(parent, [child, { ...child, status: "cancelled" }]),
    { name: "زيت", product_id: "p2", item_id: "line", qty: 2, remaining: 1, held: 1, returned: 0, paid: 50000, profit: 2000 });
  assert.equal(childItem({ ...parent, solution: "refund" }, []), undefined);
  assert.equal(childItem({ ...parent, status: "assigned" }, []), undefined);
});

test("ledger records exchange fee separately from sales profit corrections", () => {
  const statement = { balance: 0, held: 0, settings: { enabled: true, min: 1, note: "" }, withdrawals: [],
    entries: ["exchange_fee", "exchange_profit"].map((kind, id) => ({ id, kind, amount: -1000, at: new Date().toISOString() })) };
  assert.deepEqual(walletRecords(statement, "deductions").map(e => e.label), ["أجرة التبديل"]);
  assert.deepEqual(walletRecords(statement, "sales").map(e => e.label), ["تسوية ربح التبديل"]);
});
