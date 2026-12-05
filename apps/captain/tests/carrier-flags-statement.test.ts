// Parcels lost or disputed with a company (server: 20261205210000_carrier_order_flags), and the statement of a company
// as PDF and Excel from «الشحن والتسوية».
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  carrierStateLook, carrierStatement, carrierTabsFor, checkFlag, flagKinds, flaggable, validCarrierOverview,
  type CarrierOrder, type CarrierOverview, type CarrierPayment,
} from "../src/domain/carrier-accounts.ts";
import { carrierStatementHtml, carrierStatementName, carrierStatementXlsx } from "../src/services/exporters.ts";

const order = (o: Partial<CarrierOrder>): CarrierOrder => ({
  id: "o" + o.order_no, order_no: 1, customer_name: "سارة", status: "delivered", state: "due", company_id: "z", company_name: "زاجل",
  total: 100, items_total: 80, owed_amount: 80, cod_amount: 100, expected_fee: 5, created_at: "2026-12-01T08:00:00Z", overdue: false, ...o,
});
const counts = { count: 0, total: 0 };
const overview = (flagged?: unknown): CarrierOverview => ({
  currency: "ل.س", as_of: "2026-12-05T10:00:00Z", owed_to_company: 300,
  totals: { due: { ...counts, fees: 0, net: 0, overdue: 0 }, in_flight: counts, received: counts, ...(flagged ? { flagged } : {}) } as any,
  companies: [{ id: "z", name: "زاجل", active: true, remit_days: 5, due: { count: 2, total: 200, fees: 10, net: 190, overdue: 1 }, in_flight: { count: 1, total: 120 },
    received: { count: 1, total: 95, payments: 1 }, ...(flagged ? { flagged } : {}) }] as any,
});

test("a lost or disputed parcel has its own badge, never read as an ordinary one", () => {
  assert.deepEqual([carrierStateLook("lost").label, carrierStateLook("lost").tone], ["ضائع", "danger"]);
  assert.deepEqual([carrierStateLook("disputed").label, carrierStateLook("disputed").tone], ["متنازع عليه", "warning"]);
  assert.deepEqual(flagKinds.map((k) => k.key), ["lost", "disputed"]);
});

test("only a parcel the company holds or has not paid can be marked", () => {
  for (const s of ["due", "in_flight", "returning"]) assert.equal(flaggable(order({ state: s })), true, s);
  for (const s of ["received", "prepaid", "closed", "awaiting", "written_off", "settled_by_admin", "lost", "disputed"]) assert.equal(flaggable(order({ state: s })), false, s);
});

test("a mark needs its kind and what happened, in 300 letters at most", () => {
  assert.equal(checkFlag({ kind: null, note: "x" }), "اختر: ضائع أو متنازع عليه");
  assert.equal(checkFlag({ kind: "lost", note: "  " }), "اكتب ما حدث مع الطرد");
  assert.equal(checkFlag({ kind: "disputed", note: "ب".repeat(301) }), "الملاحظة حتى 300 حرف");
  assert.equal(checkFlag({ kind: "disputed", note: " تقول الشركة إن الزبون لم يدفع " }), null);
});

test("the «معلّمة» tab appears only while some parcel is marked, and the overview of an older server still reads", () => {
  assert.deepEqual(carrierTabsFor(null, "due").map((t) => t.key), ["due", "in_flight", "received", "payments"]);
  assert.deepEqual(carrierTabsFor({ count: 2, lost: 1, disputed: 1, total: 150 }, "due").map((t) => t.key), ["due", "in_flight", "flagged", "received", "payments"]);
  assert.deepEqual(carrierTabsFor({ count: 0, lost: 0, disputed: 0, total: 0 }, "flagged").map((t) => t.key), ["due", "in_flight", "flagged", "received", "payments"],
    "the tab he is on stays after its last mark is cleared");
  assert.ok(validCarrierOverview(overview()), "a server without marks");
  assert.ok(validCarrierOverview(overview({ count: 1, lost: 1, disputed: 0, total: 120 })));
  assert.equal(validCarrierOverview(overview({ count: "x" })), undefined, "a malformed count is unknown, never zero");
});

const payments: CarrierPayment[] = [
  { id: "p1", payment_no: 3, company_id: "z", company_name: "زاجل", received_on: "2026-12-04", received_amount: 95, gross_amount: 100, fees_total: 5,
    expected_net: 95, difference: 0, created_at: "2026-12-04T09:00:00Z", orders: 1 },
  { id: "p0", payment_no: 2, company_id: "z", company_name: "زاجل", received_on: "2026-12-03", received_amount: 40, gross_amount: 50, fees_total: 5,
    expected_net: 45, difference: -5, created_at: "2026-12-03T09:00:00Z", voided_at: "2026-12-03T10:00:00Z", void_reason: "سُجّلت مرتين", orders: 1 },
];
const orders = [
  order({ order_no: 11, state: "due", waybill_no: "ZJ-11", delivered_at: "2026-12-02T08:00:00Z", overdue: true }),
  order({ order_no: 12, state: "received", cod_amount: 100, payment: { id: "p1", payment_no: 3, received_on: "2026-12-04", fee: 5 } }),
  order({ order_no: 13, state: "lost", status: "in_delivery", cod_amount: 120, total: 120, flag: { id: "f", kind: "lost", note: "لا تجده الشركة", base_state: "in_flight", flagged_at: "2026-12-04T08:00:00Z" } }),
  order({ order_no: 14, state: "awaiting", status: "assigned" }),
  order({ order_no: 15, state: "closed", status: "cancelled" }),
  order({ order_no: 16, state: "closed", status: "returned", handed_at: "2026-12-01T09:00:00Z", cod_amount: 0 }),
];

test("the statement of a company: the parcels it has had, their state, fee and net, its payments and totals", () => {
  const doc = carrierStatement({ overview: overview(), company: "z", captain: "سامي", orders, payments, issuedAt: "2026-12-05T10:00:00Z" });
  assert.equal(doc.title, "زاجل");
  assert.deepEqual(doc.orders.map((r) => r.order_no), [11, 12, 13, 16], "a parcel never handed to the company is not in its statement");
  assert.deepEqual(doc.orders.map((r) => [r.state, r.fee, r.net]), [["غير مقبوض", 5, 95], ["مقبوض", 5, 95], ["ضائع", null, null], ["مُعاد أو ملغى", null, null]]);
  assert.equal(doc.orders[0].note, "متأخر عن مدة التحويل");
  assert.equal(doc.orders[1].payment, "#3 · 2026-12-04");
  assert.equal(doc.orders[2].note, "لا تجده الشركة");
  assert.deepEqual(doc.payments.map((p) => [p.payment_no, p.state]), [[3, "سارية"], [2, "ملغاة: سُجّلت مرتين"]]);
  assert.deepEqual(doc.totals.map((t) => t.label), ["لم تُقبض", "صافي متوقع", "لم تصل", "ضائعة أو متنازع عليها", "مقبوض من الشركة"]);
  assert.deepEqual(doc.totals.map((t) => t.amount), [200, 190, 120, 0, 95]);
  assert.match(doc.reference, /^NC-SH-20261205-1300$/);
  const all = carrierStatement({ overview: overview({ count: 1, lost: 1, disputed: 0, total: 120 }), company: null, captain: "سامي", orders, payments, issuedAt: "2026-12-05T10:00:00Z" });
  assert.equal(all.title, "كل شركات الشحن");
  assert.equal(all.totals[3].amount, 120);
});

test("the statement as an Arabic RTL page and as a workbook of two right-to-left sheets", () => {
  const doc = carrierStatement({ overview: overview(), company: "z", captain: "سامي & <ب>", orders, payments, issuedAt: "2026-12-05T10:00:00Z" });
  const html = carrierStatementHtml(doc);
  assert.ok(html.includes('dir="rtl"') && html.includes("thead { display: table-header-group; }") && html.includes("counter(page)"));
  assert.ok(html.includes("سامي &amp; &lt;ب&gt;"), "text is escaped");
  assert.equal((html.match(/<tr class="o">/g) || []).length, 4);
  assert.equal((html.match(/<tr class="p">/g) || []).length, 2);
  assert.equal(carrierStatementName(doc, "xlsx"), "NatureCare-NC-SH-20261205-1300.xlsx");
  const dir = mkdtempSync(join(tmpdir(), "carrier-"));
  writeFileSync(join(dir, "s.xlsx"), carrierStatementXlsx(doc));
  execFileSync("unzip", ["-o", "-q", join(dir, "s.xlsx"), "-d", join(dir, "x")]);
  const book = readFileSync(join(dir, "x/xl/workbook.xml"), "utf8");
  assert.ok(book.includes('name="الطلبات"') && book.includes('name="الدفعات"'));
  const s1 = readFileSync(join(dir, "x/xl/worksheets/sheet1.xml"), "utf8"), s2 = readFileSync(join(dir, "x/xl/worksheets/sheet2.xml"), "utf8");
  assert.ok(s1.includes('rightToLeft="1"') && s2.includes('rightToLeft="1"'));
  assert.ok(s1.includes("ZJ-11") && s1.includes("لا تجده الشركة") && s1.includes("<v>95</v>"));
  assert.ok(s2.includes("ملغاة: سُجّلت مرتين") && s2.includes("<v>-5</v>"));
  assert.ok(readFileSync(join(dir, "x/[Content_Types].xml"), "utf8").includes("/xl/worksheets/sheet2.xml"));
});
