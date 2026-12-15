// «معرض الزبائن» drawn with the products gallery itself (owner, 15 December 2026: «مثل معرض المنتجات … ومطوّر عليه»). This
// is the projection the gallery reads: the catalogue as her customers will see it (or every product in «تحرير»), her prices
// on the cards, her picks and collections as rails above the grid, and her categories in her order. The app's own
// catalogue, cart, favourites and remembered profit stay untouched. Her pinned products (at most four, each with a line of
// hers under it on the card) are the first rail.
import { formatMoney } from "../../design/format.ts";
import type { Catalog, Collection, Product } from "../model";
import type { PricingTile } from "../storefront/cards";
import { railCollection, type HomeRail } from "../storefront/productsHome.ts";
import {
  hiddenOffersOf, holdingOffers, lineBadge, matchesFilter, offerTitle, orderedCategories, pinsOf, previewOffer, visibleInDraft,
  PINS_TITLE, SECTION_TITLES,
  type ShowcaseCompanyOffer, type ShowcaseDraft, type ShowcaseFilter, type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck,
} from "../../../../../packages/naturecare-ui/src/showcase.ts";

export type ShowcaseMode = "customer" | "edit";
/** The rail of her own offers in «كما يراه الزبون». */
export const OWN_OFFERS_TITLE = "عروضي";

/** A card's line: the card's own id, else its family's (a family's visible card can be one of its options). */
export function lineFor(lines: Map<string, ShowcaseLine>, product: Product) {
  return lines.get(product.id) ?? (product.family ? lines.get(product.family.id) : undefined);
}


/** Her offers and NatureCare's as her customers will see them on the cards. */
export type ShowcaseOffers = { checks: ShowcaseOfferCheck[]; company: ShowcaseCompanyOffer[]; name: (id: string) => string };

function quote(line: ShowcaseLine, mode: ShowcaseMode, hidden: boolean, regular: number | null | undefined, note: string,
  own?: ShowcaseOffer, companyShown = true): PricingTile {
  const money = (n: number) => (hidden ? "••••" : formatMoney(n));
  if (mode === "customer") {
    // Her own discount: the price after it, beside its name and what the price was. A free piece of hers: its name.
    if (own && line.customer_price != null) {
      const check = previewOffer(own, line);
      const title = offerTitle(own, () => "", formatMoney);
      const after = own.kind === "discount" && check.offer_price != null ? check.offer_price : line.customer_price;
      return { id: line.id, pinLabel: null, favorite: SECTION_TITLES.picks,
        action: { label: "التفاصيل", icon: "view", hint: "يفتح المنتج كما يراه الزبون" },
        lines: { label: "", amount: money(after),
          note: hidden ? title : own.kind === "discount" ? `${title} · بدلاً من ${formatMoney(line.customer_price)}` : title, noteTone: "success" } };
    }
    // A NatureCare offer she shows: what the price was before it, beside what the customer pays now. Else her pinned line.
    const was = companyShown && line.offer && regular != null && line.customer_price != null && regular > line.price
      ? line.customer_price - line.price + regular : null;
    return { id: line.id, pinLabel: null, favorite: SECTION_TITLES.picks,
      action: { label: "التفاصيل", icon: "view", hint: "يفتح المنتج كما يراه الزبون" },
      lines: { label: "", amount: line.customer_price == null ? "—" : money(line.customer_price),
        note: was != null && !hidden ? `بدلاً من ${formatMoney(was)}` : note ? `«${note}»` : "", noteTone: was != null && !hidden ? "soft" : "success" } };
  }
  const badge = lineBadge(line);
  const profit = line.profit != null ? `ربحكِ ${money(line.profit)}` : "";
  if (line.status === "no_profit" || line.status === "over_ceiling") {
    return { id: line.id, pinLabel: null, unavailable: true, favorite: SECTION_TITLES.picks,
      action: { label: line.status === "no_profit" ? "سعّري" : "راجعي الربح", icon: "price", hint: badge.hint },
      lines: { label: "", amount: line.status === "no_profit" ? "بلا ربح بعد" : "فوق السقف", note: badge.hint, noteTone: "warning" } };
  }
  const amount = line.customer_price == null ? "—" : money(line.customer_price);
  if (line.status === "hidden") {
    return { id: line.id, pinLabel: null, favorite: SECTION_TITLES.picks, action: { label: "تعديل", icon: "edit", hint: badge.hint },
      lines: { label: "", amount, note: "مخفي عن الزبائن", noteTone: "soft" } };
  }
  const settled = badge.label === "منشور";
  return { id: line.id, pinLabel: null, favorite: SECTION_TITLES.picks, action: { label: "تعديل", icon: "edit", hint: badge.hint },
    lines: { label: "", amount, note: settled ? profit : [badge.label, profit].filter(Boolean).join(" · "),
      noteTone: line.status === "partial" ? "warning" : "success" } };
}

/**
 * The gallery's catalogue for one mode. «كما يراه الزبون» keeps only what a customer will see once she publishes; «تحرير»
 * keeps every product that matches her filter, hidden and unpriced ones included, so she acts on each where it sits. A
 * card's price is what the customer pays (the list's price sort and filters read it). Categories follow her order, and a
 * category with nothing to show is left out. `home` has no collections (its grid is all her products, never the
 * administration's featured collection); `list` holds her rails as collections so «عرض الكل» opens each in the full list.
 */
export function showcaseGallery(catalog: Catalog, lines: ShowcaseLine[], draft: ShowcaseDraft, mode: ShowcaseMode, filter: ShowcaseFilter,
  hidden: boolean, offers?: ShowcaseOffers) {
  const byId = new Map(lines.map((line) => [line.id, line]));
  // Her offers that hold, by product; a NatureCare offer she hides leaves her customers' cards and the offers rail (only
  // what they see changes: the price NatureCare's offer gives stays).
  const own = new Map(holdingOffers(draft, offers?.checks ?? []).map((o) => [o.product_id, o]));
  const everywhere = new Set((offers?.company ?? []).filter((o) => o.everywhere).map((o) => o.id));
  const muted = new Set(hiddenOffersOf(draft).filter((id) => !everywhere.has(id)));
  const mute = (product: Product): Product => mode !== "customer" ? product : {
    ...product,
    ...(product.offer && muted.has(String(product.offer.id)) ? { offer: null } : {}),
    ...(product.free_offer && muted.has(String(product.free_offer.id)) ? { free_offer: null } : {}),
  };
  const tiles = new Map<string, PricingTile>();
  const shown = (line: ShowcaseLine) => (mode === "customer" ? visibleInDraft(line) : matchesFilter(line, filter));
  const notes = new Map(pinsOf(draft).map((pin) => [pin.id, pin.note]));
  const products: Product[] = [];
  for (const product of catalog.products) {
    const line = lineFor(byId, product);
    if (!line || !shown(line)) continue;
    const mine = mode === "customer" ? own.get(line.id) : undefined;
    const shownProduct = mute(product);
    tiles.set(product.id, quote(line, mode, hidden, product.regular_price, notes.get(line.id) ?? "", mine,
      !(product.offer && muted.has(String(product.offer.id)))));
    const after = mine?.kind === "discount" ? previewOffer(mine, line).offer_price : null;
    products.push(line.customer_price == null ? shownProduct : { ...shownProduct, price: after ?? line.customer_price });
  }
  const present = new Set(products.map((product) => product.category_id));
  const categories = orderedCategories(catalog.categories, draft.category_order).filter((place) => present.has(place.id));
  const cards = new Map<string, Product>();
  for (const product of products) {
    cards.set(product.id, product);
    if (product.family && !cards.has(product.family.id)) cards.set(product.family.id, product);
  }
  const pick = (ids: string[]) => {
    const seen = new Set<string>();
    return ids.map((id) => cards.get(id)).filter((product): product is Product => !!product && !seen.has(product.id) && !!seen.add(product.id));
  };

  const rails: HomeRail[] = [];
  const collections: Collection[] = [];
  const add = (key: string, title: string, items: Product[]) => {
    if (!items.length) return;
    rails.push({ key: "own", id: key, title, sort: "default", items: items.slice(0, 12), total: items.length });
    collections.push({ id: railCollection(key), name: title, kind: "curated", product_ids: items.map((product) => product.id) });
  };
  // Her pinned products come first, above every section she orders.
  add("pins", PINS_TITLE, pick(pinsOf(draft).map((pin) => pin.id)));
  for (const section of draft.sections) {
    if (section === "picks") add("picks", SECTION_TITLES.picks, pick(draft.picks));
    else if (section === "collections") for (const c of draft.collections) add(`collection:${c.id}`, c.name, pick(c.product_ids));
    // Her own offers; NatureCare's that she shows stay in the gallery's own «عروض محدودة» rail.
    else if (section === "offers" && mode === "customer") add("offers", OWN_OFFERS_TITLE, pick([...own.keys()]));
  }
  const base = { ...catalog, products, categories };
  return { home: { ...base, collections: [] }, list: { ...base, collections }, tiles, rails, lines: byId };
}

/** «تسعير جماعي»: the profit each option of a category gets from one rule, for the options that have none yet or are above
 *  their ceiling (a profit she already saved within it is kept). Amounts are whole pounds, never above the ceiling. */
export type BulkRule = { kind: "half" } | { kind: "full" } | { kind: "amount"; amount: number };
export function bulkProfits(lines: ShowcaseLine[], category: string, rule: BulkRule) {
  const out: { id: string; amount: number }[] = [];
  for (const line of lines) {
    if (line.category_id !== category || line.status === "hidden") continue;
    const skus = line.skus.length ? line.skus : [{ id: line.id, max_profit: line.max_profit, profit: line.profit, ok: line.status === "ready" }];
    for (const sku of skus) {
      if (sku.ok && sku.profit != null && sku.profit <= sku.max_profit) continue;
      const amount = rule.kind === "half" ? Math.floor(sku.max_profit / 2) : rule.kind === "full" ? Math.floor(sku.max_profit)
        : Math.min(Math.floor(rule.amount), Math.floor(sku.max_profit));
      if (amount > 0) out.push({ id: sku.id, amount });
    }
  }
  return out;
}

/** A category moved one place in her order; the order she sees (every category) is written whole. */
export function moveCategory(order: string[], categories: { id: string }[], id: string, step: -1 | 1) {
  const all = orderedCategories(categories.map((c) => ({ ...c, name: "" })), order).map((c) => c.id);
  const at = all.indexOf(id), to = at + step;
  if (at < 0 || to < 0 || to >= all.length) return order;
  [all[at], all[to]] = [all[to], all[at]];
  return all;
}
