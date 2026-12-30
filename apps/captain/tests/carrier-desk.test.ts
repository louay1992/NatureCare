// The words and small rules of «حساب شركات الشحن»: what a company owes him in one line, how one parcel stands in its account, and what is
// left before a payment he received can be recorded.
import test from "node:test";
import assert from "node:assert/strict";
import { accountSay, companyOwes, differenceReasons, draftLeft, duesOf, flaggedSays, maskedStatement, noteWith, paymentSays, shortCompany } from "../src/domain/carrier-desk.ts";
import { checkDraft, type CarrierOrder, type CarrierOverview, type CarrierPayment, type CarrierStatementDoc } from "../src/domain/carrier-accounts.ts";
import { carrierStatementHtml, carrierStatementXlsx } from "../src/services/exporters.ts";

const NOW = Date.parse("2026-12-27T10:00:00Z"), ago = (days: number) => new Date(NOW - days * 864e5).toISOString();
const order = (over: Partial<CarrierOrder> = {}): CarrierOrder => ({
  id: "o1", order_no: 2196, customer_name: "تالا الجاسم", status: "delivered", stage: "delivered_by_carrier", state: "due", waybill_no: "AM88020", company_id: "c1", company_name: "الأمل للشحن",
  total: 129000, items_total: 100000, owed_amount: 100000, cod_amount: 129000, expected_fee: 4000, handed_at: ago(14), delivered_at: ago(3), created_at: ago(15), overdue: false, payment: null, ...over,
});

test("what a company owes him, in one line", () => {
  const says = (count: number, overdue = 0) => { const w = companyOwes({ count, overdue }); return [w.say, w.late?.replace("\u00A0", " ") ?? null]; };
  assert.deepEqual(says(0), ["قبضت كل ما عليها", null]);
  assert.deepEqual(says(1), ["طلب واحد لم تقبض ثمنه", null]);
  assert.deepEqual(says(2, 1), ["طلبان لم تقبض ثمنهما", "واحد متأخر"]);
  assert.deepEqual(says(3, 2), ["3 طلبات لم تقبض ثمنها", "اثنان متأخران"]);
  assert.deepEqual(says(12, 3), ["12 طلبًا لم تقبض ثمنها", "3 متأخرة"]);
  assert.ok(!companyOwes({ count: 3, overdue: 1 }).late?.includes(" "), "the late ones stay on one line");
  assert.equal(shortCompany("الأمل للشحن"), "الأمل");
});

test("what his accounts say of the parcels on his desk", () => {
  const due = { count: 3, total: 300000, fees: 12000, net: 288000, overdue: 1 }, none = { count: 0, total: 0 };
  const overview = { currency: "", as_of: "", owed_to_company: 0, totals: { due, in_flight: none, received: none }, companies: [{ id: "c1", name: "الأمل", active: true, remit_days: 7, due, in_flight: none, received: none }] } as CarrierOverview;
  const flag = (kind: "lost" | "disputed") => ({ id: "f", kind, note: "", base_state: "in_flight", flagged_at: ago(1) });
  const d = duesOf(overview, [order({ id: "a" }), order({ id: "b", overdue: true, delivered_at: ago(9) }), order({ id: "p", state: "received", payment: { id: "x", payment_no: 1, received_on: "2026-12-20", fee: 0 } }), order({ id: "l", state: "lost", flag: flag("lost") }), order({ id: "k", state: "prepaid" })], NOW);
  assert.deepEqual(d.companies, { c1: { count: 3, net: 288000, late: 1 } });
  assert.deepEqual([...d.unpaid], [["a", { net: 125000, late: 0 }], ["b", { net: 125000, late: 2 }]]);
  assert.deepEqual([[...d.paid], [...d.marked]], [[["p", { id: "x", no: 1 }]], [["l", "lost"]]]);
  assert.deepEqual(duesOf(null, [], NOW).companies, {});
});

test("the parcels with a trouble, in one line", () => {
  const says = (lost: number, disputed: number) => { const w = flaggedSays({ count: lost + disputed, lost, disputed, total: 1 }); return [w.title, w.say]; };
  assert.deepEqual(says(1, 0), ["طرد واحد عليه مشكلة", "ضائع"]);
  assert.deepEqual(says(0, 1), ["طرد واحد عليه مشكلة", "متنازع عليه"]);
  assert.deepEqual(says(1, 1), ["طردان عليهما مشكلة", "واحد ضائع، وواحد متنازع عليه"]);
  assert.deepEqual(says(0, 2), ["طردان عليهما مشكلة", "متنازع عليهما"]);
  assert.deepEqual(says(3, 2), ["5 طرود عليها مشكلة", "3 ضائعة، واثنان متنازع عليهما"]);
});

test("one parcel in the account: what waits, what is late, and the figure that counts there", () => {
  const say = (over: Partial<CarrierOrder>, remit = 7) => { const w = accountSay(order(over), NOW, remit); return [w.strong ?? null, w.rest.replaceAll("\u00A0", " "), w.tone, w.amount]; };
  assert.deepEqual(say({}), [null, "استلمه منذ 3 أيام", "", 125000]);
  assert.deepEqual(say({ overdue: true, delivered_at: ago(9) }), ["متأخرة يومين", "استلمه منذ 9 أيام", "wait", 125000]);
  assert.deepEqual(say({ overdue: true, delivered_at: ago(7) }), ["متأخرة", "استلمه منذ 7 أيام", "wait", 125000], "late by hours, not by a whole day");
  assert.deepEqual(say({ expected_fee: null }), [null, "استلمه منذ 3 أيام", "", 129000]);
  assert.deepEqual(say({ delivered_at: ago(0) }), [null, "استلمه اليوم", "", 125000]);
  assert.deepEqual(say({ state: "in_flight", stage: "arrived", delivered_at: null, handed_at: ago(9) }), [null, "وصل فرع الشركة، سلّمته لها منذ 9 أيام", "free", 129000]);
  assert.deepEqual(say({ state: "in_flight", stage: "arrived", delivered_at: null, handed_at: ago(9), cod_amount: 0, payment_method: "shamcash_prepaid" }), [null, "وصل فرع الشركة، سلّمته لها منذ 9 أيام", "free", null]);
  assert.deepEqual(say({ state: "in_flight", stage: "handed_to_carrier", delivered_at: null, handed_at: ago(2) }), [null, "عند الشركة منذ يومين", "free", 129000]);
  assert.deepEqual(say({ state: "lost", flag: { id: "f", kind: "lost", note: "الشركة لا تجد الطرد", base_state: "in_flight", flagged_at: ago(2) } }), ["ضائع", "الشركة لا تجد الطرد", "stop", 129000]);
  assert.deepEqual(say({ state: "received", payment: { id: "p", payment_no: 12, received_on: "2026-12-24", fee: 5000 } }), [null, "قبضته ضمن الدفعة 12", "", 124000]);
  assert.deepEqual(say({ state: "prepaid", cod_amount: 0, payment_method: "shamcash_prepaid" }), [null, "دفع الزبون للإدارة مسبقاً", "", null]);
  assert.deepEqual(say({ state: "returning", delivered_at: null }), [null, "في طريق الرجوع إليك", "off", null]);
  assert.deepEqual(say({ state: "awaiting", delivered_at: null, handed_at: null }), [null, "لم تسلّمه للشركة بعد", "off", null]);
  assert.deepEqual(say({ state: "from_a_later_server" }), [null, "from_a_later_server", "off", null], "an unknown state reads as itself");
});

test("a payment in the list: its day, its orders, and how it stood against what was due", () => {
  const p = (over: Partial<CarrierPayment> = {}) => paymentSays({ id: "p", payment_no: 12, company_id: "c1", company_name: "", received_on: "2026-12-24", received_amount: 260000, gross_amount: 273000, fees_total: 8000, expected_net: 265000, difference: -5000,
    created_at: ago(3), orders: 2, ...over }, (n) => String(n));
  assert.equal(p(), "الخميس 24 كانون الأول، طلبان، أقل بـ 5000");
  assert.equal(p({ difference: 0 }), "الخميس 24 كانون الأول، طلبان، مطابقة");
  assert.equal(p({ difference: 2000, orders: 1 }), "الخميس 24 كانون الأول، طلب واحد، أكثر بـ 2000");
  assert.equal(p({ voided_at: ago(1) }), "الخميس 24 كانون الأول، طلبان");
});

test("what is left before a payment is recorded, the first thing first; a difference says why and the reason goes with the note", () => {
  const today = "2026-12-27", line = { order: order(), feeText: "" };
  const left = (over: Partial<Parameters<typeof checkDraft>[0]> = {}, reason = "") => { const d = { company: "c1", receivedText: "125000", receivedOn: today, lines: [line], note: "", today, ...over }; return draftLeft(checkDraft(d), d.lines, reason, d.note); };
  assert.equal(left(), null);
  assert.deepEqual(left({ lines: [] }), { at: "orders", say: "اختر الطلبات التي دفعت عنها" });
  assert.deepEqual(left({ lines: [{ order: order(), feeText: "200000" }] }), { at: "fee", say: "رسوم الطلب 2196 أكبر من مبلغه" });
  assert.deepEqual(left({ lines: [{ order: order(), feeText: "س" }] }), { at: "fee", say: "اكتب رسوم الطلب 2196 بالأرقام" });
  assert.deepEqual(left({ receivedText: "" }), { at: "amount", say: "اكتب المبلغ الذي قبضته" });
  assert.deepEqual(left({ receivedText: "س" }), { at: "amount", say: "اكتب المبلغ بالأرقام" });
  assert.deepEqual(left({ receivedOn: "2026-12-28" }), { at: "date", say: "تاريخ القبض لا يكون بعد اليوم" });
  assert.deepEqual(left({ receivedText: "120000" }), { at: "reason", say: "قل لماذا قبضت أقل" });
  assert.deepEqual(left({ receivedText: "130000" }), { at: "reason", say: "قل لماذا قبضت أكثر" });
  assert.equal(left({ receivedText: "120000" }, "خصمت الشركة رسوماً أعلى"), null);
  assert.equal(left({ receivedText: "120000", note: "خصموا أجرة الحوالة" }), null, "his own words are a reason too");
  assert.deepEqual(left({ note: "ا".repeat(501) }), { at: "note", say: "الملاحظة حتى 500 حرف" });
  assert.deepEqual(left({ receivedText: "120000", note: "ا".repeat(490) }, "خصمت الشركة رسوماً أعلى"), { at: "note", say: "الملاحظة مع السبب حتى 500 حرف" });
  assert.equal(noteWith("خصمت الشركة رسوماً أعلى", " حوالة "), "خصمت الشركة رسوماً أعلى، حوالة");
  assert.equal(noteWith("", "حوالة"), "حوالة");
  assert.deepEqual([differenceReasons(0).length, differenceReasons(-1)[0], differenceReasons(1)[0]], [0, "خصمت الشركة رسوماً أعلى", "ردّت الشركة رسوماً سابقة"]);
});

test("a statement whose amounts he hides carries none of them, in either file", () => {
  const doc: CarrierStatementDoc = {
    reference: "NC-SH-1", title: "الأمل للشحن", captain: "كابتن", currency: "ل.س", issued_at: "2026-12-27T10:00:00Z", totals: [{ label: "لم تُقبض", amount: 342511, count: 3 }],
    orders: [{ order_no: 2196, customer: "تالا", waybill: "AM88020", state: "غير مقبوض", handed: "2026-12-13", delivered: "2026-12-24", amount: 129111, fee: 4222, net: 124889, payment: "", note: "" }],
    payments: [{ payment_no: 12, received_on: "2026-12-24", orders: 2, gross: 273333, fees: 8444, expected: 264889, received: 260555, difference: -4334, state: "سارية", note: "" }],
  };
  const figures = ["342511", "342,511", "129111", "129,111", "4222", "4,222", "124889", "273333", "273,333", "8444", "264889", "260555", "260,555", "4334"];
  const text = (d: CarrierStatementDoc) => [carrierStatementHtml(d), new TextDecoder().decode(carrierStatementXlsx(d))];
  assert.ok(text(doc).every((t) => t.includes("2196") && figures.some((f) => t.includes(f))));
  for (const t of text(maskedStatement(doc))) { for (const f of figures) assert.ok(!t.includes(f), f); assert.ok(t.includes("2196") && t.includes("AM88020") && t.includes("•••••")); }
  assert.equal(doc.orders[0].amount, 129111, "the statement itself is untouched");
});
