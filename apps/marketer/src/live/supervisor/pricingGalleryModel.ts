import { formatMoney } from "../../design/format.ts";
import type { Product } from "../model";
import type { PricingTile } from "../storefront/cards";
import { pinMode, type PricingBook, type PricingRow } from "./pricing.ts";
import { pinLabels } from "./pricingWorkspace.ts";

// A family's visible card may be one of its options if its root is hidden.
// Its team price and its pin always belong to the family root.
export const pricingId = (product: Product) => product.family?.id ?? product.id;

function quote(book: PricingBook, row: PricingRow, hidden: boolean): PricingTile {
  const mode = pinMode(book, row);
  const pinLabel = mode ? pinLabels[mode] : null;
  if (row.before == null) {
    // Neither the admin cost nor the stored profit is a price the team can buy at.
    const saved = mode === "amount" && !hidden ? row.pinned_amount : null;
    return { id: row.id, pinLabel, unavailable: true, lines: {
      label: "", amount: "السعر موقوف", noteTone: "warning",
      note: saved != null ? `ربح مثبّت ${formatMoney(saved)}` : mode ? "راجعي التثبيت" : "راجعي الهامش",
    } };
  }
  if (hidden) return { id: row.id, pinLabel, lines: { label: "", amount: "السعر مخفي", note: "ربحكِ ••••", noteTone: "soft" } };
  return { id: row.id, pinLabel, lines: {
    label: "للمسوّقة", amount: formatMoney(row.before), note: `ربحكِ ${formatMoney(row.before - row.base)}`, noteTone: "success",
  } };
}

/** A local projection for the gallery's sort and price filters. The app's
 * selling catalogue, cart, favourites and remembered profit stay untouched. */
export function galleryModel(book: PricingBook, hidden: boolean) {
  const rows = new Map(book.products.map(row => [row.id, row]));
  const cards = new Map<string, PricingTile>();
  const products = book.catalog.products.map(product => {
    const row = rows.get(pricingId(product));
    if (!row) return product;
    cards.set(product.id, quote(book, row, hidden));
    return row.before == null ? product : { ...product, price: row.before };
  });
  const complete = cards.size === products.length && cards.size === rows.size
    && rows.size === book.products.length && new Set(products.map(pricingId)).size === rows.size
    && (!book.catalog.team_id || book.catalog.team_id === book.team_id);
  return { complete, catalog: { ...book.catalog, products }, rows, cards };
}
