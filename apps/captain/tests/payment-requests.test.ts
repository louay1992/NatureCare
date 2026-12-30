// «تسجيل دفعة»: the captain records a transfer to the company or a work expense, for the administration to confirm.
// The server (captain_payment_request_submit and friends) decides; these rules read its answer, check what he typed in
// the server's own words, and describe each state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { foundAmong, keepForPickups, lostReply,
  draftErrors, firstDraftError, noteNeed, parseAmount, proofFileName, proofNeed, requestRefusal, requestRoom, requestState,
  requestTitle, showScope, submitPayload, submittedText, validRequestsPage, visibleRows,
  type PaymentRequestRow, type RequestDraft,
} from "../src/domain/payment-requests.ts";

const row = (no: number, extra: Partial<PaymentRequestRow> = {}): PaymentRequestRow => ({
  id: "r" + no, request_no: no, kind: "transfer", method: "cash", label: "دفعة نقدية", amount: 5000, scope: "delivery",
  note: "للمستودع", status: "pending", created_at: "2026-12-06T08:00:00Z", ...extra,
});
const balance = { total: 100000, shipping: 0, delivery: 100000, pending: 0 };
const draft = (extra: Partial<RequestDraft> = {}): RequestDraft => ({ kind: "transfer", method: "cash", amount: "20000", note: "سلّمتها للمستودع", proof: false, scope: "delivery", ...extra });

test("payment requests: the list is taken only in the contract's shape, never as zero balances", () => {
  const page = validRequestsPage({ balance: { ...balance, pending: "5000" }, rows: [row(1, { amount: "5000" as unknown as number })] });
  assert.deepEqual(page?.balance, { total: 100000, shipping: 0, delivery: 100000, pending: 5000 });
  assert.equal(page?.rows[0].amount, 5000);
  assert.equal(validRequestsPage(null), undefined);
  assert.equal(validRequestsPage({ rows: [] }), undefined, "the balance is required");
  assert.equal(validRequestsPage({ balance: { total: 1, shipping: 0, delivery: 1 }, rows: [] }), undefined, "pending is required");
  assert.equal(validRequestsPage({ balance, rows: [{ id: 3 }] }), undefined);
});

test("payment requests: a photo is required for a postal transfer and Sham Cash, optional for an expense, none for cash", () => {
  assert.equal(proofNeed("transfer", "cash"), "none");
  assert.equal(proofNeed("transfer", "postal"), "required");
  assert.equal(proofNeed("transfer", "shamcash"), "required");
  assert.equal(proofNeed("expense", null), "optional");
  assert.equal(noteNeed("transfer", "cash"), "required");
  assert.equal(noteNeed("transfer", "shamcash"), "optional");
  assert.equal(noteNeed("expense", null), "required");
});

test("payment requests: amounts are read in Arabic or Latin digits, positive, at most two decimals", () => {
  assert.equal(parseAmount("٢٠٬٠٠٠"), 20000);
  assert.equal(parseAmount("20,000"), 20000);
  assert.equal(parseAmount(" 1500.5 "), 1500.5);
  for (const bad of ["", "0", "-5", "12.345", "abc", "1e5"]) assert.equal(parseAmount(bad), null, bad);
});

test("payment requests: what he can declare is what he owes on that balance, less what already waits", () => {
  assert.equal(requestRoom(balance), 100000);
  assert.equal(requestRoom({ ...balance, pending: 30000 }), 70000);
  assert.equal(requestRoom({ total: 50000, shipping: 20000, delivery: 30000, pending: 0 }, "shipping"), 20000);
  assert.equal(requestRoom({ total: 10000, shipping: 0, delivery: 10000, pending: 15000 }), 0, "never negative");
  assert.equal(showScope(balance), false);
  assert.equal(showScope({ total: 50000, shipping: 20000, delivery: 30000, pending: 0 }), true);
});

test("payment requests: each method's missing piece is named in the server's words", () => {
  assert.deepEqual(draftErrors(draft(), balance), {});
  assert.match(draftErrors(draft({ method: null }), balance).method ?? "", /نقدي أو حوالة بريدية أو شام كاش/);
  assert.match(draftErrors(draft({ note: "" }), balance).note ?? "", /لمن سلّمتها وأين/);
  assert.equal(draftErrors(draft({ method: "postal", note: "" }), balance).note, undefined, "a note is optional with a photo");
  assert.match(draftErrors(draft({ method: "postal" }), balance).proof ?? "", /إيصال الحوالة/);
  assert.match(draftErrors(draft({ method: "shamcash" }), balance).proof ?? "", /إشعار التحويل/);
  assert.equal(draftErrors(draft({ method: "shamcash", proof: true }), balance).proof, undefined);
  assert.match(draftErrors(draft({ kind: "expense", method: null, note: "" }), balance).note ?? "", /تفاصيل المصروف/);
  assert.equal(draftErrors(draft({ kind: "expense", method: null }), balance).method, undefined, "an expense has no method");
  assert.equal(draftErrors(draft({ amount: "" }), balance).amount, "اكتب قيمة الدفعة");
  assert.match(draftErrors(draft({ amount: "200000" }), balance).amount ?? "", /يتجاوز رصيدك المطلوب حالياً \(100,000/);
  assert.match(draftErrors(draft({ amount: "90000" }), { ...balance, pending: 20000 }).amount ?? "", /بعد الطلبات قيد التأكيد \(80,000/);
  assert.equal(firstDraftError(draftErrors(draft({ method: "postal", amount: "" }), balance)), "amount");
});

test("payment requests: the payload carries a method only for a transfer and a photo only where it belongs", () => {
  assert.deepEqual(submitPayload("id1", draft({ amount: "٢٠٬٠٠٠", note: "  للمستودع " }), "p1"),
    { p_id: "id1", p_kind: "transfer", p_method: "cash", p_amount: 20000, p_note: "للمستودع", p_proof: null, p_scope: "delivery" });
  assert.deepEqual(submitPayload("id2", draft({ kind: "expense", method: "postal", note: "وقود" }), "p2"),
    { p_id: "id2", p_kind: "expense", p_method: null, p_amount: 20000, p_note: "وقود", p_proof: "p2", p_scope: "delivery" });
  assert.equal(submitPayload("id3", draft({ method: "shamcash", note: "" }), "p3").p_note, null);
});

test("payment requests: states, titles, tabs and refusals read as he would say them", () => {
  assert.equal(requestState("pending").label, "قيد التأكيد");
  assert.match(requestState("pending").text, /لم يُخصم/);
  assert.equal(requestState("approved").tone, "success");
  assert.equal(requestState("later").label, "حالة أخرى");
  assert.equal(requestTitle(row(7)), "#7 · دفعة نقدية");
  assert.deepEqual(visibleRows([row(1), row(2, { status: "rejected" })], "pending").map((r) => r.id), ["r1"]);
  assert.equal(visibleRows([row(1), row(2, { status: "rejected" })], "all").length, 2);
  assert.match(submittedText({ kind: "expense", amount: 15000 }), /سُجّل المصروف 15,000.*لن يُخصم/);
  assert.equal(requestRefusal(new Error("المبلغ غير صالح")), "المبلغ غير صالح");
  assert.match(requestRefusal(new Error("TypeError: Failed to fetch")), /تعذّر الاتصال/);
  assert.equal(requestRefusal(new Error("boom")), "تعذّر حفظ الطلب. أعد المحاولة.");
  assert.equal(proofFileName("transfer", "shamcash", "image/png", 5), "payment-shamcash-5.png");
  assert.equal(proofFileName("expense", null, "image/jpeg", 5), "payment-expense-5.jpg");
});

test("payment requests: a lost reply is told apart from a refusal, so the same request is asked about and not written again", () => {
  assert.equal(lostReply(new Error("تعذّر الاتصال بالخادم")), true);
  assert.equal(lostReply(new Error("TypeError: Failed to fetch")), true);
  assert.equal(lostReply(new Error("المبلغ يتجاوز رصيدك المطلوب حالياً (100,000)")), false);
  assert.equal(lostReply(new Error("boom")), false);
});

test("payment requests: his list answers for a request whose own answer never came", () => {
  const transfer = (no: number, extra: Partial<PaymentRequestRow> = {}) => row(no, { method: "shamcash", tsa_managed: true, ...extra });
  const cash = { id: "r9", electronic: false, scope: "delivery" as const }, sham = { ...cash, electronic: true };
  assert.equal(foundAmong([row(1), row(2)], cash), undefined, "not there: it is still not known");
  assert.equal(foundAmong([row(1), row(9, { status: "approved" })], cash)?.request_no, 9);
  assert.equal(foundAmong([transfer(4)], sham)?.request_no, 4, "the server may keep it under a number of its own: one transfer stands on a custody");
  assert.equal(foundAmong([transfer(4, { status: "approved" })], sham), undefined, "an earlier transfer that ended is not the answer");
  assert.equal(foundAmong([transfer(4, { scope: "shipping" })], sham), undefined, "the other custody has its own");
  assert.equal(foundAmong([transfer(4)], cash), undefined, "a transfer is no answer about cash");
});

test("payment requests: what the pickups he still has to pay need from his custody is told before he settles it all", () => {
  assert.deepEqual(keepForPickups(152500, []), { need: 0, free: 152500 });
  assert.deepEqual(keepForPickups(152500, [100000, 40000]), { need: 140000, free: 12500 });
  assert.deepEqual(keepForPickups(50000, [100000]), { need: 100000, free: 0 });
});
