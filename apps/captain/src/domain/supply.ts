// Stock holds and supply requests (server: 20261202140000_order_stock_holds.sql). An app order whose lines the
// captain's warehouse cannot serve yet carries a hold; the captain asks the supply officer for what is missing (a
// recorded request plus a PDF he shares) or confirms availability once a transfer or an invoice settled his stock.
// Pure helpers here; screens in ../ui/StockHold.tsx and ../ui/Supply.tsx.

export interface HoldTransfer { id: string; transfer_no: number; dispatched_at: string | null; status: string; remaining: number | null }
export interface HoldLine {
  product_id: string; name: string; needed: number; short: number; state: "low" | "out";
  eta: string; eta_basis: "transit" | "lead"; incoming: number; since: string; transfer: HoldTransfer | null;
}
export interface StockHold { order_id: string; order_no: number; status: string; customer_name?: string; since: string; eta: string; lines: HoldLine[] }
export interface ConfirmResult { order_id: string; order_no: number; status: string; cleared: boolean; lines: HoldLine[] }
export interface SupplyRow {
  product_id: string; name: string; barcode?: string | null; on_hand: number; reserved: number; available: number;
  pending_qty: number; pending_orders: number; held_orders: number; short: number; state: "low" | "out"; urgent: boolean;
  incoming: number; transfer: (HoldTransfer & { reference?: string | null }) | null; eta: string | null; suggested: number;
}
export interface SupplyRequestSummary { id: string; request_no: number; status: "open" | "seen" | "fulfilled" | "cancelled"; created_at: string; items: number; urgent: number; admin_note?: string | null }
export interface SupplyReport {
  schema: 1; generated_at: string; captain: string; warehouse: string; low: number;
  counts: { out: number; low: number; urgent: number; held_orders: number };
  rows: SupplyRow[]; requests: SupplyRequestSummary[];
}
export interface SupplyRequestRecord {
  id: string; request_no: number; status: SupplyRequestSummary["status"]; created_at: string; note: string | null;
  captain_name: string; warehouse_name: string; urgent: number;
  items: { product_id: string; name: string; qty: number; available: number; pending_qty: number; pending_orders: number; held_orders: number; short: number; incoming: number; urgent: boolean }[];
}
export type SupplyFilter = "all" | "urgent" | "out" | "low";

export const holdTag = "بحاجة إجراء توفر";
export const requestStatus: Record<SupplyRequestSummary["status"], string> = {
  open: "أُرسل للإدارة", seen: "اطّلعت عليه الإدارة", fulfilled: "جُهّز", cancelled: "أُلغي",
};

const day = 86_400_000;
/** "اليوم" / "غداً" / "خلال 3 أيام" / the date, from Damascus time; a passed estimate says it is due now. */
export function etaLabel(eta: string | null | undefined, now = Date.now()) {
  const at = eta ? new Date(eta).getTime() : NaN;
  if (!Number.isFinite(at)) return "غير محدد";
  if (at <= now) return "متوقع الآن";
  const damascus = (t: number) => Math.floor((t + 3 * 3_600_000) / day);
  const days = damascus(at) - damascus(now);
  if (days <= 0) return "متوقع اليوم";
  if (days === 1) return "متوقع غداً";
  if (days === 2) return "متوقع خلال يومين";
  if (days <= 10) return `متوقع خلال ${days} أيام`;
  const d = new Date(at + 3 * 3_600_000);
  return `متوقع ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

/** One line for the card: «ينقص زيت ×1، ورد ×2». */
export function holdSummary(hold: Pick<StockHold, "lines">, max = 2) {
  const parts = hold.lines.slice(0, max).map((l) => `${l.name} ×${l.short}`);
  const more = hold.lines.length - max;
  return "ينقص " + parts.join("، ") + (more > 0 ? ` و${more} غيرها` : "");
}

/** What a line needs, in words: out of stock, or what is left after earlier orders. */
export function lineReason(l: HoldLine) {
  return l.state === "out"
    ? `نفد من مستودعك، يلزم ${l.short}`
    : `لا يكفي بعد الطلبات الأسبق، ينقص ${l.short} من ${l.needed}`;
}

export function holdsByOrder(holds: StockHold[] | undefined) {
  return new Map((holds || []).map((h) => [h.order_id, h]));
}

export function filterRows(rows: SupplyRow[], f: SupplyFilter) {
  return f === "all" ? rows : f === "urgent" ? rows.filter((r) => r.urgent) : rows.filter((r) => r.state === f);
}

/** The default selection and quantities: everything urgent or out, at the suggested quantity. */
export function initialPicks(rows: SupplyRow[]) {
  return Object.fromEntries(rows.filter((r) => r.urgent || r.state === "out").map((r) => [r.product_id, Math.max(1, r.suggested)]));
}

export function requestItems(picks: Record<string, number>) {
  return Object.entries(picks).filter(([, q]) => Number.isInteger(q) && q > 0).map(([product_id, qty]) => ({ product_id, qty }));
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function stamp(at: string) {
  const d = new Date(new Date(at).getTime() + 3 * 3_600_000);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** The request as an Arabic RTL A4 page: urgent rows highlighted and first, with waiting orders and pieces. */
export function supplyHtml(r: SupplyRequestRecord, report: Pick<SupplyReport, "low">) {
  const rows = [...r.items].sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.held_orders - a.held_orders || a.name.localeCompare(b.name, "ar"));
  const body = rows.map((x, i) => `<tr class="${x.urgent ? "urgent" : ""}"><td class="n">${i + 1}</td><td><b>${esc(x.name)}</b>${x.urgent ? ' <span class="tag">عاجل</span>' : ""}</td>
<td class="n">${x.available}</td><td class="n">${x.pending_orders}</td><td class="n">${x.pending_qty}</td><td class="n ${x.short ? "out" : ""}">${x.short}</td>
<td class="n">${x.incoming || "—"}</td><td class="n req">${x.qty}</td></tr>`).join("");
  const urgent = rows.filter((x) => x.urgent).length;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 14mm 12mm 16mm; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 9pt; color: #64748b; } }
body { font-family: NCArabic, "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #1f2d27; font-size: 10pt; direction: rtl; }
header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #173f36; padding-bottom: 8px; margin-bottom: 10px; }
h1 { font-size: 16pt; margin: 0; color: #173f36; } .brand { font-weight: 700; color: #173f36; font-size: 13pt; }
.meta { color: #475569; font-size: 9pt; line-height: 1.7; }
.alert { border: 1px solid #f2c48d; background: #fff6ea; color: #8a4b08; border-radius: 8px; padding: 6px 10px; margin: 6px 0 10px; font-weight: 700; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { page-break-inside: avoid; }
th { background: #173f36; color: #fff; font-weight: 700; padding: 5px 4px; font-size: 9pt; text-align: right; }
td { border-bottom: 1px solid #e2e8f0; padding: 5px 4px; vertical-align: top; }
tr.urgent td { background: #fff1f0; } tr.urgent td:first-child { border-right: 4px solid #b91c1c; }
.tag { display: inline-block; background: #b91c1c; color: #fff; border-radius: 9px; padding: 0 7px; font-size: 8pt; }
.n { direction: ltr; text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; } .out { color: #b91c1c; font-weight: 700; } .req { font-weight: 700; color: #173f36; }
footer { margin-top: 10px; color: #64748b; font-size: 8.5pt; }
</style></head><body>
<header><div><div class="brand">NatureCare</div><h1>طلب توريد #${r.request_no}</h1></div>
<div class="meta">الكابتن: <b>${esc(r.captain_name)}</b><br>المستودع: ${esc(r.warehouse_name)}<br>صدر: <span class="n">${esc(stamp(r.created_at))}</span></div></header>
${urgent ? `<div class="alert">${urgent} منتج عاجل: طلبات زبائن تنتظر توفره.</div>` : ""}
${r.note ? `<p>ملاحظة الكابتن: ${esc(r.note)}</p>` : ""}
<table><thead><tr><th>#</th><th>المنتج</th><th>المتاح</th><th>طلبات تنتظر</th><th>قطع تنتظر</th><th>الناقص</th><th>في الطريق</th><th>الكمية المطلوبة</th></tr></thead>
<tbody>${body}</tbody></table>
<footer>${rows.length} منتج · حد «منخفض» ${report.low} قطع · الأوقات بتوقيت دمشق · سُجل الطلب في لوحة الإدارة.</footer>
</body></html>`;
}

/** The same request as WhatsApp text, urgent lines first. */
export function supplyText(r: SupplyRequestRecord) {
  const rows = [...r.items].sort((a, b) => Number(b.urgent) - Number(a.urgent));
  return [`NatureCare · طلب توريد #${r.request_no}`, `${r.captain_name} · ${r.warehouse_name}`, "",
    ...rows.map((x) => `${x.urgent ? "عاجل · " : "- "}${x.name}: ${x.qty} قطعة${x.pending_orders ? ` (${x.pending_orders} طلب ينتظر، ينقص ${x.short})` : ""}`),
    ...(r.note ? ["", "ملاحظة: " + r.note] : [])].join("\n");
}

export function supplyFileName(r: Pick<SupplyRequestRecord, "request_no" | "created_at">) {
  return `NatureCare-supply-${r.request_no}-${r.created_at.slice(0, 10)}.pdf`;
}

/** What he lacks, in two: what nothing on its way covers (orders that wait first), and what comes with a transfer already sent. */
export function supplyParts(rows: SupplyRow[]) {
  const covered = (r: SupplyRow) => r.incoming > 0 && r.incoming >= Math.max(1, r.suggested);
  return { needs: rows.filter((r) => !covered(r)).sort((a, b) => Number(b.urgent) - Number(a.urgent)), coming: rows.filter(covered) };
}
/** The suggested quantities, less what is on its way. */
export const suggestedPicks = (rows: SupplyRow[]) => Object.fromEntries(rows.map((r) => [r.product_id, Math.max(1, r.suggested - Math.max(0, r.incoming))]));
