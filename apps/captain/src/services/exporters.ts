// Statements as files: an Arabic RTL HTML page printed to PDF (repeated table headers, page numbers), and a real
// .xlsx workbook written without a library (stored ZIP, inline strings, right-to-left sheet). Both carry the same rows
// and totals as the screen.
import type { StatementDoc } from "../domain/operations34";

const kindNames: Record<StatementDoc["kind"], string> = { all: "كشف حساب شامل", pickups: "كشف طلبات القبض", payments: "كشف التسديدات للإدارة", wages: "كشف الأجور" };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: unknown) => (n === null || n === undefined || n === "" ? "" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }));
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
    const ref = r.peer_reference || (r.order_no ? "طلب #" + r.order_no : r.request_no ? "قبض #" + r.request_no : r.seq ? "حركة #" + r.seq : "");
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
export function statementXlsx(doc: StatementDoc): Uint8Array {
  const wages = doc.kind === "wages";
  const sheet: unknown[][] = [
    ["NatureCare", kindNames[doc.kind]],
    ["الكابتن", doc.captain, "المعرّف", doc.captain_code],
    ["الفترة", `${doc.from} ← ${doc.to}`, "العملة", doc.currency],
    ["مرجع الإصدار", doc.reference, "تاريخ الإصدار", stamp(doc.issued_at)],
    wages ? ["إجمالي الأجور", Number(doc.total_in)] : ["الرصيد الافتتاحي", Number(doc.opening), "مجموع الزيادات", Number(doc.total_in), "مجموع النقص", Number(doc.total_out), "الرصيد الختامي", Number(doc.closing)],
    [],
    wages ? ["#", "الوقت", "النوع", "المرجع", "الطرف", "المبلغ"] : ["#", "الوقت", "النوع", "المرجع", "الطرف", "المبلغ", "الرصيد قبل", "الرصيد بعد"],
    ...doc.rows.map((r, i) => {
      const ref = r.peer_reference || (r.order_no ? "طلب #" + r.order_no : r.request_no ? "قبض #" + r.request_no : r.seq ? "حركة #" + r.seq : "");
      const base = [i + 1, stamp(r.at), r.title, ref, r.party || "", Number(r.amount)];
      return wages ? base : [...base, Number(r.before), Number(r.after)];
    }),
  ];
  const headerRow = 7;
  const xmlRows = sheet.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(col(c) + (r + 1), v, r + 1 === headerRow ? 1 : r === 0 ? 1 : 0)).join("")}</row>`).join("");
  const width = wages ? 6 : 8;
  const files: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="الكشف" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'الكشف'!$${headerRow}:$${headerRow}</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: width }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${[6, 18, 16, 14, 24, 14, 14, 14][i]}" customWidth="1"/>`).join("")}</cols><sheetData>${xmlRows}</sheetData></worksheet>`],
  ];
  return zip(files);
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
