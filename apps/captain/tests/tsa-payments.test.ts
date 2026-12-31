import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { adminPayment, awaitingPayment, canChangePayment, canOpenPayment, cashDue, collectLabel, officerConfirms,
  orderShareText, paymentPills, whatsapp } from "../src/domain/model.ts";
import { gateOf } from "../src/domain/stop.ts";
import { applicableScope, draftErrors, proofNeed, requestRoom, rowState, validRequestsPage } from "../src/domain/payment-requests.ts";
import type { Order } from "../src/domain/types.ts";

const sale: Order = { id: "o", customer_name: "زبون", customer_phone: "", order_no: 1, total: 68500, items_total: 62000,
  captain_id: "c", delivery_fee: 6500, order_items: [], order_source: "marketer_app", status: "in_delivery", created_at: "",
  payment_method: "shamcash_cod", payment_status: "due", tsa_managed: true };
for (const payment_method of ["shamcash_cod", "shamcash_prepaid"] as const) {
  test(payment_method + ": direct sale settlement cannot create a collection, change a method or imply delivery", () => {
    const order = { ...sale, payment_method };
    const review = { ...order, tsa_review: true };
    const paid = { ...order, payment_status: "paid" as const };
    for (const o of [order, review, paid]) {
      assert.equal(adminPayment(o), true);
      assert.equal(cashDue(o), 0);
      assert.equal(canChangePayment(o), false);
      assert.equal(officerConfirms(o), false);
      assert.equal(canOpenPayment(o), true);
      assert.doesNotMatch(orderShareText(o, "ل.س"), /المطلوب/);
      assert.doesNotMatch(decodeURIComponent(whatsapp(o, "كابتن", "NatureCare", "ل.س", "963")), /المبلغ المطلوب/);
    }
    assert.equal(awaitingPayment(order), true);
    assert.equal(awaitingPayment(review), true);
    assert.equal(awaitingPayment(paid), false);
    assert.match(paymentPills(review)[0].label, /المراجعة/);
    assert.match(collectLabel(paid, true), /مدفوع للإدارة/);
    const step = (o: Order) => gateOf(o, {}, {}, { out: 0, short: 0, alike: false, away: false });
    assert.deepEqual([order, review, paid].map(step), ["pay", "pay", "give"], "handed over only once the office holds the money");
    assert.equal(paid.status, "in_delivery");
    assert.equal(paid.delivery_fee, 6500);
  });
}
test("legacy methods and shipping stages remain distinct from the server-managed destination", () => {
  assert.equal(cashDue({ ...sale, tsa_managed: undefined }), 68500);
  assert.equal(cashDue({ ...sale, payment_method: "cash" }), 68500);
  assert.equal(officerConfirms({ ...sale, tsa_managed: false, payment_method: "shamcash_prepaid" }), true);
  assert.equal(canOpenPayment({ ...sale, fulfillment_type: "shipping", shipping_stage: "awaiting_handoff" }), true);
  assert.equal(canOpenPayment({ ...sale, fulfillment_type: "shipping", shipping_stage: "in_transit" }), false);
  assert.equal(canOpenPayment({ ...sale, status: "cancelled" }), false);
});
test("scope and total holds cap payment independently, without a second deduction", () => {
  const b = { total: 64000, delivery: 70000, shipping: 10000, pending: 9000, pending_shipping: 2000, pending_delivery: 7000 };
  const page = validRequestsPage({ tsa_enabled: true, tsa_online: false, balance: b, rows: [] })!;
  assert.equal(page.tsa_enabled, true);
  assert.equal(page.tsa_online, false);
  assert.equal(requestRoom(page.balance, "shipping"), 8000);
  assert.equal(requestRoom(page.balance, "delivery"), 55000);
  assert.equal(applicableScope({ ...b, delivery: 0 }, "delivery"), "shipping");
  const invalid = validRequestsPage({ tsa_enabled: "false", balance: { ...b, pending_delivery: 3000 }, rows: [] })!;
  assert.equal(invalid.tsa_enabled, false);
  assert.equal(requestRoom(invalid.balance, "shipping"), 1000);
  const draft = { kind: "transfer", method: "shamcash", amount: "٨٠٠٠", scope: "shipping", proof: false, note: "" } as const;
  assert.deepEqual(draftErrors(draft, b, true), {});
  assert.ok(draftErrors({ ...draft, amount: "٨٠٠١" }, b, true).amount);
  assert.ok(draftErrors(draft, b, false).proof);
  assert.equal(proofNeed("transfer", "postal", true), "required");
  assert.equal(proofNeed("expense", null, true), "optional");
});
test("the receipt remains electronic during an outage", () => {
  const row = { kind: "transfer", method: "shamcash", scope: "delivery", status: "pending", tsa_managed: true,
    tsa_review: true, amount: 25, request_no: 1, id: "existing", label: "شام كاش", note: null, created_at: "" } as const;
  assert.match(rowState(row).text, /لا تُعد التحويل/);
  assert.equal(rowState({ ...row, status: "approved" }).tone, "success");
});

test("the review of Sham Cash on the web brings nothing that speaks to the server", () => {
  // Its build refuses such a bundle (scripts/build-tsa-captain-preview.cjs), and that build runs only at Netlify, for a pull request.
  const src = new URL("../src/", import.meta.url).pathname, start = path.join(src, "review/TsaCaptain.tsx");
  const from = new Map<string, string>([[start, ""]]);
  for (const file of from.keys()) {
    const text = fs.readFileSync(file, "utf8").replace(/^(?:import|export) type [^;]*;/gm, "");
    for (const [, name] of text.matchAll(/(?:from|import|require\()\s*"(\.[^"]+)"/g)) {
      const base = path.resolve(path.dirname(file), name);
      const next = ["", ".web.tsx", ".web.ts", ".tsx", ".ts", "/index.ts"].map((end) => base + end).find((one) => fs.existsSync(one) && fs.statSync(one).isFile());
      if (next?.startsWith(src) && !from.has(next)) from.set(next, file);
    }
  }
  assert.ok(from.size > 50);
  const way = (file: string): string => (from.get(file) ? way(from.get(file)!) + " → " : "") + path.relative(src, file);
  assert.deepEqual([...from.keys()].filter((file) => /services\/(api|vault)\.ts$/.test(file)).map(way), []);
});
