// Statements as files: an Arabic RTL HTML page printed to PDF (repeated table headers, page numbers), and a real
// .xlsx workbook written without a library (stored ZIP, inline strings, right-to-left sheet). Both carry the same rows
// and totals as the screen.
import { ledgerRef, type StatementDoc } from "../domain/operations34.ts";
import type { CarrierStatementDoc } from "../domain/carrier-accounts.ts";

const kindNames: Record<StatementDoc["kind"], string> = { all: "كشف حساب شامل", pickups: "كشف طلبات القبض", payments: "كشف التسديدات للإدارة", wages: "كشف الأجور" };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const figure = (n: unknown) => (n === null || n === undefined || n === "" ? "" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }));
const num = figure;
function stamp(at: string) {
  const d = new Date(new Date(at).getTime() + 3 * 3600_000);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
export function statementName(doc: StatementDoc, ext: "pdf" | "xlsx") {
  return `NatureCare-${doc.reference}-${doc.from}_${doc.to}.${ext}`;
}

export function statementHtml(doc: StatementDoc, fontCss = "") {
  const wages = doc.kind === "wages";
  const head = wages
    ? "<tr><th>#</th><th>الوقت</th><th>النوع</th><th>المرجع</th><th>الطرف</th><th>المبلغ</th></tr>"
    : "<tr><th>#</th><th>الوقت</th><th>النوع</th><th>المرجع</th><th>الطرف</th><th>المبلغ</th><th>قبل</th><th>بعد</th></tr>";
  const rows = doc.rows.map((r, i) => {
    const ref = ledgerRef(r) || (r.seq ? "حركة #" + r.seq : "");
    const amount = `<td class="n ${Number(r.amount) < 0 ? "out" : "in"}">${Number(r.amount) > 0 && !wages ? "+" : ""}${num(r.amount)}</td>`;
    return `<tr><td class="n">${i + 1}</td><td class="n">${esc(stamp(r.at))}</td><td>${esc(r.title)}</td><td>${esc(ref)}</td><td>${esc(r.party || "")}</td>${amount}${wages ? "" : `<td class="n">${num(r.before)}</td><td class="n">${num(r.after)}</td>`}</tr>`;
  }).join("");
  const totals = wages
    ? `<div class="tot"><span>إجمالي الأجور</span><b>${num(doc.total_in)} ${esc(doc.currency)}</b></div>`
    : `<div class="tot"><span>الرصيد الافتتاحي</span><b>${num(doc.opening)}</b></div><div class="tot"><span>مجموع الزيادات</span><b class="in">+${num(doc.total_in)}</b></div>
       <div class="tot"><span>مجموع النقص</span><b class="out">−${num(doc.total_out)}</b></div><div class="tot"><span>الرصيد الختامي</span><b>${num(doc.closing)} ${esc(doc.currency)}</b></div>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${fontCss}
@page { size: A4; margin: 14mm 12mm 16mm; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 9pt; color: #64748b; } }
body { font-family: NCArabic, "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #1f2d27; font-size: 10pt; direction: rtl; }
header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #173f36; padding-bottom: 8px; margin-bottom: 10px; }
h1 { font-size: 16pt; margin: 0; color: #173f36; } .brand { font-weight: 700; color: #173f36; font-size: 13pt; }
.meta { color: #475569; font-size: 9pt; line-height: 1.7; }
.totals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0 12px; }
.tot { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; } .tot span { display: block; color: #64748b; font-size: 8.5pt; } .tot b { font-size: 11pt; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { page-break-inside: avoid; }
th { background: #173f36; color: #fff; font-weight: 700; padding: 5px 4px; font-size: 9pt; text-align: right; }
td { border-bottom: 1px solid #e2e8f0; padding: 4px; vertical-align: top; } tr:nth-child(even) td { background: #f8fafc; }
.n { direction: ltr; text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; } .in { color: #166534; } .out { color: #b91c1c; }
footer { margin-top: 10px; color: #64748b; font-size: 8.5pt; }
</style></head><body>
<header><div><div class="brand">NatureCare</div><h1>${esc(kindNames[doc.kind])}</h1></div>
<div class="meta">الكابتن: <b>${esc(doc.captain)}</b> (${esc(doc.captain_code)})<br>الفترة: <span class="n">${esc(doc.from)} ← ${esc(doc.to)}</span><br>
العملة: ${esc(doc.currency)} · صدر: <span class="n">${esc(stamp(doc.issued_at))}</span><br>مرجع الإصدار: <b class="n">${esc(doc.reference)}</b></div></header>
<div class="totals">${totals}</div>
<table><thead>${head}</thead><tbody>${rows || `<tr><td colspan="8">لا حركات في هذه الفترة</td></tr>`}</tbody></table>
<footer>${doc.rows.length} حركة · الأوقات بتوقيت دمشق · يطابق هذا الكشف ما في التطبيق ولوحة الإدارة عند الإصدار.</footer>
</body></html>`;
}

// ───────── Minimal XLSX (stored ZIP) ─────────
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function utf8(s: string) { return new TextEncoder().encode(s); }
function zip(files: [string, string][]) {
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = utf8(text), n = utf8(name), crc = crc32(data);
    const local = new Uint8Array(30 + n.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, n.length, true);
    local.set(n, 30);
    const cen = new Uint8Array(46 + n.length), cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true); cen.set(n, 46);
    parts.push(local, data); central.push(cen);
    offset += local.length + data.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0; for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
const xesc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
function col(i: number) { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function cell(ref: string, v: unknown, style = 0) {
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${style ? ` s="${style}"` : ""}><v>${v}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${xesc(String(v ?? ""))}</t></is></c>`;
}
interface Sheet { name: string; rows: unknown[][]; header: number; widths: number[] }
/** A workbook of right-to-left sheets, each with its header row bold, frozen and repeated on every printed page. */
function workbook(sheets: Sheet[]): Uint8Array {
  const n = sheets.length;
  const sheetXml = (sh: Sheet) => {
    const xmlRows = sh.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(col(c) + (r + 1), v, r + 1 === sh.header || r === 0 ? 1 : 0)).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${sh.header}" topLeftCell="A${sh.header + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${xmlRows}</sheetData></worksheet>`;
  };
  const ids = sheets.map((_, i) => i + 1);
  const files: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ids.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sh, i) => `<sheet name="${xesc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${sheets.map((sh, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xesc(sh.name)}'!$${sh.header}:$${sh.header}</definedName>`).join("")}</definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ids.map((i) => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((sh, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh)]),
  ];
  return zip(files);
}
export function statementXlsx(doc: StatementDoc): Uint8Array {
  const wages = doc.kind === "wages";
  const rows: unknown[][] = [
    ["NatureCare", kindNames[doc.kind]],
    ["الكابتن", doc.captain, "المعرّف", doc.captain_code],
    ["الفترة", `${doc.from} ← ${doc.to}`, "العملة", doc.currency],
    ["مرجع الإصدار", doc.reference, "تاريخ الإصدار", stamp(doc.issued_at)],
    wages ? ["إجمالي الأجور", Number(doc.total_in)] : ["الرصيد الافتتاحي", Number(doc.opening), "مجموع الزيادات", Number(doc.total_in), "مجموع النقص", Number(doc.total_out), "الرصيد الختامي", Number(doc.closing)],
    [],
    wages ? ["#", "الوقت", "النوع", "المرجع", "الطرف", "المبلغ"] : ["#", "الوقت", "النوع", "المرجع", "الطرف", "المبلغ", "الرصيد قبل", "الرصيد بعد"],
    ...doc.rows.map((r, i) => {
      const ref = ledgerRef(r) || (r.seq ? "حركة #" + r.seq : "");
      const base = [i + 1, stamp(r.at), r.title, ref, r.party || "", Number(r.amount)];
      return wages ? base : [...base, Number(r.before), Number(r.after)];
    }),
  ];
  return workbook([{ name: "الكشف", rows, header: 7, widths: [6, 18, 16, 14, 24, 14, 14, 14].slice(0, wages ? 6 : 8) }]);
}

// ───────── The statement of a shipping company («الشحن والتسوية») ─────────
export function carrierStatementName(doc: CarrierStatementDoc, ext: "pdf" | "xlsx") {
  return `NatureCare-${doc.reference}.${ext}`;
}
const blank = (n: number | null) => (n === null ? "" : n);
const DOTS = "•••••";
export function carrierStatementHtml(doc: CarrierStatementDoc, fontCss = "") {
  const num = (n: unknown) => (doc.masked ? DOTS : figure(n));
  const totals = doc.totals.map((t) => `<div class="tot"><span>${esc(t.label)}${t.count !== undefined ? ` · ${t.count}` : ""}</span><b>${num(t.amount)}</b></div>`).join("");
  const orders = doc.orders.map((r, i) => `<tr class="o"><td class="n">${i + 1}</td><td class="n">#${r.order_no}</td><td>${esc(r.customer)}</td><td class="n">${esc(r.waybill)}</td><td>${esc(r.state)}</td>`
    + `<td class="n">${esc(r.handed)}</td><td class="n">${esc(r.delivered)}</td><td class="n">${num(r.amount)}</td><td class="n">${num(r.fee)}</td><td class="n">${num(r.net)}</td><td>${esc(r.payment)}</td><td>${esc(r.note)}</td></tr>`).join("");
  const payments = doc.payments.map((p) => `<tr class="p"><td class="n">#${p.payment_no}</td><td class="n">${esc(p.received_on)}</td><td class="n">${p.orders}</td><td class="n">${num(p.gross)}</td>`
    + `<td class="n">${num(p.fees)}</td><td class="n">${num(p.expected)}</td><td class="n">${num(p.received)}</td><td class="n ${doc.masked ? "" : p.difference < 0 ? "out" : p.difference > 0 ? "in" : ""}">${num(p.difference)}</td><td>${esc(p.state)}</td><td>${esc(p.note)}</td></tr>`).join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${fontCss}
@page { size: A4 landscape; margin: 12mm 10mm 14mm; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 9pt; color: #64748b; } }
body { font-family: NCArabic, "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #1f2d27; font-size: 9.5pt; direction: rtl; }
header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #173f36; padding-bottom: 8px; margin-bottom: 10px; }
h1 { font-size: 16pt; margin: 0; color: #173f36; } h2 { font-size: 12pt; color: #173f36; margin: 14px 0 6px; } .brand { font-weight: 700; color: #173f36; font-size: 13pt; }
.meta { color: #475569; font-size: 9pt; line-height: 1.7; }
.totals { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin: 8px 0 12px; }
.tot { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; } .tot span { display: block; color: #64748b; font-size: 8.5pt; } .tot b { font-size: 11pt; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { page-break-inside: avoid; }
th { background: #173f36; color: #fff; font-weight: 700; padding: 5px 4px; font-size: 8.5pt; text-align: right; }
td { border-bottom: 1px solid #e2e8f0; padding: 4px; vertical-align: top; } tr:nth-child(even) td { background: #f8fafc; }
.n { direction: ltr; text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; } .in { color: #166534; } .out { color: #b91c1c; }
footer { margin-top: 10px; color: #64748b; font-size: 8.5pt; }
</style></head><body>
<header><div><div class="brand">NatureCare</div><h1>كشف شركة الشحن: ${esc(doc.title)}</h1></div>
<div class="meta">الكابتن: <b>${esc(doc.captain)}</b><br>العملة: ${esc(doc.currency)} · صدر: <span class="n">${esc(stamp(doc.issued_at))}</span><br>مرجع الإصدار: <b class="n">${esc(doc.reference)}</b></div></header>
<div class="totals">${totals}</div>
<h2>الطرود (${doc.orders.length})</h2>
<table><thead><tr><th>#</th><th>الطلب</th><th>الزبون</th><th>البوليصة</th><th>الحالة</th><th>سُلّم للشركة</th><th>سلّمته للزبون</th><th>تحصّله الشركة</th><th>الرسوم</th><th>الصافي</th><th>الدفعة</th><th>ملاحظة</th></tr></thead>
<tbody>${orders || `<tr><td colspan="12">لا طرود</td></tr>`}</tbody></table>
<h2>الدفعات المقبوضة (${doc.payments.length})</h2>
<table><thead><tr><th>الدفعة</th><th>تاريخ القبض</th><th>الطلبات</th><th>مجموع الطلبات</th><th>رسوم الشركة</th><th>الصافي المتوقع</th><th>المقبوض</th><th>الفرق</th><th>الحالة</th><th>ملاحظة</th></tr></thead>
<tbody>${payments || `<tr><td colspan="10">لا دفعات</td></tr>`}</tbody></table>
<footer>الرسوم المعروضة للطرود غير المقبوضة هي رسوم الشركة المتوقعة من شرائحها · التواريخ بتوقيت دمشق · ما تقبضه من الشركة بينك وبينها.</footer>
</body></html>`;
}
export function carrierStatementXlsx(doc: CarrierStatementDoc): Uint8Array {
  const sum = (n: number | null) => (doc.masked ? DOTS : blank(n));
  const head: unknown[][] = [
    ["NatureCare", "كشف شركة الشحن", doc.title],
    ["الكابتن", doc.captain, "العملة", doc.currency],
    ["مرجع الإصدار", doc.reference, "تاريخ الإصدار", stamp(doc.issued_at)],
    doc.totals.flatMap((t) => [t.label, sum(Number(t.amount))]),
    [],
  ];
  const orders: unknown[][] = [...head, ["#", "الطلب", "الزبون", "البوليصة", "الحالة", "سُلّم للشركة", "سلّمته للزبون", "تحصّله الشركة", "الرسوم", "الصافي", "الدفعة", "ملاحظة"],
    ...doc.orders.map((r, i) => [i + 1, r.order_no, r.customer, r.waybill, r.state, r.handed, r.delivered, sum(r.amount), sum(r.fee), sum(r.net), r.payment, r.note])];
  const payments: unknown[][] = [...head, ["الدفعة", "تاريخ القبض", "الطلبات", "مجموع الطلبات", "رسوم الشركة", "الصافي المتوقع", "المقبوض", "الفرق", "الحالة", "ملاحظة"],
    ...doc.payments.map((p) => [p.payment_no, p.received_on, p.orders, sum(p.gross), sum(p.fees), sum(p.expected), sum(p.received), sum(p.difference), p.state, p.note])];
  return workbook([
    { name: "الطلبات", rows: orders, header: 6, widths: [6, 10, 22, 16, 16, 14, 14, 14, 12, 12, 18, 30] },
    { name: "الدفعات", rows: payments, header: 6, widths: [10, 14, 10, 16, 14, 16, 14, 12, 26, 30] },
  ]);
}
export function base64(bytes: Uint8Array) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += chars[a >> 2] + chars[((a & 3) << 4) | ((b ?? 0) >> 4)] + (b === undefined ? "=" : chars[((b & 15) << 2) | ((c ?? 0) >> 6)]) + (c === undefined ? "=" : chars[c & 63]);
  }
  return out;
}
