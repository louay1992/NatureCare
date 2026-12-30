// Captain stock (owner batch, items 6 and 7): one page shape for the server (captain_stock_page) and for the saved
// snapshot (offline or an older server), product barcodes, and how a stock movement reads in Arabic.
import { digits } from "./inventory.ts";
import type { Stock } from "./types.ts";
import type { PackRowState } from "./packs.ts";

export const STOCK_PAGE = 50;
export type StockState = "ok" | "low" | "out";
export type StockFilter = "all" | "low" | "out" | "reserved";
/** Category key: the server's category id (the snapshot's category name offline), or "none" for no category. */
export type StockFilters = { search?: string; barcode?: string; category?: string | null; state?: StockFilter; grouped?: boolean };
export type StockRow = {
  product_id: string;
  name: string;
  barcode?: string | null;
  category_id?: string | null;
  category?: string | null;
  on_hand: number;
  reserved: number;
  available: number;
  state: StockState;
  image?: string | null;
  /** A box or its sachets (docs/packs.ar.md): the pair's numbers in his warehouse, from captain_stock_page. */
  pack?: PackRowState | null;
};
export type StockCategory = { id: string | null; name: string | null; total: number };
export type StockGroup = StockCategory & { attention: number };
export type StockPage = {
  schema: 1;
  page_size: number;
  offset: number;
  low: number;
  total: number;
  counts: Record<StockFilter, number>;
  categories: StockCategory[];
  groups: StockGroup[] | null;
  /** For a barcode lookup: the catalogue product with that code, even when this warehouse has none of it. */
  match?: { id: string; name: string } | null;
  rows: StockRow[];
};
export type StockMovement = {
  id: string;
  kind: string;
  qty: number;
  qty_before: number | null;
  qty_after: number | null;
  created_at: string;
  note?: string | null;
  order_no?: number | null;
  invoice_no?: number | null;
  transfer_no?: number | null;
  peer_no?: number | null;
  peer_name?: string | null;
};
export type ProductInvoice = { id:string; invoice_no:number; source:string; reference:string; submitted_by_admin:boolean;
  received_on:string; status:import("./inventory.ts").InvoiceStatus; qty:number; decision_note?:string };
export type HistoryFilter = {mode:"moves"|"invoices";aspect:string;status:string;reference:string;from:string;to:string};
export function validPeriod(from:string, to:string) {
  const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  return valid(from)&&valid(to)&&from<=to;
}
export type MovementPage = { page_size: number; offset: number; total: number; on_hand: number | null; rows: StockMovement[] };

/** The key of a category chip or group: id on the server, name in the snapshot, "none" without a category. */
export const categoryKey = (c: { id: string | null; name: string | null }) => c.id ?? "none";

// ───────── Barcodes ─────────
const BARCODE = /^[0-9A-Za-z._/+-]{4,64}$/;
/** What a scanner read or a person typed, in the stored form: Western digits and no spaces. */
export function normalizeBarcode(raw: string) {
  return digits(raw || "").replace(/\s+/g, "");
}
export function validBarcode(raw: string) {
  return BARCODE.test(normalizeBarcode(raw));
}
/** True when a search box holds a code rather than a name: digits and code symbols only. */
export function looksLikeBarcode(raw: string) {
  const code = normalizeBarcode(raw);
  return code.length >= 4 && /^[0-9._/+-]+$/.test(code);
}

// ───────── The snapshot as a page ─────────
const rank: Record<StockState, number> = { out: 0, low: 1, ok: 2 };
export function stockState(available: number, low: number): StockState {
  return available <= 0 ? "out" : available <= low ? "low" : "ok";
}
export function rowFromStock(s: Stock, low: number): StockRow {
  const reserved = Math.max(0, Number(s.reserved || 0)), onHand = Math.max(0, Number(s.qty) || 0);
  const available = Math.max(0, onHand - reserved);
  return {
    product_id: s.product_id || s.products.name, name: s.products.name, barcode: s.barcode ?? null,
    category_id: s.category ?? null, category: s.category ?? null, on_hand: onHand, reserved, available,
    state: stockState(available, low), image: s.image ?? null,
  };
}
/** What another page (the sale) knows of a product when it asks for its page in the stock. */
export type NamedProduct = { id: string; name: string; category?: string | null; image?: string | null; barcode?: string | null };
/** His own row of it. The saved stock lists what is with him, so a product that is not there is not with him. */
export function productRow(stock: Stock[], low: number, product: NamedProduct): StockRow {
  const own = stock.find((x) => x.product_id === product.id), row = rowFromStock(own ?? { product_id: product.id, qty: 0, products: { name: product.name } }, low);
  return { ...row, barcode: row.barcode ?? product.barcode ?? null, category: row.category ?? product.category ?? null, image: row.image ?? product.image ?? null };
}
function matches(r: StockRow, f: StockFilters) {
  const code = f.barcode ? normalizeBarcode(f.barcode) : "";
  if (code && r.barcode !== code) return false;
  const q = (f.search || "").trim().toLowerCase();
  if (!q) return true;
  const typed = normalizeBarcode(q);
  return r.name.toLowerCase().includes(q) || (!!typed && !!r.barcode && r.barcode.toLowerCase().includes(typed));
}
/**
 * The same answer as captain_stock_page, from the saved snapshot. Offline the screen is read-only, but the captain
 * still finds a product, filters and groups exactly as online.
 */
export function localStockPage(stock: Stock[], low: number, f: StockFilters = {}, offset = 0, size = STOCK_PAGE): StockPage {
  const all = stock.map((s) => rowFromStock(s, low));
  const searched = all.filter((r) => matches(r, f));
  // A category this list does not have (remembered from the server's ids) filters nothing, as on the server.
  const category = f.category && (f.category === "none" || all.some((r) => r.category === f.category)) ? f.category : null;
  const inCategory = searched.filter((r) => !category || (category === "none" ? !r.category : r.category === category));
  const state = f.state || "all";
  const shown = inCategory.filter((r) => state === "all" || (state === "reserved" ? r.reserved > 0 : r.state === state));
  const byCategory = (a: StockRow, b: StockRow) =>
    !a.category && !b.category ? 0 : !a.category ? 1 : !b.category ? -1 : a.category.localeCompare(b.category, "ar");
  shown.sort((a, b) => (f.grouped ? byCategory(a, b) : 0) || rank[a.state] - rank[b.state] || a.name.localeCompare(b.name, "ar"));
  const group = (rows: StockRow[]) => {
    const map = new Map<string, StockGroup>();
    for (const r of rows) {
      const key = r.category ?? "";
      const g = map.get(key) || { id: r.category ?? null, name: r.category ?? null, total: 0, attention: 0 };
      g.total++;
      if (r.state !== "ok") g.attention++;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => (!a.name ? 1 : !b.name ? -1 : a.name.localeCompare(b.name, "ar")));
  };
  const code = f.barcode ? normalizeBarcode(f.barcode) : "";
  const found = code ? all.find((r) => r.barcode === code) : undefined;
  return {
    schema: 1, page_size: size, offset, low, total: shown.length,
    counts: {
      all: inCategory.length, low: inCategory.filter((r) => r.state === "low").length,
      out: inCategory.filter((r) => r.state === "out").length, reserved: inCategory.filter((r) => r.reserved > 0).length,
    },
    categories: group(all).map(({ attention: _, ...c }) => c),
    groups: f.grouped ? group(shown) : null,
    match: code ? (found ? { id: found.product_id, name: found.name } : null) : undefined,
    rows: shown.slice(offset, offset + size),
  };
}
/** What he cannot give any more and what is about to end, by name, as his stock lists them: the day's page says it in one line. */
export function shortOf(stock: Stock[], low: number) {
  const { rows } = localStockPage(stock, low, {}, 0, stock.length), of = (state: StockState) => rows.filter((r) => r.state === state).map((r) => r.name);
  return { out: of("out"), low: of("low") };
}
/**
 * While the server answers a new filter, the rows already shown are narrowed to it at once, so the list never shows
 * what the captain just filtered out; the server's page then replaces them (with the rows of later pages too).
 */
export function narrowRows(rows: StockRow[], f: StockFilters) {
  const state = f.state || "all";
  const out = rows.filter((r) => matches(r, f)
    && (!f.category || (f.category === "none" ? !r.category_id : r.category_id === f.category))
    && (state === "all" || (state === "reserved" ? r.reserved > 0 : r.state === state)));
  if (!f.grouped) return out;
  const byCategory = (a: StockRow, b: StockRow) =>
    !a.category && !b.category ? 0 : !a.category ? 1 : !b.category ? -1 : a.category.localeCompare(b.category, "ar");
  return out.map((r, i) => [r, i] as const).sort((a, b) => byCategory(a[0], b[0]) || a[1] - b[1]).map(([r]) => r);
}
/** A server page is trusted only when it has the expected shape; anything else falls back to the snapshot. */
export function validStockPage(p: unknown): p is StockPage {
  const x = p as StockPage;
  return !!x && typeof x === "object" && x.schema === 1 && Array.isArray(x.rows) && Array.isArray(x.categories)
    && !!x.counts && typeof x.total === "number";
}

// ───────── Movements ─────────
export type MovementTone = "in" | "out" | "neutral";
export function movementTone(m: Pick<StockMovement, "qty">): MovementTone {
  return m.qty > 0 ? "in" : m.qty < 0 ? "out" : "neutral";
}
/** What happened, in the captain's words. */
export function movementTitle(m: StockMovement) {
  const peer = m.peer_no != null;
  switch (m.kind) {
    case "invoice": return "فاتورة منتجات";
    case "sale": return m.qty > 0 ? "إلغاء تسليم" : "تسليم طلب";
    case "return": return "مرتجع";
    case "adjust": return "تعديل جرد";
    case "transfer_in": return peer ? "استلام من كابتن" : "مناقلة واردة";
    case "transfer_out": return peer ? "تسليم إلى كابتن" : "مناقلة صادرة";
    // A box opened into sachets, or sachets put back into a box (both rows of the pair move).
    case "unpack": return "فتح علبة";
    case "pack": return "تجميع علبة";
    default: return m.qty >= 0 ? "إضافة" : "خصم";
  }
}
/** The paper behind the movement, when there is one: order, invoice or transfer number. */
export function movementReference(m: StockMovement) {
  if (m.order_no != null) return `طلب #${m.order_no}`;
  if (m.invoice_no != null) return `فاتورة #${m.invoice_no}`;
  if (m.peer_no != null) return m.peer_name ? `مناقلة #${m.peer_no} · ${m.peer_name}` : `مناقلة #${m.peer_no}`;
  if (m.transfer_no != null) return `مناقلة #${m.transfer_no}`;
  return null;
}
/** The movement's note, unless the title or the reference already says it. */
export function movementNote(m: StockMovement) {
  const note = m.note?.trim();
  // The server names the two actions on boxes by one word, and the title says it already.
  const named = (m.kind === "unpack" && note === "تفكيك") || (m.kind === "pack" && note === "تجميع");
  return note && !named && note !== movementTitle(m) && !movementReference(m) ? note : null;
}
export function movementIcon(m: StockMovement) {
  if (m.kind === "unpack" || m.kind === "pack") return m.kind;
  return m.kind === "invoice" ? "receipt" : m.kind === "sale" ? "cart" : m.kind === "return" ? "undo"
    : m.kind === "adjust" ? "sliders" : m.peer_no != null ? "user" : m.kind.startsWith("transfer") ? "truck" : "box";
}
/** «+12» / «−3»: the sign is part of the number, with a real minus sign. */
export function signedQty(qty: number) {
  return qty > 0 ? `+${qty}` : qty < 0 ? `−${Math.abs(qty)}` : "0";
}
