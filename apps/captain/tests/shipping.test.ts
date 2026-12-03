// Shipping orders in the captain app: which moves each stage offers, the card's main label, the tracking link, and
// that the cash this captain collects never includes an amount the shipping company collects.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultBearer, isReturnPath, journeyLabels, isShipping, journeyPoint, journeyTone, latinDigits, noOpsReason, normalizeWaybill, parseLoss, shippingActionLabel, shippingOpLabels,
  shippingOpRules, shippingOps, shippingStages, stepIssue, trackingLink, waybillOk, type ShippingOp,
} from "../src/domain/shipping.ts";
import type { Order, ShippingStage } from "../src/domain/types.ts";
import { cashDue } from "../src/domain/model.ts";

test("a stage offers only the moves the server allows", () => {
  const ops = (shipping_stage: ShippingStage, status: Order["status"]) => shippingOps({ shipping_stage, status });
  const contact = ["confirm", "contact_no_answer", "contact_closed", "contact_other", "cancel_by_customer"];
  for (const st of ["assigned", "no_answer", "closed", "other"] as const) assert.deepEqual(ops("awaiting_confirmation", st), contact, st);
  for (const st of ["cancelled", "delivered", "in_delivery"] as const) assert.deepEqual(ops("awaiting_confirmation", st), [], st);
  assert.deepEqual(ops("awaiting_handoff", "assigned"), ["handoff", "reopen", "reassign", "cancel_by_customer"]);
  assert.deepEqual(ops("awaiting_handoff", "no_answer"), ["handoff", "reopen", "cancel_by_customer"]);
  assert.deepEqual(ops("awaiting_handoff", "cancelled"), []);
  const company = ["deliver", "in_transit", "arrived", "delivery_failed", "start_return", "receive_return", "reassign"];
  for (const st of ["handed_to_carrier", "in_transit", "arrived", "delivery_failed"] as const) {
    assert.deepEqual(ops(st, "in_delivery"), company, st);
    assert.deepEqual(ops(st, "assigned"), [], st);
  }
  assert.deepEqual(ops("return_started", "in_delivery"), ["receive_return", "reassign"]);
  assert.deepEqual(ops("return_started", "assigned"), []);
  for (const st of ["delivered_by_carrier", "return_received", "reassigned"] as const) assert.deepEqual(ops(st, "cancelled"), [], st);
  for (const stage of Object.keys(shippingStages)) assert.ok(shippingStages[stage as ShippingStage].label);
});

test("the card's main button says what happens next", () => {
  assert.equal(shippingActionLabel({ shipping_stage: "awaiting_confirmation", status: "assigned" }), "تواصل وأكّد مع الزبون");
  assert.equal(shippingActionLabel({ shipping_stage: "awaiting_handoff", status: "assigned" }), "سلّم الشحنة للشركة");
  assert.equal(shippingActionLabel({ shipping_stage: "in_transit", status: "in_delivery" }), "سجّل وصول الشحنة");
  assert.equal(shippingActionLabel({ shipping_stage: "arrived", status: "in_delivery" }), "سجّل استلام الزبون");
  assert.equal(shippingActionLabel({ shipping_stage: "return_started", status: "in_delivery" }), "استلم الشحنة الراجعة");
  assert.equal(shippingActionLabel({ shipping_stage: "delivered_by_carrier", status: "delivered" }), null);
  assert.equal(shippingActionLabel({ shipping_stage: "reassigned", status: "cancelled" }), null);
});

test("the tracking link puts the encoded waybill in the company's template", () => {
  assert.equal(trackingLink("https://z.example/t/{waybill}", "ZJ 1/2"), "https://z.example/t/ZJ%201%2F2");
  assert.equal(trackingLink(null, "ZJ-1"), null);
  assert.equal(trackingLink("https://z.example/t/{waybill}", null), null);
});

test("the cash a captain collects excludes a shipping order, and a delivery order is unchanged", () => {
  assert.equal(isShipping({ fulfillment_type: "shipping" }), true);
  assert.equal(isShipping({}), false);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000, fulfillment_type: "shipping" }), 0);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000, fulfillment_type: "delivery" }), 150000);
  assert.equal(cashDue({ order_source: "marketer_app", total: 150000 }), 150000);
});

test("the journey bar has five points and a failed attempt stays on the road", () => {
  const expected = { awaiting_confirmation: 0, awaiting_handoff: 0, handed_to_carrier: 1, in_transit: 2, delivery_failed: 2, return_started: 2, arrived: 3, delivered_by_carrier: 4, return_received: 4, reassigned: 4 } as const;
  for (const [stage, point] of Object.entries(expected)) assert.equal(journeyPoint(stage as keyof typeof expected), point, stage);
  assert.equal(Object.keys(expected).length, Object.keys(shippingStages).length);
  assert.equal(journeyTone("delivery_failed"), "warning");
  assert.equal(journeyTone("return_started"), "warning");
  assert.equal(journeyTone("delivered_by_carrier"), "success");
  assert.equal(journeyTone("in_transit"), "info");
  assert.equal(isReturnPath("return_started"), true);
  assert.equal(isReturnPath("delivery_failed"), false);
  assert.equal(journeyLabels.length, 5);
  assert.equal(journeyTone("reassigned"), "neutral");
});

test("Arabic-Indic digits are normalised before the amount and the waybill are validated", () => {
  assert.equal(latinDigits("١٢٣٫٥٠"), "123.50");
  assert.equal(latinDigits("۴۵"), "45");
  assert.equal(parseLoss("٢٥٠٠"), 2500);
  assert.equal(parseLoss("12.5"), 12.5);
  assert.equal(parseLoss(""), 0);
  assert.equal(parseLoss("  "), 0);
  assert.equal(parseLoss("-5"), null);
  assert.equal(parseLoss("1e5"), null);
  assert.equal(parseLoss("12.345"), null);
  assert.equal(parseLoss("abc"), null);
  assert.equal(normalizeWaybill(" zj-١٢٣ "), "ZJ-123");
  assert.equal(waybillOk("ab"), false);
  assert.equal(waybillOk("abc"), true);
  assert.equal(waybillOk("x".repeat(61)), false);
});

test("each move validates only what it needs, with the designed Arabic messages", () => {
  const f = { waybill: "", note: "", loss: "0" };
  assert.equal(stepIssue("handoff", f)?.message, "اكتب رقم البوليصة (3 خانات على الأقل).");
  assert.equal(stepIssue("handoff", { ...f, waybill: "ZJ1" }), null);
  assert.equal(stepIssue("delivery_failed", f)?.field, "reason");
  assert.equal(stepIssue("delivery_failed", { ...f, note: "لا رد" }), null);
  assert.equal(stepIssue("receive_return", { ...f, loss: "-1" })?.message, "مبلغ الخسارة غير صالح.");
  assert.equal(stepIssue("receive_return", { ...f, loss: "٠" }), null);
  for (const op of ["in_transit", "deliver", "start_return"] as ShippingOp[]) assert.equal(stepIssue(op, f), null, op);
});

test("final steps are the ones that cannot be corrected, and every move has a rule and a label", () => {
  const finals = (Object.keys(shippingOpRules) as ShippingOp[]).filter((op) => shippingOpRules[op].final);
  assert.deepEqual(finals.sort(), ["cancel_by_customer", "deliver", "reassign", "receive_return"]);
  for (const op of Object.keys(shippingOpLabels) as ShippingOp[]) assert.ok(shippingOpRules[op].hint, op);
});

test("the company's loss rule is the default, then NatureCare; and the empty state says why", () => {
  assert.equal(defaultBearer({ return_loss_bearer: "captain" }), "captain");
  assert.equal(defaultBearer({}), "naturecare");
  assert.equal(defaultBearer(null), "naturecare");
  assert.match(noOpsReason({ fulfillment_type: "delivery", shipping_stage: null, status: "assigned" }), /ليس طلب شحن/);
  assert.match(noOpsReason({ fulfillment_type: "shipping", shipping_stage: "return_received", status: "cancelled" }), /الأخيرة/);
  assert.match(noOpsReason({ fulfillment_type: "shipping", shipping_stage: "in_transit", status: "assigned" }), /قيد التوصيل/);
});

test("the new steps validate what the server requires", () => {
  const f = { waybill: "ZJ1", note: "", loss: "0" };
  assert.equal(stepIssue("confirm", f)?.field, "confirm");
  assert.equal(stepIssue("confirm", { ...f, infoOk: true })?.field, "confirm");
  assert.equal(stepIssue("confirm", { ...f, infoOk: true, amountOk: true }), null);
  assert.equal(stepIssue("contact_other", f)?.field, "note");
  assert.equal(stepIssue("contact_no_answer", f), null);
  assert.equal(stepIssue("cancel_by_customer", f)?.field, "note");
  assert.equal(stepIssue("reopen", { ...f, note: "غيّر العنوان" }), null);
  assert.equal(stepIssue("handoff", { ...f, receiptId: null })?.field, "receipt");
  assert.equal(stepIssue("handoff", { ...f, receiptId: "r1" }), null);
  assert.match(noOpsReason({ fulfillment_type: "shipping", shipping_stage: "reassigned", status: "cancelled" }), /طلب آخر/);
});

test("the officer sees every amount of a shipping order: products, shipping fee, collection fee and the total", async () => {
  const { shippingAmounts } = await import("../src/domain/shipping.ts");
  const cash = { items_total: 100000, delivery_fee: 30000, total: 133000, collection_fee: 3000, payment_method: "cash", payment_status: "due" } as Order;
  assert.deepEqual(shippingAmounts(cash), { products: 100000, shipping: 30000, collection: 3000, total: 133000, due: 133000,
    method: "نقداً لشركة الشحن عند الاستلام", headline: "يدفعه الزبون للشركة", prepaid: false, paid: false });
  // Paid in advance by Sham Cash to the administration: no collection fee, nothing for the company to collect.
  const prepaid = { items_total: 100000, delivery_fee: 30000, total: 130000, collection_fee: 0, payment_method: "shamcash_prepaid", payment_status: "awaiting" } as Order;
  assert.deepEqual([shippingAmounts(prepaid).due, shippingAmounts(prepaid).headline, shippingAmounts(prepaid).method, shippingAmounts(prepaid).collection],
    [0, "بانتظار دفع الزبون المسبق بشام كاش", "شام كاش مسبقاً · تؤكده الإدارة", 0]);
  assert.equal(shippingAmounts({ ...prepaid, payment_status: "paid" }).headline, "دفعه الزبون مسبقاً بشام كاش");
  // An older order without the fee: its total as before, and no collection line.
  const old = { items_total: 50000, delivery_fee: 10000, total: 60000 } as Order;
  assert.deepEqual([shippingAmounts(old).collection, shippingAmounts(old).total, shippingAmounts(old).due], [null, 60000, 60000]);
});

test("a change of method on a shipping order: the officer confirms the fee it adds or removes and the new total", async () => {
  const { methodChange: raw } = await import("../src/domain/shipping.ts");
  const plain = (v: unknown): any => typeof v === "string" ? v.replace(/\u00A0/g, " ") : Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
  const methodChange = (...a: Parameters<typeof raw>) => plain(raw(...a));
  const quote = { method: "cash", shipping: true, collection_before: 0, collection_after: 3900, total_before: 130000, total_after: 133900, reconfirm: true } as const;
  const added = methodChange(quote, "ل.س");
  assert.equal(added.fee, "added");
  assert.equal(added.headline, "تُضاف رسوم تحصيل بقيمة 3,900 ل.س");
  assert.equal(added.confirm, "تأكيد التغيير وإضافة 3,900 ل.س");
  assert.equal(added.done, "تغيّرت طريقة الدفع وأُضيفت رسوم تحصيل 3,900 ل.س؛ أُبلغت المسوّقة والإدارة");
  assert.deepEqual(added.rows, [["رسوم التحصيل", "0 ل.س", "3,900 ل.س"], ["الإجمالي", "130,000 ل.س", "133,900 ل.س"]]);
  assert.match(added.reconfirm ?? "", /يعود الطلب لخطوة تأكيد الزبون/);
  assert.match(added.reconfirm ?? "", /133,900 ل.س/);
  const removed = methodChange({ ...quote, method: "shamcash_prepaid", collection_before: 3900, collection_after: 0, total_before: 133900, total_after: 130000, reconfirm: false }, "ل.س");
  assert.equal(removed.fee, "removed");
  assert.equal(removed.headline, "تُلغى رسوم التحصيل (3,900 ل.س): الدفع المسبق بشام كاش بلا رسوم تحصيل");
  assert.equal(removed.confirm, "تأكيد التغيير وإلغاء الرسوم");
  assert.equal(removed.reconfirm, null);
  // No bands at the company: no fee either way, nothing to add.
  const none = methodChange({ ...quote, collection_after: null, total_after: 130000, reconfirm: false }, "ل.س");
  assert.deepEqual([none.fee, none.confirm, none.rows.length], [null, "تأكيد التغيير", 0]);
  assert.equal(none.done, "تغيّرت طريقة الدفع وأُبلغت الإدارة والمسوّقة");
});

test("a shipping order: Sham Cash prepaid shows a collection fee of 0 and says why; the officer never confirms that payment", async () => {
  const { collectionLine } = await import("../src/domain/shipping.ts");
  const { canChangePayment, officerConfirms } = await import("../src/domain/model.ts");
  const base = { items_total: 100000, delivery_fee: 30000, total: 130000, collection_fee: 0, payment_method: "shamcash_prepaid", payment_status: "awaiting" } as Order;
  assert.deepEqual(collectionLine(base), { amount: 0, note: "لا رسوم تحصيل مع الدفع المسبق بشام كاش" });
  assert.deepEqual(collectionLine({ ...base, payment_method: "cash", collection_fee: 3900 }), { amount: 3900, note: "على قيمة المنتجات وأجرة الشحن معاً" });
  assert.equal(collectionLine({ ...base, payment_method: "cash", collection_fee: null }), null, "a company without bands: no line");
  const ship = { ...base, id: "o", order_no: 1, status: "assigned", order_source: "marketer_app", fulfillment_type: "shipping" } as Order;
  assert.equal(officerConfirms(ship), false, "the administration confirms a payment to its own code");
  assert.equal(officerConfirms({ ...ship, fulfillment_type: "delivery" }), true);
  assert.equal(canChangePayment({ ...ship, shipping_stage: "awaiting_confirmation" }), true);
  assert.equal(canChangePayment({ ...ship, shipping_stage: "awaiting_handoff" }), true);
  assert.equal(canChangePayment({ ...ship, status: "in_delivery", shipping_stage: "handed_to_carrier" }), false, "not after the hand-off");
});

test("each shipping payment option says, lit and in its own colour, whether a collection fee is added", async () => {
  const { shippingMethodGlow } = await import("../src/domain/shipping.ts");
  assert.deepEqual(shippingMethodGlow.cash, { text: "تُضاف رسوم تحصيل للطلب", tone: "gold" });
  assert.deepEqual(shippingMethodGlow.shamcash_prepaid, { text: "لا تُحسب رسوم تحصيل للطلب", tone: "success" });
});
