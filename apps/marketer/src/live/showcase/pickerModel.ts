// The one product picker of the store (offer, gift, collection, routine) without its screen: a row per product or family,
// what each one says about itself, and the search. Everything is in the phone already, so a letter never asks the server.
import type { Catalog, Product } from "../model";
import { fold } from "../storefront/catalogue.ts";
import { familyOptions, optionAvailable, optionsCount, optionWords } from "../storefront/options.ts";
import { NEEDS_PRICE, visibleInDraft, type ShowcaseLine } from "../../../../../packages/naturecare-ui/src/showcase.ts";
import { needsPrice } from "./showcaseGalleryModel.ts";
import { buysCovering, canGift } from "./offersModel.ts";

export type PickRow = {
  id: string; name: string; card: Product; line: ShowcaseLine; category: string;
  /** «3 خيارات»; empty for a single product. */
  options: string;
  inStock: boolean;
  /** On her store as her draft stands. */
  shown: boolean;
};
export const MISSING = "منتج لم يعد في الكتالوج";
export const inStock = (card: Product) => {
  const options = familyOptions(card);
  return options.length ? options.some(optionAvailable) : optionAvailable(card as { available?: boolean | number | null });
};

/** Every product she could place, those her customers see first, each side in the catalogue's own order. */
export function pickRows(catalog: Pick<Catalog, "products">, lines: ShowcaseLine[]): PickRow[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const rows = catalog.products.flatMap((card): PickRow[] => {
    const line = byId.get(card.id) ?? (card.family ? byId.get(card.family.id) : undefined);
    return line ? [{ id: line.id, name: card.name, card, line, category: card.category_id, options: optionsCount(familyOptions(card).length),
      inStock: inStock(card), shown: visibleInDraft(line) }] : [];
  });
  return [...rows.filter((r) => r.shown), ...rows.filter((r) => !r.shown)];
}

// Folded once per product, so a letter only compares text.
const words = new WeakMap<Product, string>();
const wordsOf = (card: Product) => {
  let text = words.get(card);
  if (text === undefined) words.set(card, text = fold([card.name, ...(card.tags ?? []), ...optionWords(card)].join(" ")));
  return text;
};
export function findRows<T extends Pick<PickRow, "card" | "category">>(rows: T[], category: string, query: string): T[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!category && !terms.length) return rows;
  return rows.filter((r) => (!category || r.category === category) && terms.every((t) => wordsOf(r.card).includes(t)));
}

/** What a row says under its name, and whether it can be chosen for what she is filling. */
export type RowState = { note?: string; warn?: boolean; off?: boolean };
/** Why her customers do not see a product now, or "". */
export const hiddenNote = (row: Pick<PickRow, "line" | "shown">) =>
  row.shown ? "" : row.line.status === "hidden" ? "مخفي من متجركِ" : needsPrice(row.line) ? NEEDS_PRICE : "غير ظاهر";
const stockNote = (row: PickRow): RowState => row.inStock ? {} : { note: "نفد حالياً", warn: true };

/** The product an offer is on: on her store, and not already carrying another offer of hers. */
export function offerRow(row: PickRow, taken: ReadonlySet<string>): RowState {
  if (!row.shown) return { note: hiddenNote(row), warn: true, off: true };
  if (taken.has(row.id)) return { note: "عليه عرض منكِ", off: true };
  return stockNote(row);
}
/** A gift: one she can give at all, then whether her profit on the paid pieces covers it, or on how many it would. */
export function giftRow(row: PickRow, paid: ShowcaseLine, buy: number): RowState {
  if (row.id === paid.id) return { note: "للمنتج نفسه اختاري 1+1", off: true };
  if (!row.shown) return { note: hiddenNote(row), warn: true, off: true };
  if (row.line.skus.length > 1) return { note: "له خيارات، والهدية قطعة واحدة", off: true };
  if (!canGift(row.line, paid.id, () => row.inStock)) return { ...stockNote(row), off: true };
  if (row.line.price <= (paid.profit ?? 0) * buy) return { note: "يغطيها ربحكِ" };
  const more = buysCovering(paid, row.line.price).find((n) => n > buy);
  return more ? { note: more === 2 ? "تحتاج قطعتين مدفوعتين" : `تحتاج ${more} قطع مدفوعة`, warn: true } : { note: "أغلى من ربحكِ على 3 قطع", warn: true, off: true };
}
/** The gifts in the order that helps: what her profit covers (dearest first), what more paid pieces would, then the rest. */
export function giftRows(rows: PickRow[], paid: ShowcaseLine, buy: number): PickRow[] {
  const place = (r: PickRow) => { const s = giftRow(r, paid, buy); return s.off ? 2 : s.warn ? 1 : 0; };
  const key = new Map(rows.map((r) => [r.id, place(r)]));
  return [...rows].sort((a, b) => key.get(a.id)! - key.get(b.id)! || (key.get(a.id) === 2 ? 0 : b.line.price - a.line.price));
}
/** A collection's product or a routine's step: any product, with a word on why customers do not see it yet. */
export const placeRow = (row: PickRow): RowState => row.shown ? stockNote(row) : { note: hiddenNote(row), warn: true };

/** Several at once: a tap adds or takes back, never past the room that is left; `already` stay as they are. */
export function toggleChoice(chosen: string[], id: string, already: ReadonlySet<string>, room: number): string[] {
  if (already.has(id)) return chosen;
  if (chosen.includes(id)) return chosen.filter((x) => x !== id);
  return chosen.length < room ? [...chosen, id] : chosen;
}
