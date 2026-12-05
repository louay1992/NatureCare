// «الشحن والتسوية»: the captain's own accounts with the shipping companies (server section 6 of
// 20261205150000_shipping_captain_accounts). These rules read what the server sends and check what he types.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alreadyVoided, appendById, balanceSplit, calendarDay, carrierAmount, carrierPaymentPageSize, carrierReads, carrierSearch, carrierSearchTerms,
  carrierStateLook, carrierTabs, checkDraft, defaultCompany, differenceWords, draftItems, lineFee, mergeCarrierPages, morePayments, ordersWord, payable,
  paymentsWord, validCarrierOrders, validCarrierOverview, validCarrierPayments, type CarrierOrder, type CarrierOrderPage, type CarrierOverview,
  type CarrierPayment,
} from "../src/domain/carrier-accounts.ts";
import { money } from "../src/domain/model.ts";

const order = (no: number, extra: Partial<CarrierOrder> = {}): CarrierOrder => ({
  id: "o" + no, order_no: no, customer_name: "زبون " + no, status: "delivered", stage: "delivered_by_carrier", state: "due",
  waybill_no: "WB-" + no, company_id: "c1", company_name: "الشركة السريعة", total: 10000, items_total: 9000, owed_amount: 9000,
  cod_amount: 10000, expected_fee: 500, created_at: "2026-12-01T08:00:00Z", overdue: false, ...extra,
});
const company = (id: string, due = 0) => ({
  id, name: "شركة " + id, active: true, remit_days: 7,
  due: { count: due, total: due * 10000, fees: due * 500, net: due * 9500, overdue: 0 },
  in_flight: { count: 1, total: 10000 }, received: { count: 0, total: 0, last_on: null },
});
const overview = (companies = [company("c1", 2)]): CarrierOverview => ({
  currency: "ل.س", as_of: "2026-12-05T08:00:00Z", owed_to_company: 18000, companies,
  totals: { due: { count: 2, total: 20000, fees: 1000, net: 19000, overdue: 0 }, in_flight: { count: 1, total: 10000 }, received: { count: 0, total: 0 } },
});

test("carrier accounts: the overview is taken only in the contract's shape", () => {
  assert.ok(validCarrierOverview(overview()));
  const paid = overview();
  paid.totals.received = { count: 5, total: 47500, payments: 2 };
  assert.equal(validCarrierOverview(paid)?.totals.received.payments, 2, "received: the paid orders, and the payments that carried them");
  assert.equal(validCarrierOverview(null), undefined);
  assert.equal(validCarrierOverview([]), undefined);
  assert.equal(validCarrierOverview({ ...overview(), owed_to_company: "1" }), undefined);
  assert.equal(validCarrierOverview({ ...overview(), totals: { due: { count: 1 } } }), undefined, "a missing total is unknown, never zero");
  assert.equal(validCarrierOverview({ ...overview(), companies: [{ id: "c1" }] }), undefined);
  assert.ok(validCarrierOrders({ total: 0, offset: 0, rows: [] }));
  assert.equal(validCarrierOrders({ rows: [] }), undefined);
});

test("carrier accounts: tabs and states read in the captain's words", () => {
  assert.deepEqual(carrierTabs.map((t) => t.key), ["due", "in_flight", "received", "payments"]);
  assert.equal(carrierStateLook("due").label, "غير مقبوض");
  assert.equal(carrierStateLook("received").label, "مقبوض");
  assert.equal(carrierStateLook("received").tone, "success");
  assert.equal(carrierStateLook("in_flight").label, "لم يصل بعد");
  assert.equal(carrierStateLook("prepaid").label, "مدفوع مسبقاً");
  assert.deepEqual(carrierStateLook("returning"), { label: "في طريق الرجوع", tone: "neutral", icon: "undo" }, "a parcel on its way back is neither due nor in flight");
  assert.equal(carrierStateLook("later_state").label, "later_state", "an unknown state is never shown as a known one");
});

test("carrier accounts: «حسابي» splits the balance only for a shipping captain or one still holding shipping money", () => {
  assert.equal(balanceSplit({ balance: 100 }), null, "an older server sends no scopes");
  assert.equal(balanceSplit({ balance: 100, scopes: { delivery: 100, shipping: 0, shipping_officer: false } }), null);
  assert.deepEqual(balanceSplit({ balance: 100, scopes: { delivery: 100, shipping: 0, shipping_officer: true } }), { delivery: 100, shipping: 0, officer: true });
  assert.deepEqual(balanceSplit({ balance: 130, scopes: { delivery: 100, shipping: 30, shipping_officer: false } }), { delivery: 100, shipping: 30, officer: false });
});

test("carrier accounts: a payment draft adds up the orders, the company's fees and the difference", () => {
  const lines = [{ order: order(1), feeText: "" }, { order: order(2, { cod_amount: 20000 }), feeText: "٧٥٠" }];
  assert.equal(lineFee(lines[0]), 500, "an empty fee is the company's usual fee");
  assert.equal(lineFee(lines[1]), 750, "Arabic digits are read");
  const c = checkDraft({ company: "c1", receivedText: "28000", receivedOn: "2026-12-05", lines, note: "", today: "2026-12-05" });
  assert.equal(c.ok, true);
  assert.deepEqual([c.gross, c.fees, c.net, c.received, c.difference], [30000, 1250, 28750, 28000, -750]);
  assert.deepEqual(draftItems(lines), [{ order_id: "o1" }, { order_id: "o2", fee: 750 }], "an empty fee is left to the server's tariff");
  const ls = carrierAmount(false, "ل.س");
  assert.equal(differenceWords(-750, ls), "أقل من الصافي بـ 750 ل.س");
  assert.equal(differenceWords(0, ls), "مطابق لصافي الطلبات");
  assert.equal(differenceWords(20.5, ls), "أكثر من الصافي بـ 20.5 ل.س");
});

test("carrier accounts: a payment draft names every problem before it is sent", () => {
  const empty = checkDraft({ company: null, receivedText: "", receivedOn: "2026-12-06", lines: [], note: "", today: "2026-12-05" });
  assert.equal(empty.ok, false);
  assert.equal(empty.errors.company, "اختر شركة الشحن");
  assert.equal(empty.errors.orders, "اختر الطلبات التي تشملها الدفعة");
  assert.equal(empty.errors.amount, "اكتب المبلغ الذي قبضته");
  assert.equal(empty.errors.date, "تاريخ القبض لا يكون بعد اليوم");
  assert.equal(empty.difference, null);
  const bad = checkDraft({ company: "c1", receivedText: "abc", receivedOn: "2026-12-05", lines: [{ order: order(1), feeText: "20000" }, { order: order(2), feeText: "x" }], note: "", today: "2026-12-05" });
  assert.equal(bad.errors.amount, "اكتب المبلغ بالأرقام");
  assert.equal(bad.feeErrors.o1, "الرسوم أكبر من مبلغ الطلب");
  assert.equal(bad.feeErrors.o2, "رسوم غير صالحة");
  assert.equal(bad.errors.fee, "صحّح رسوم الطلبات المعلّمة");
  assert.equal(checkDraft({ company: "c1", receivedText: "1", receivedOn: "2026-12-05", lines: [{ order: order(1), feeText: "" }], note: "x".repeat(501), today: "2026-12-05" }).errors.note, "الملاحظة حتى 500 حرف");
});

test("carrier accounts: a hidden balance hides every amount, the difference in words included", () => {
  const hidden = carrierAmount(true, "ل.س");
  assert.equal(hidden(18000), "••••");
  assert.equal(differenceWords(-750, hidden), "أقل من الصافي بـ ••••");
  assert.equal(differenceWords(20.5, hidden), "أكثر من الصافي بـ ••••");
  assert.equal(differenceWords(0, hidden), "مطابق لصافي الطلبات");
  assert.equal(carrierAmount(false, "ل.س")(1250000), money(1250000, "ل.س"));
  assert.equal(carrierAmount(false, "")(750), "750", "no currency: the number alone");
});

test("carrier accounts: the day of receipt is a real calendar day, and never after today", () => {
  const draft = (receivedOn: string) => checkDraft({ company: "c1", receivedText: "9500", receivedOn, lines: [{ order: order(1), feeText: "" }], note: "", today: "2026-12-05" });
  assert.equal(draft("2026-12-05").ok, true);
  assert.equal(draft("2026-12-05").receivedOn, "2026-12-05");
  assert.equal(draft("2024-02-29").ok, true, "a leap day");
  assert.equal(draft("٢٠٢٦-١٢-٠٤").receivedOn, "2026-12-04", "Arabic digits are read and sent in ASCII");
  for (const bad of ["2026-02-30", "2025-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-1-5", "2026/12/05", "05-12-2026", "", "اليوم"]) {
    const c = draft(bad);
    assert.equal(c.errors.date, "اكتب تاريخاً صحيحاً", bad || "(empty)");
    assert.equal(c.receivedOn, null, bad || "(empty)");
    assert.equal(c.ok, false);
  }
  assert.equal(draft("2026-12-06").errors.date, "تاريخ القبض لا يكون بعد اليوم", "a real day after today");
  assert.equal(calendarDay(" 2026-12-05 "), "2026-12-05");
  assert.equal(calendarDay("2026-02-28"), "2026-02-28");
  assert.equal(calendarDay("2026-02-29"), null);
});

test("carrier accounts: the payments come 50 a page, with «عرض المزيد» while more may follow", () => {
  const pay = (no: number) => ({ id: "p" + no, payment_no: no }) as CarrierPayment;
  const full = Array.from({ length: carrierPaymentPageSize }, (_, i) => pay(i + 1));
  assert.equal(carrierPaymentPageSize, 50, "the server's page (limit 50)");
  assert.deepEqual(validCarrierPayments({ rows: [] }), { total: null, rows: [] }, "a server without a count: unknown, never zero");
  assert.deepEqual(validCarrierPayments({ total: 7, rows: [pay(1)] }), { total: 7, rows: [pay(1)] });
  assert.equal(validCarrierPayments(null), undefined);
  assert.equal(validCarrierPayments([]), undefined);
  assert.equal(validCarrierPayments({ total: 3 }), undefined);
  assert.equal(morePayments(50, { total: null, rows: full }), true, "a full page may have more after it");
  assert.equal(morePayments(62, { total: null, rows: full.slice(0, 12) }), false, "a short page is the last");
  assert.equal(morePayments(50, { total: 120, rows: full }), true, "by the server's count");
  assert.equal(morePayments(120, { total: 120, rows: full.slice(0, 20) }), false);
  assert.equal(morePayments(50, { total: 50, rows: full }), false, "a full last page when the server counts");
  assert.deepEqual(appendById([pay(1), pay(2)], [pay(2), pay(3)]).map((p) => p.payment_no), [1, 2, 3], "a row shown before is not shown twice");
});

test("carrier accounts: a second void of the same payment is the payment voided", () => {
  assert.equal(alreadyVoided("الدفعة أُلغيت من قبل"), true, "an older server's refusal after a lost reply");
  assert.equal(alreadyVoided("الدفعة ألغيت من قبل"), true, "written without the short vowel");
  assert.equal(alreadyVoided("اكتب سبب إلغاء الدفعة"), false);
  assert.equal(alreadyVoided("الدفعة غير موجودة"), false);
  assert.equal(alreadyVoided(""), false);
});

test("carrier accounts: only unpaid delivered orders of the chosen company go into a payment", () => {
  const rows = [order(1), order(2, { state: "received" }), order(3, { company_id: "c2" }), order(4, { state: "in_flight" })];
  assert.deepEqual(payable(rows, "c1").map((r) => r.order_no), [1]);
  assert.deepEqual(payable(rows, null).map((r) => r.order_no), [1, 3]);
  assert.equal(defaultCompany(overview([company("c1"), company("c2", 3)])), "c2");
  assert.equal(defaultCompany(overview([company("c1")])), "c1", "the only company");
  assert.equal(defaultCompany(overview([company("c1"), company("c2")])), null);
  assert.equal(defaultCompany(null), null);
});

test("carrier accounts: search and counts", () => {
  assert.equal(carrierSearch("  #١٢٣  "), "#123");
  assert.equal(carrierSearch("محمد   علي"), "محمد علي");
  // The text is kept as typed (digits in ASCII, spaces collapsed): a waybill with a dash or a space is found as it is.
  assert.equal(carrierSearch("100-2345"), "100-2345");
  assert.equal(carrierSearch(" ٠٩٣٣  ١٢٣ ٤٥٦ "), "0933 123 456");
  assert.equal(carrierSearch("+963 933-123-456"), "+963 933-123-456");
  assert.equal(carrierSearch("1205"), "1205");
  assert.equal(carrierSearch("# 123"), "# 123");
  assert.equal(carrierSearch("ZJ-0031"), "ZJ-0031", "a waybill keeps its dash");
  assert.equal(carrierSearch("WB 5001"), "WB 5001", "a waybill with a letter keeps its space");
  assert.equal(carrierSearch("x".repeat(80)).length, 60);
  assert.equal(paymentsWord(0), "لا دفعات");
  assert.equal(paymentsWord(1), "دفعة واحدة");
  assert.equal(paymentsWord(2), "دفعتان");
  assert.equal(paymentsWord(3), "3 دفعات");
  assert.equal(paymentsWord(11), "11 دفعة");
  assert.equal(ordersWord(0), "لا طلبات");
  assert.equal(ordersWord(1), "طلب واحد");
  assert.equal(ordersWord(2), "طلبان");
  assert.equal(ordersWord(5), "5 طلبات");
  assert.equal(ordersWord(12), "12 طلباً");
});

// captain_carrier_orders (20261205150000) matches one search text: the order number (a leading # dropped), or the text
// inside the waybill, the customer's name or the phone as stored (lower case). The same rule, to check what the app sends.
const serverMatches = (o: CarrierOrder, search: string) => {
  const q = search.trim().toLowerCase(), qn = q.replace(/^#+/, "");
  return q === "" || String(o.order_no) === qn || (o.waybill_no ?? "").toLowerCase().includes(q)
    || o.customer_name.toLowerCase().includes(q) || (o.customer_phone ?? "").includes(q);
};
const found = (o: CarrierOrder, typed: string) => carrierSearchTerms(typed).some((t) => serverMatches(o, t));

test("carrier accounts: the search is sent as typed, and a phone also in the form phones are kept", () => {
  // A phone in groups, with dashes, or in the international form also goes in the stored form: digits, a leading 0.
  assert.deepEqual(carrierSearchTerms("0933 123 456"), ["0933 123 456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms(" ٠٩٣٣ ١٢٣ ٤٥٦ "), ["0933 123 456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("0933-123-456"), ["0933-123-456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("+963 933-123-456"), ["+963 933-123-456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("+963933123456"), ["+963933123456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("00963 933 123 456"), ["00963 933 123 456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("963933123456"), ["963933123456", "0933123456"]);
  assert.deepEqual(carrierSearchTerms("(0933) 123.456"), ["(0933) 123.456", "0933123456"]);
  // Already in the stored form, or a part of it: one text.
  assert.deepEqual(carrierSearchTerms("0933123456"), ["0933123456"]);
  assert.deepEqual(carrierSearchTerms("933123456"), ["933123456"]);
  assert.deepEqual(carrierSearchTerms("1205"), ["1205"]);
  // A waybill of digits with a dash or a space is sent as typed first; its digits only add a phone that may match.
  assert.deepEqual(carrierSearchTerms("100-2345"), ["100-2345", "1002345"]);
  assert.deepEqual(carrierSearchTerms("123 456 789"), ["123 456 789", "123456789"]);
  // Anything with a letter or a # is not a phone.
  assert.deepEqual(carrierSearchTerms("ZJ-0031"), ["ZJ-0031"]);
  assert.deepEqual(carrierSearchTerms("#123"), ["#123"]);
  assert.deepEqual(carrierSearchTerms("# 123"), ["# 123"]);
  assert.deepEqual(carrierSearchTerms("محمد   علي"), ["محمد علي"]);
  // Too few digits to be a phone (a prefix being typed): never a text that matches nearly every order.
  assert.deepEqual(carrierSearchTerms("+963"), ["+963"]);
  assert.deepEqual(carrierSearchTerms("+963 9"), ["+963 9"]);
  assert.deepEqual(carrierSearchTerms("12-3"), ["12-3"]);
  assert.deepEqual(carrierSearchTerms("-"), ["-"]);
  assert.deepEqual(carrierSearchTerms("   "), []);
});

test("carrier accounts: a phone in any form finds its order, and a waybill or an order number is still found as typed", () => {
  const phoneOrder = order(1, { customer_phone: "0933111111", waybill_no: "ZJ-0031" });
  const dashed = order(2, { customer_phone: "0944222222", waybill_no: "100-2345" });
  const spaced = order(3, { customer_phone: "0955333333", waybill_no: "123 456 789" });
  for (const typed of ["0933111111", "0933 111 111", "0933-111-111", "+963 933-111-111", "+963933111111", "00963933111111", "963933111111", "933 111 111", "٠٩٣٣ ١١١ ١١١"])
    assert.ok(found(phoneOrder, typed), `the phone typed as «${typed}»`);
  assert.ok(found(phoneOrder, "ZJ-0031") && found(phoneOrder, "zj-0031"), "a waybill with a letter");
  assert.ok(found(phoneOrder, "#1") && found(phoneOrder, "1"), "the order number");
  assert.ok(found(dashed, "100-2345"), "a waybill of digits with a dash, as typed");
  assert.ok(found(dashed, "2345"), "a part of it");
  assert.ok(found(spaced, "123 456 789"), "a waybill of digits with spaces, as typed");
  assert.ok(!found(dashed, "+963 933-111-111"), "another customer's phone finds nothing here");
  assert.ok(!found(phoneOrder, "100-2345"));
});

test("carrier accounts: the pages of a search sent in two forms read as one list", () => {
  const page = (total: number, rows: CarrierOrder[], offset = 0): CarrierOrderPage => ({ total, offset, rows });
  const at = (no: number, day: number) => order(no, { delivered_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z` });
  // One list (a tab, or a search in one form): the server's pages one under the other, in its order.
  assert.deepEqual(carrierReads([""], null), [{ term: "", offset: 0 }]);
  let one = mergeCarrierPages(null, [{ term: "", offset: 0, page: page(3, [at(9, 5), at(8, 4)]) }]);
  assert.deepEqual(one.rows.map((r) => r.order_no), [9, 8]);
  assert.equal(one.total, 3);
  assert.deepEqual(carrierReads([""], one), [{ term: "", offset: 2 }]);
  // The list moved between pages: an order already shown is not shown twice, and the count is never below the list.
  one = mergeCarrierPages(one, [{ term: "", offset: 2, page: page(3, [at(8, 4), at(7, 3)], 2) }]);
  assert.deepEqual(one.rows.map((r) => r.order_no), [9, 8, 7]);
  assert.equal(one.total, 3);
  assert.deepEqual(carrierReads([""], one), []);

  // Two forms: both first pages read together, merged newest first; an order both forms found shows once.
  const terms = ["0933 111 111", "0933111111"];
  assert.deepEqual(carrierReads(terms, null), [{ term: terms[0], offset: 0 }, { term: terms[1], offset: 0 }]);
  let two = mergeCarrierPages(null, [
    { term: terms[0], offset: 0, page: page(2, [at(5, 9), at(3, 2)]) },
    { term: terms[1], offset: 0, page: page(32, [at(6, 10), at(5, 9), at(4, 8)]) },
  ]);
  assert.deepEqual(two.rows.map((r) => r.order_no), [6, 5, 4, 3]);
  // 2 + 32 counted, one of them twice: at most 33, and «عرض المزيد» reads only the form that has more.
  assert.equal(two.total, 33);
  assert.deepEqual(carrierReads(terms, two), [{ term: terms[1], offset: 3 }]);
  two = mergeCarrierPages(two, [{ term: terms[1], offset: 3, page: page(32, Array.from({ length: 29 }, (_, i) => at(100 + i, 1)), 3) }]);
  assert.equal(two.rows.length, 33);
  assert.equal(two.total, 33, "every form read to its end: the count is exact");
  assert.deepEqual(carrierReads(terms, two), []);
  // A form that finds nothing leaves the other's count as it is.
  const none = mergeCarrierPages(null, [{ term: "100-2345", offset: 0, page: page(1, [at(2, 3)]) }, { term: "1002345", offset: 0, page: page(0, []) }]);
  assert.deepEqual([none.rows.length, none.total], [1, 1]);
});
