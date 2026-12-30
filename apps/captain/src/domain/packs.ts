// Boxes that open into sachets and sachets that assemble back into boxes (docs/packs.ar.md, phase 4; server
// 20261207040000). The sachet is its own product tied to its box; in a warehouse the two are one pair: closed boxes and
// open sachets. captain_stock_page adds `pack` to the box's row and to the sachet's row; captain_pack_action opens or
// assembles 1 to 1000 boxes and answers with the pair's new state. Free = on hand less every reservation: reserved
// sachets never go back into a box, and a reserved box is never opened.
import { countAr, type CountForms } from "./arabic.ts";
import { stockState, type StockRow } from "./stock.ts";

export type PackSide = { id: string; name: string; on_hand: number; free: number };
export type PackState = {
  warehouse_id: string;
  /** Sachets in one box (2 to 1000). */
  size: number;
  box: PackSide;
  sachet: PackSide;
  /** Free closed boxes. */
  can_open: number;
  /** Whole boxes the free sachets make. */
  can_assemble: number;
};
export type PackRowState = PackState & { role: "box" | "sachet" };
export type PackAction = "open" | "assemble";

const whole = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.floor(n) === n;
const side = (x: unknown): x is PackSide => {
  const s = x as PackSide;
  return !!s && typeof s === "object" && typeof s.id === "string" && !!s.id && typeof s.name === "string" && whole(s.on_hand) && whole(s.free);
};
/** The server's pack object, or nothing the screen should act on. */
export function validPack(x: unknown): x is PackState {
  const p = x as PackState;
  return !!p && typeof p === "object" && whole(p.size) && p.size >= 2 && side(p.box) && side(p.sachet) && whole(p.can_open) && whole(p.can_assemble);
}

/** Arabic counting: the plural for 3 to 10 (and 103 to 110…), the accusative singular for 11 to 99, else the singular. */
function counted(n: number, one: string, few: string, many: string) {
  const r = Math.abs(n) % 100;
  return `${n} ${r >= 3 && r <= 10 ? few : r >= 11 ? many : one}`;
}
export const sachetsWord = (n: number) => counted(n, "ظرف", "ظروف", "ظرفاً");

/** An order line's product as a sachet (20261207090000): «ظرف، العلبة فيها 10 ظروف», so the captain hands sachets, not
 *  boxes. Empty for any other product and for an older read without the fields. */
export function sachetLine(p: { pack_of?: string | null; pack_size?: number | null } | null | undefined) {
  const size = Number(p?.pack_size);
  return p?.pack_of && Number.isInteger(size) && size >= 2 ? `ظرف، العلبة فيها ${sachetsWord(size)}` : "";
}
/** The same in an order's one-line summary: « (ظرف)» after the product's name. */
export const sachetMark = (p: Parameters<typeof sachetLine>[0]) => (sachetLine(p) ? " (ظرف)" : "");

/** What will be on hand after the action. */
export function packAfter(p: PackState, action: PackAction, boxes: number) {
  const k = action === "open" ? boxes : -boxes;
  return { boxes: p.box.on_hand - k, sachets: p.sachet.on_hand + k * p.size };
}
export const SACHETS: CountForms = { one: "ظرف واحد", two: "ظرفان", few: "ظروف", many: "ظرفاً" };
const pair = (boxes: number, sachets: number) => `${countAr(boxes, { one: "علبة واحدة", two: "علبتان", few: "علب", many: "علبة" })} و${countAr(sachets, SACHETS)}`;
/** «يصير عندك علبتان و20 ظرفاً». */
export function packPreview(p: PackState, action: PackAction, boxes: number) {
  const after = packAfter(p, action, boxes);
  return `يصير عندك ${pair(after.boxes, after.sachets)}`;
}
/** The most boxes one action takes now (the server accepts 1 to 1000). */
export function packLimit(p: PackState, action: PackAction) {
  return Math.max(0, Math.min(1000, action === "open" ? p.can_open : p.can_assemble));
}
/** Why the action is off now, in the captain's words; nothing when it can run. */
export function packBlock(p: PackState, action: PackAction): { title: string; detail?: string } | null {
  if (packLimit(p, action) > 0) return null;
  if (action === "open") return { title: p.box.on_hand > 0 ? "العلب المغلقة كلها محجوزة لطلبات." : "لا علب مغلقة عندك." };
  return p.sachet.free > 0 ? { title: `ينقصك ${countAr(Math.max(1, p.size - p.sachet.free), SACHETS)} لتجميع علبة.`, detail: `العلبة تحتاج ${p.size}، وعندك ${p.sachet.free} متاحة.` }
    : { title: "لا ظروف متاحة تجمّعها.", detail: `العلبة تحتاج ${sachetsWord(p.size)} مفتوحة متاحة.` };
}
/** After the server answered: «صار عندك علبتان و20 ظرفاً». */
export const packDone = (after: PackState) => `صار عندك ${pair(after.box.on_hand, after.sachet.on_hand)}`;

export type PackListItem =
  | { kind: "row"; row: StockRow }
  | { kind: "pair"; key: string; pack: PackRowState; box?: StockRow; sachet?: StockRow };
/** The page's rows with each box and its sachets as one pair, in the place of whichever of the two came first. */
export function packPairs(rows: StockRow[]): PackListItem[] {
  const out: PackListItem[] = [];
  const pairs = new Map<string, Extract<PackListItem, { kind: "pair" }>>();
  for (const row of rows) {
    const p = row.pack;
    if (!validPack(p) || (p.role !== "box" && p.role !== "sachet")) { out.push({ kind: "row", row }); continue; }
    const key = p.sachet.id;
    let pair = pairs.get(key);
    if (!pair) {
      pair = { kind: "pair", key, pack: p };
      pairs.set(key, pair);
      out.push(pair);
    }
    pair[p.role] = row;
  }
  return out;
}
/** One side of the pair as a stock row, for its detail sheet when that row is not on this page. */
export function pairRow(p: PackState, which: "box" | "sachet", low: number): StockRow {
  const s = p[which];
  const available = Math.max(0, s.free);
  return { product_id: s.id, name: s.name, on_hand: Math.max(0, s.on_hand), reserved: Math.max(0, s.on_hand - available), available, state: stockState(available, low) };
}

/** captain_catalog: a sachet counts what its free boxes would open; says whether selling `qty` opens one. */
export function saleOpensBox(product: { id: string; available?: number | null; pack?: { box_id: string; size: number } | null },
  catalog: readonly { id: string; available?: number | null }[], qty: number) {
  const pack = product.pack;
  if (!pack || !(qty > 0)) return false;
  const box = catalog.find((p) => p.id === pack.box_id);
  if (!box) return false;
  const loose = Math.max(0, Number(product.available ?? 0) - Math.max(0, Number(box.available ?? 0)) * pack.size);
  return qty > loose;
}
