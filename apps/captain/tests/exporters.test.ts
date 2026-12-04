import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { statementHtml, statementXlsx, base64, statementName } from "../src/services/exporters.ts";

const doc = {
  reference: "NC-ST-7", statement_no: 7, kind: "all" as const, captain: "سامي", captain_code: "abcd1234", from: "2026-12-01", to: "2026-12-02",
  currency: "ل.س", issued_at: "2026-12-02T10:00:00Z", opening: 500000, closing: 350000, total_in: 100000, total_out: 250000,
  rows: [
    { seq: 1, at: "2026-12-01T08:00:00Z", kind: "collection", title: "تحصيل طلب", amount: 100000, before: 500000, after: 600000, order_no: 42, party: "سارة & <أحمد>" },
    { seq: 2, at: "2026-12-01T09:00:00Z", kind: "pickup_payout", title: "صرف طلب قبض", amount: -50000, before: 600000, after: 550000, request_no: 4, party: "مسوّقة" },
    { seq: 3, at: "2026-12-01T10:00:00Z", kind: "admin_payment", title: "تسديد للإدارة", amount: -200000, before: 550000, after: 350000, party: "الإدارة" },
  ],
} as any;

test("the statement page is Arabic RTL with every row, totals, reference and repeated headers", () => {
  const html = statementHtml(doc);
  assert.ok(html.includes('dir="rtl"') && html.includes("thead { display: table-header-group; }"));
  assert.ok(html.includes("NC-ST-7") && html.includes("counter(page)"));
  assert.equal((html.match(/<tr><td class="n">/g) || []).length, 3);
  assert.ok(html.includes("سارة &amp; &lt;أحمد&gt;"), "text is escaped");
  assert.ok(html.includes("+100,000") && html.includes("350,000"));
  assert.equal(statementName(doc, "pdf"), "NatureCare-NC-ST-7-2026-12-01_2026-12-02.pdf");
});

test("the workbook is a valid xlsx with the same rows and an RTL sheet", () => {
  const bytes = statementXlsx(doc);
  const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
  writeFileSync(join(dir, "s.xlsx"), bytes);
  const list = execFileSync("unzip", ["-l", join(dir, "s.xlsx")]).toString();
  for (const f of ["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml"]) assert.ok(list.includes(f), f);
  execFileSync("unzip", ["-o", "-q", join(dir, "s.xlsx"), "-d", join(dir, "x")]);
  const sheet = readFileSync(join(dir, "x/xl/worksheets/sheet1.xml"), "utf8");
  assert.ok(sheet.includes('rightToLeft="1"'));
  assert.ok(sheet.includes("<v>-200000</v>") && sheet.includes("<v>350000</v>"));
  assert.ok(sheet.includes("سارة &amp; &lt;أحمد&gt;"));
  assert.equal(base64(new Uint8Array([77, 97, 110])), "TWFu");
  assert.equal(base64(new Uint8Array([77, 97])), "TWE=");
});

test("peer custody remains identifiable in PDF and Excel without changing the exact cents", () => {
  const transfer = { ...doc, rows: [{ ...doc.rows[0], kind: "peer_out", order_no: null, title: "عهدة محوّلة لكابتن", amount: -500.25,
    before: 1000000, after: 999499.75, peer_reference: "NC-CASH-81", peer_transfer_id: "peer-81", party: "نور" }] };
  const html = statementHtml(transfer);
  assert.ok(html.includes("NC-CASH-81") && html.includes("500.25") && html.includes("999,499.75"));
  const dir = mkdtempSync(join(tmpdir(), "peer-xlsx-"));
  const file = join(dir, "peer.xlsx"); writeFileSync(file, statementXlsx(transfer));
  const sheet = execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"], { encoding: "utf8" });
  assert.ok(sheet.includes("NC-CASH-81") && sheet.includes("<v>-500.25</v>") && sheet.includes("<v>999499.75</v>"));
});

test("a wallet deposit and its correction carry the deposit's number in both exports", () => {
  const invest = { ...doc, rows: [
    { seq: 4, at: "2026-12-02T08:00:00Z", kind: "invest_deposit", title: "استلام إيداع محفظة", amount: 200000, before: 350000, after: 550000, deposit_no: 31, party: "ريم العلي" },
    { seq: 5, at: "2026-12-02T09:00:00Z", kind: "invest_deposit_reversal", title: "تصحيح إيداع محفظة", amount: -200000, before: 550000, after: 350000, deposit_no: 31, party: "ريم العلي" },
    { seq: 6, at: "2026-12-02T10:00:00Z", kind: "collection_adjust", title: "تسوية", amount: -1000, before: 350000, after: 349000 },
  ] };
  const html = statementHtml(invest);
  assert.equal((html.match(/<td>إيداع #31<\/td>/g) || []).length, 2);
  assert.ok(html.includes("استلام إيداع محفظة") && html.includes("تصحيح إيداع محفظة"));
  assert.ok(html.includes('<td class="n in">+200,000</td>') && html.includes('<td class="n out">-200,000</td>'), "in adds, the correction subtracts");
  assert.ok(html.includes("<td>حركة #6</td>"), "a row without a reference keeps its entry number");
  const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
  writeFileSync(join(dir, "s.xlsx"), statementXlsx(invest));
  execFileSync("unzip", ["-o", "-q", join(dir, "s.xlsx"), "-d", join(dir, "x")]);
  const sheet = readFileSync(join(dir, "x/xl/worksheets/sheet1.xml"), "utf8");
  assert.equal((sheet.match(/إيداع #31/g) || []).length, 2);
  assert.ok(sheet.includes("<v>200000</v>") && sheet.includes("<v>-200000</v>"));
});
