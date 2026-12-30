// The words and the order of the goods' pages (the captain app's design, approved 29 December 2026): counts that agree with their number, how
// one product stands and why, where a list is cut, and what a count found. Nothing here changes an amount; the pages draw what it says.
import { countAr, PIECES, type CountForms } from "./arabic.ts";
import { digits } from "./inventory.ts";
import { packAfter, type PackAction, type PackState } from "./packs.ts";
import { movementReference, movementTitle, type StockMovement, type StockRow } from "./stock.ts";
export { countAr };

export const KINDS: CountForms = { one: "صنف واحد", two: "صنفان", few: "أصناف", many: "صنفاً" };
/** After a verb: «اطلب صنفين». */
export const KINDS_OF: CountForms = { one: "صنفاً واحداً", two: "صنفين", few: "أصناف", many: "صنفاً" };
export const PIECES_OF: CountForms = { one: "قطعة واحدة", two: "قطعتين", few: "قطع", many: "قطعة" };
export const BOXES: CountForms = { one: "علبة واحدة", two: "علبتان", few: "علب", many: "علبة" };
export const BOXES_OF: CountForms = { one: "علبة واحدة", two: "علبتين", few: "علب", many: "علبة" };
export const SACHETS: CountForms = { one: "ظرف واحد", two: "ظرفان", few: "ظروف", many: "ظرفاً" };
export const SACHETS_OPEN: CountForms = { one: "ظرف مفتوح", two: "ظرفان مفتوحان", few: "ظروف مفتوحة", many: "ظرفاً مفتوحاً" };
export const kinds = (n: number) => countAr(n, KINDS);
export const kindsOf = (n: number) => countAr(n, KINDS_OF);
/** After «في» and «من»: «في صنف واحد». */
export const kindsIn = (n: number) => countAr(n, { ...KINDS_OF, one: "صنف واحد" });
export const pieces = (n: number) => countAr(n, PIECES);
export const piecesOf = (n: number) => countAr(n, PIECES_OF);

/** None with him, with him but all of it promised, running out, or well. */
export type Standing = "gone" | "held" | "low" | "ok";
export function goodsTone(row: Pick<StockRow, "on_hand" | "available" | "state">): Standing {
  return row.on_hand <= 0 ? "gone" : row.available <= 0 ? "held" : row.state === "low" ? "low" : "ok";
}

export type Reason = { text: string; tone?: "bad" | "text"; strong?: boolean };
/** Why a row is where it is. `said`: the part of the list it stands in says already that it is running out. */
export function goodsBits(row: StockRow, { said }: { said?: boolean } = {}): Reason[] {
  const tone = goodsTone(row), held = row.reserved;
  if (tone === "gone") return [{ text: "نفد من عندك", tone: "bad", strong: true }];
  if (tone === "held") return [{ text: "كلها محجوزة", tone: "bad", strong: true }];
  return [...(tone === "low" && !said ? [{ text: "قارب على النفاد", tone: "text", strong: true } as Reason] : []), ...(held > 0 ? [{ text: `${held} محجوزة` }] : [])];
}

/** The first sentence of a product's page. */
export function goodsLead(row: StockRow, low: number) {
  const tone = goodsTone(row), held = Math.max(0, row.on_hand - row.available), bad = tone === "gone" || tone === "held";
  return {
    word: tone === "gone" ? "نفد من عندك" : tone === "held" ? "معك، لكن كلها محجوزة" : held ? "متاح لك الآن" : "كلها متاحة لك",
    note: tone === "low" ? `قارب على النفاد، ننبّهك عند ${low}` : held ? `و${pieces(held)} محجوزة` : row.on_hand ? "لا حجز على شيء منها" : "لا قطعة في مستودعك",
    bad,
  };
}

export type NeedKey = "none" | "low" | "ok";
/** The list in the order of need, one part for what its rows share. Its rows keep the order they came in: one whose stock changed under him joins its part. */
export function needGroups<T extends Pick<StockRow, "on_hand" | "available" | "state">>(rows: readonly T[]) {
  const by: Record<NeedKey, T[]> = { none: [], low: [], ok: [] };
  for (const row of rows) { const tone = goodsTone(row); by[tone === "gone" || tone === "held" ? "none" : tone].push(row); }
  return (["none", "low", "ok"] as const).filter((key) => by[key].length).map((key) => ({ key, rows: by[key] }));
}

/** Where every counted product went: its count differs from the record, agrees with it, or it was not counted. */
export function countSplit(rows: readonly Pick<StockRow, "on_hand">[], counts: Record<number, number>) {
  const gap: number[] = [], same: number[] = [], left: number[] = [];
  rows.forEach((row, i) => (counts[i] === undefined ? left : counts[i] === row.on_hand ? same : gap).push(i));
  return { gap, same, left, counted: gap.length + same.length };
}
export const gapWord = (difference: number) => (difference < 0 ? `ناقص ${-difference}` : difference > 0 ? `زائد ${difference}` : "مطابق");
export const countHeadline = (gaps: number) => (gaps ? `${kinds(gaps)} ${gaps === 1 ? "عدده مختلف" : gaps === 2 ? "عددهما مختلف" : "عددها مختلف"}` : "ما عددته مطابق");

const plain = (text: string) => digits(text).replace(/[\u064b-\u065f\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
/** Every word he typed is somewhere in the name, or what he typed is in the code. */
export function foundIn(name: string, code: string | null | undefined, query: string) {
  const words = plain(query).trim();
  return !words || words.split(/\s+/).every((word) => plain(name).includes(word)) || (!!code && code.toLowerCase().includes(words.replace(/\s+/g, "")));
}

/** An answer was lost on its way: did the boxes move? The pair's own numbers say it. */
export function packVerdict(before: PackState, now: PackState, action: PackAction, boxes: number): "done" | "same" | "moved" {
  const after = packAfter(before, action, boxes), is = (box: number, sachet: number) => now.box.on_hand === box && now.sachet.on_hand === sachet;
  return is(after.boxes, after.sachets) ? "done" : is(before.box.on_hand, before.sachet.on_hand) ? "same" : "moved";
}

export function inAndOut(rows: readonly { qty: number }[]) {
  let came = 0, went = 0;
  for (const { qty } of rows) if (qty > 0) came += qty; else went -= qty;
  return { came, went };
}

// ───────── A period on the calendar. Days are «2026-05-12», months «2026-05», both of Damascus. ─────────
const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const partsOf = (month: string) => month.split("-").map(Number) as [number, number];
export const monthName = (month: string) => { const [y, m] = partsOf(month); return `${MONTHS[m - 1]} ${y}`; };
/** «12 أيار 2026». */
/** «اليوم», «أمس», «8 كانون الأول»; the year only when it is not this one. Both days are Damascus days (YYYY-MM-DD). */
export function dayWord(day: string, today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)) {
  const at = day.slice(0, 10), before = new Date(Date.parse(today + "T00:00:00Z") - 86_400_000).toISOString().slice(0, 10);
  return at === today ? "اليوم" : at === before ? "أمس" : at.slice(0, 4) === today.slice(0, 4) ? dayName(at).slice(0, -5) : dayName(at);
}
export const dayName = (day: string) => `${Number(day.slice(8, 10))} ${monthName(day.slice(0, 7))}`;
export function shiftMonth(month: string, by: number) {
  const [y, m] = partsOf(month), at = y * 12 + (m - 1) + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
}
/** Its days in whole weeks from Sunday; empty places before the first and after the last. */
export function monthDays(month: string): (string | null)[] {
  const [y, m] = partsOf(month), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: (string | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (days.length % 7) days.push(null);
  return days;
}
/** Two presses make a period, in whichever order; the next one begins another. */
export function pickDay({ from, to }: { from: string; to: string }, day: string) {
  if (!from || to) return { from: day, to: "" };
  return day < from ? { from: day, to: from } : { from, to: day };
}

/** What moved the pieces, with its paper in the same words: «تسليم الطلب 3020», «أعطيتها لسامر، المناقلة 203». */
export function moveSays(m: StockMovement) {
  const title = movementTitle(m), order = m.order_no != null ? `الطلب ${m.order_no}` : "";
  if (m.kind === "sale" && order) return m.qty > 0 ? `إلغاء تسليم ${order}` : `تسليم ${order}`;
  if (m.kind === "return" && order) return `مرتجع من ${order}`;
  if (m.kind === "invoice" && m.invoice_no != null) return `الفاتورة ${m.invoice_no}`;
  if (m.kind.startsWith("transfer_")) {
    const came = m.kind === "transfer_in", no = m.peer_no ?? m.transfer_no, from = m.peer_no == null ? (came ? "من الشركة" : "إلى الشركة") : m.peer_name ? (came ? `أخذتها من ${m.peer_name}` : `أعطيتها ل${m.peer_name}`) : title;
    return no == null ? from : `${from}، المناقلة ${no}`;
  }
  const about = movementReference(m);
  return about ? `${title}، ${about.replace("#", "")}` : title;
}
