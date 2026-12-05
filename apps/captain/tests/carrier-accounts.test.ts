// «الشحن والتسوية»: the captain's own accounts with the shipping companies (server section 6 of
// 20261205140000_shipping_captain_accounts). These rules read what the server sends and check what he types.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanceSplit, carrierSearch, carrierStateLook, carrierTabs, checkDraft, defaultCompany, differenceWords, draftItems, lineFee,
  ordersWord, payable, validCarrierOrders, validCarrierOverview,
  type CarrierOrder, type CarrierOverview,
} from "../src/domain/carrier-accounts.ts";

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
  assert.equal(differenceWords(-750), "أقل من الصافي بـ 750 ل.س");
  assert.equal(differenceWords(0), "مطابق لصافي الطلبات");
  assert.equal(differenceWords(20.5), "أكثر من الصافي بـ 20.5 ل.س");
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
  assert.equal(ordersWord(0), "لا طلبات");
  assert.equal(ordersWord(1), "طلب واحد");
  assert.equal(ordersWord(2), "طلبان");
  assert.equal(ordersWord(5), "5 طلبات");
  assert.equal(ordersWord(12), "12 طلباً");
});
