// The page of one parcel: what can have happened to it, what he still has to give before a step is saved, and the words to its customer.
import test from "node:test";
import assert from "node:assert/strict";
import { billOf, didWords, eventsOf, handOverBlock, feeText, messagesOf, saidOf, stepLanded, stepLeft, waybillTaken } from "../src/domain/shipping-parcel.ts";
import { shippingOps, type ShippingOp } from "../src/domain/shipping.ts";
import type { Order } from "../src/domain/types.ts";

const order = (stage: Order["shipping_stage"], over: Partial<Order> = {}): Order => ({
  id: "o1", order_no: 2206, customer_name: "زبون أول", customer_phone: "0933000000", fulfillment_type: "shipping", shipping_company_id: "c1", shipping_stage: stage,
  status: ["awaiting_confirmation", "awaiting_handoff"].includes(stage!) ? "assigned" : "in_delivery", items_total: 90000, delivery_fee: 10000, total: 100000, ...over,
} as Order);
const names = (o: Order, matched = false) => eventsOf(o, matched).map((e) => e.op).join(" ");

test("one row for every step the server allows, and none beside them", () => {
  assert.equal(names(order("awaiting_confirmation")), "confirm contact_no_answer contact_closed contact_other cancel_by_customer");
  assert.equal(names(order("awaiting_handoff")), "handoff reopen cancel_by_customer");
  assert.equal(names(order("awaiting_handoff"), true), "handoff reassign reopen cancel_by_customer");
  assert.equal(names(order("handed_to_carrier")), "deliver in_transit arrived delivery_failed start_return receive_return");
  assert.equal(names(order("return_started"), true), "receive_return reassign");
  assert.equal(names(order("delivered_by_carrier", { status: "delivered" })), "");
  for (const stage of ["awaiting_confirmation", "awaiting_handoff", "handed_to_carrier", "in_transit", "arrived", "delivery_failed", "return_started"] as const) {
    const o = order(stage), rows = eventsOf(o, true).map((e) => e.op).sort();
    // A stage it already has is not offered again; every other step the server allows has its row.
    const same: Partial<Record<string, ShippingOp>> = { in_transit: "in_transit", arrived: "arrived" };
    assert.deepEqual(rows, shippingOps(o).filter((op) => op !== same[stage]).sort(), stage);
  }
});

test("the words of a delivery say who was paid", () => {
  const note = (o: Order) => eventsOf(o, false).find((e) => e.op === "deliver")!.note;
  assert.equal(note(order("arrived")), "يدخل ثمن المنتجات رصيد الشحن");
  assert.equal(note(order("arrived", { payment_method: "shamcash_prepaid", payment_status: "paid" })), "دفعه للإدارة مسبقاً");
});

test("what is left before a step can be saved", () => {
  const f = { waybill: "", note: "", loss: "0", infoOk: false, amountOk: false, receiptId: null };
  assert.equal(stepLeft("handoff", f), "صوّر إشعار الشركة أولاً");
  assert.equal(stepLeft("handoff", { ...f, receiptId: "r1" }), "اكتب رقم البوليصة");
  assert.equal(stepLeft("handoff", { ...f, receiptId: "r1", waybill: "A1" }), "رقم البوليصة 3 خانات على الأقل");
  assert.equal(stepLeft("handoff", { ...f, receiptId: "r1", waybill: "am88" }), null);
  assert.equal(stepLeft("receive_return", { ...f, paid: null }), "قل هل دفعت للشركة مقابل الإرجاع");
  assert.equal(stepLeft("receive_return", { ...f, paid: false }), null);
  assert.equal(stepLeft("receive_return", { ...f, paid: true, loss: "" }), "اكتب المبلغ الذي دفعته");
  assert.equal(stepLeft("receive_return", { ...f, paid: true, loss: feeText("١٢٬٠٠٠") }), null);
  assert.equal(feeText("١٢٬٠٠٠"), "12000"); assert.equal(feeText("12,500 ل.س"), "12500"); assert.equal(feeText("12٫5"), "12.5");
  assert.equal(stepLeft("receive_return", { ...f, paid: true, loss: "12a" }), "صحّح المبلغ الذي دفعته");
  assert.equal(stepLeft("delivery_failed", f), "اختر السبب أو اكتبه");
  assert.equal(stepLeft("cancel_by_customer", { ...f, note: "السعر" }), null);
  assert.equal(stepLeft("confirm", { ...f, infoOk: true }), "علّم على الاثنين بعد أن يوافق");
  assert.equal(stepLeft("deliver", f), null);
});

test("the messages to the customer: the same words the app has always sent, and he may change them", () => {
  const opts = { company: "الأمل للشحن", trackingTemplate: "https://amal.example/{waybill}", template: "", days: 9, amount: "100,000 ل.س", place: "حمص" };
  const m = (o: Order, over = {}) => messagesOf(o, { ...opts, ...over });
  const at = m(order("arrived", { waybill_no: "AM88206" }));
  assert.deepEqual(at.map((x) => x.label), ["البوليصة", "تذكير بالاستلام", "نص آخر"]);
  assert.match(at[0].text, /شحنة طلبك رقم #2206 سُلّمت لشركة الشحن الأمل للشحن/); assert.match(at[0].text, /رابط التتبّع: https:\/\/amal\.example\/AM88206/);
  assert.match(at[1].text, /منذ 9 أيام/);
  assert.deepEqual(m(order("delivery_failed", { waybill_no: "AM88206" })).map((x) => x.key), ["failed", "notice", "remind", "free"]);
  const before = m(order("awaiting_confirmation"));
  assert.deepEqual(before.map((x) => x.key), ["confirm", "free"]);
  assert.match(before[0].text, /المبلغ 100,000 ل\.س/); assert.match(before[0].text, /تدفعه لشركة الشحن/);
  // Amounts hidden on this phone are not written into a message.
  assert.doesNotMatch(m(order("awaiting_confirmation"), { amount: null })[0].text, /100,000|المبلغ/);
  assert.match(m(order("awaiting_confirmation", { payment_method: "shamcash_prepaid" }))[0].text, /تدفعه للإدارة بشام كاش قبل الشحن/);
});

test("whether a step whose answer was lost reached the server", () => {
  const o = order("awaiting_confirmation"), at = (x: Partial<Order>) => ({ ...o, ...x });
  assert.equal(stepLanded("confirm", o, o), false);
  assert.equal(stepLanded("confirm", o, at({ shipping_stage: "awaiting_handoff" })), true);
  // The same outcome as before leaves the same status: only its time says that it was written again.
  const no = at({ status: "no_answer", status_at: "2026-12-29T10:00:00Z" });
  assert.equal(stepLanded("contact_no_answer", no, no), false);
  assert.equal(stepLanded("contact_no_answer", no, { ...no, status_at: "2026-12-29T11:00:00Z" }), true);
  assert.equal(stepLanded("contact_no_answer", o, no), true);
  assert.equal(stepLanded("contact_other", at({ status: "other", captain_note: "أ" }), at({ status: "other", captain_note: "ب" })), true);
  assert.equal(stepLanded("cancel_by_customer", o, at({ status: "cancelled" })), true);
  assert.equal(stepLanded("reopen", at({ shipping_stage: "awaiting_handoff" }), o), true);
  assert.equal(stepLanded("handoff", at({ shipping_stage: "awaiting_handoff" }), at({ shipping_stage: "handed_to_carrier", waybill_no: "AM1" })), true);
  const failed = at({ shipping_stage: "delivery_failed", status_at: "2026-12-29T10:00:00Z", captain_note: "لا رد" });
  assert.equal(stepLanded("delivery_failed", failed, failed), false);
  assert.equal(stepLanded("delivery_failed", failed, { ...failed, captain_note: "رفض الاستلام" }), true);
  assert.equal(stepLanded("deliver", failed, at({ shipping_stage: "delivered_by_carrier" })), true);
  assert.equal(stepLanded("receive_return", failed, at({ shipping_stage: "return_received" })), true);
});

test("what the page says after a step", () => {
  const o = order("handed_to_carrier", { customer_name: "رنا شحود", waybill_no: "AM88" }), x = { company: "الأمل للشحن", amount: "100,000 ل.س", clock: "8:10 م" };
  assert.deepEqual(didWords("handoff", o, x), { icon: "check", title: "استلمته الأمل للشحن", say: "البوليصة AM88، 8:10 م. لم يدخل رصيد الشحن شيء بعد." });
  assert.equal(didWords("deliver", o, x)?.say, "دفع للشركة، وبقي أن تقبض منها.");
  assert.equal(didWords("deliver", { ...o, payment_method: "shamcash_prepaid" }, x)?.say, "دفعه للإدارة، فلم يدخل رصيد الشحن شيء.");
  assert.equal(didWords("deliver", o, x)?.title, "استلم رنا طرده");
  assert.equal(didWords("receive_return", o, x)?.title, "عادت القطع إلى مخزونك");
  assert.deepEqual(didWords("confirm", o, x), { icon: "check", title: "سُجّلت موافقته على 100,000 ل.س", say: "الخطوة التالية أن تسلّم الطرد للأمل للشحن." });
  assert.equal(didWords("in_transit", o, x), null);
  assert.equal(saidOf("in_transit", 5), "الطرد في الطريق");
  assert.equal(saidOf("cancel_by_customer", 5), "أُلغي الطلب 5. تجده في «انتهت»");
});

test("who pays, and to whom", () => {
  const cash = order("awaiting_handoff", { items_total: 80000, delivery_fee: 9000, collection_fee: 3000, total: 92000 });
  const b = billOf(cash, { company: "الأمل", place: "حمص" })!;
  assert.deepEqual(b.lines.map((l) => [l.label, l.value]), [["المنتجات", 80000], ["أجرة الشحن إلى حمص", 9000], ["رسوم تحصيل الأمل", 3000]]);
  assert.deepEqual([b.title, b.total.label, b.total.value], ["من يدفع ولمن", "يدفعه الزبون للشركة", 92000]);
  assert.match(b.note, /لا تحصّل أنت شيئاً/);
  assert.equal(billOf({ ...cash, collection_fee: null }, { company: "الأمل", place: "" })!.lines[2].words, "لم تُحدَّد لهذه الشركة");
  const early = billOf({ ...cash, payment_method: "shamcash_prepaid", collection_fee: 0, total: 89000 }, { company: "الأمل", place: "حمص" })!;
  assert.equal(early.lines.length, 3); assert.equal(early.lines[2].words, "لا رسوم مع الدفع المسبق");
  assert.equal(early.total.label, "يحوّله الزبون للإدارة"); assert.match(early.note, /لا تحصّل الشركة ولا أنت شيئاً/);
  assert.equal(billOf({ ...cash, payment_method: "shamcash_prepaid", payment_status: "paid" }, { company: "الأمل", place: "حمص" })!.total.label, "دفعه الزبون للإدارة");
  const end = billOf({ ...cash, shipping_stage: "delivered_by_carrier" }, { company: "الأمل", place: "حمص" })!;
  assert.equal(end.title, "حساب هذا الطلب");
  assert.deepEqual(end.lines.map((l) => [l.label, l.value]), [["دفع الزبون للشركة", 92000], ["رسوم تحصيلها المتوقعة", -3000]]);
  assert.deepEqual([end.total.label, end.total.value], ["تدفع لك الشركة", 89000]);
  // What a delivery puts on his balance is the server's own figure (his price mode decides it): said only when it is known.
  assert.deepEqual([end.owed, end.rest], [null, undefined]);
  const known = billOf({ ...cash, shipping_stage: "delivered_by_carrier", owed_amount: 81000 }, { company: "الأمل", place: "" })!;
  assert.equal(known.owed, 81000); assert.deepEqual(known.rest?.map((l) => [l.label, l.value]), [["منها ثمن المنتجات للإدارة", 81000], ["ويبقى لك", 8000]]);
  // His account with the company knows better: the fee it is to keep or kept, and the payment the parcel was in.
  const at = (account: { fee: number | null; net: number; owed: number; paid: boolean }) => { const x = billOf({ ...cash, shipping_stage: "delivered_by_carrier" }, { company: "الأمل", place: "", account })!; return [...x.lines, x.total, ...(x.rest ?? [])].map((l) => [l.label, l.value]); };
  assert.deepEqual(at({ fee: 4000, net: 88000, owed: 80000, paid: false }), [["دفع الزبون للشركة", 92000], ["تأخذ الشركة رسومها", -4000], ["تدفع لك الشركة", 88000], ["منها ثمن المنتجات للإدارة", 80000], ["ويبقى لك", 8000]]);
  assert.deepEqual(at({ fee: 5000, net: 87000, owed: 80000, paid: true }).slice(1, 3), [["أخذت الشركة رسومها", -5000], ["دفعت لك الشركة", 87000]]);
  assert.equal(billOf({ ...cash, shipping_stage: "delivered_by_carrier" }, { company: "الأمل", place: "", account: { fee: null, net: 92000, owed: 80000, paid: false } })!.lines[1].words, "لم تُحدَّد لهذه الشركة");
  for (const stage of ["return_started", "return_received", "reassigned"] as const) assert.equal(billOf({ ...cash, shipping_stage: stage }, { company: "الأمل", place: "حمص" }), null);
  assert.equal(billOf({ ...cash, status: "cancelled" }, { company: "الأمل", place: "حمص" }), null);
});

test("a waybill that another parcel of the same company already carries", () => {
  const o = order("awaiting_handoff", { shipping_company_id: "c1" }), other = { ...o, id: "x", order_no: 7, customer_name: "سعاد", waybill_no: "AM88", shipping_stage: "arrived" as const };
  assert.equal(waybillTaken(" am٨٨ ", o, [o, other]), "هذا الرقم مسجّل على الطلب 7 (سعاد) عند الشركة نفسها. راجع الوصل.");
  assert.equal(waybillTaken("AM88", o, [{ ...other, shipping_company_id: "c2" }]), "");
  assert.equal(waybillTaken("AM88", o, [{ ...other, shipping_stage: "reassigned" }]), "");
  assert.equal(waybillTaken("AM89", o, [other]), "");
});

test("the hand-over the server would refuse is not begun: an unconfirmed payment, an amount the customer has not agreed to", () => {
  const m = (n: number) => String(n), b = (over: Partial<Order>) => handOverBlock(order("awaiting_handoff", over), m);
  assert.equal(b({}), null);
  assert.equal(b({ payment_method: "shamcash_prepaid", payment_status: "paid" }), null);
  const unpaid = b({ payment_method: "shamcash_prepaid", payment_status: "awaiting" })!;
  assert.deepEqual([unpaid.act, unpaid.title, unpaid.label], ["payment", "لم يصل دفع الزبون إلى الإدارة", "تابع دفع الزبون"]);
  assert.match(unpaid.say, /اختار شام كاش مسبقاً، والمبلغ 100000/);
  const changed = b({ shipping_confirmed_total: 90000 })!;
  assert.deepEqual([changed.act, changed.label], ["confirm", "سجّل موافقته على المبلغ الجديد"]);
  assert.match(changed.say, /وافق على 90000 وصار 100000/);
});

test("a parcel given to another customer: its order says so, and what is left at the company", () => {
  const before = order("awaiting_handoff"), after = order("arrived", { waybill_no: "AM1", receipt_update_pending: true });
  assert.equal(stepLanded("reassign", before, after), true);
  assert.equal(stepLanded("reassign", before, before), false);
  const did = didWords("reassign", after, { company: "الأمل", amount: "", clock: "" })!;
  assert.deepEqual([did.icon, did.title], ["tag", "الطرد صار للطلب 2206"]);
  assert.match(did.say, /بقي عملان عند الشركة/);
});
