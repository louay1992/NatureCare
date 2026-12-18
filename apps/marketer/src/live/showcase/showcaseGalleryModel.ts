// «معرض الزبائن» drawn with the products gallery itself (owner, 15 December 2026: «مثل معرض المنتجات … ومطوّر عليه»). This
// is the projection the gallery reads: the catalogue as her customers will see it (or every product in «تحرير»), her prices
// on the cards, her picks and collections as rails above the grid, and her categories in her order. The app's own
// catalogue, cart, favourites and remembered profit stay untouched. Her pinned products (at most four, each with a line of
// hers under it on the card) are the first rail.
import { formatMoney } from "../../design/format.ts";
import { freeTerms, type FreeOffer } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import type { PublicOffer } from "../../../../../packages/naturecare-ui/src/offer.ts";
import { discountPitch } from "../../../../../packages/naturecare-ui/src/offerPitch.ts";
import type { Catalog, Collection, Product } from "../model";
import type { PricingTile } from "../storefront/cards";
import { railCollection, type HomeRail } from "../storefront/productsHome.ts";
import {
  hiddenOffersOf, holdingOffers, lineBadge, matchesFilter, offerTitle, orderedCategories, pinsOf, previewOffer, routinesOf, routineTotals,
  visibleInDraft, PINS_TITLE, SECTION_TITLES,
  type ShowcaseCompanyOffer, type ShowcaseDraft, type ShowcaseFilter, type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck,
  type ShowcaseRoutine,
} from "../../../../../packages/naturecare-ui/src/showcase.ts";

export type ShowcaseMode = "customer" | "edit";
/** The rail of her own offers in «كما يراه الزبون». */
export const OWN_OFFERS_TITLE = "عروضي";

/** A card's line: the card's own id, else its family's (a family's visible card can be one of its options). */
export function lineFor(lines: Map<string, ShowcaseLine>, product: Product) {
  return lines.get(product.id) ?? (product.family ? lines.get(product.family.id) : undefined);
}


/** One of her routines as the gallery draws it. A step's `price` is what one piece costs her customer now, `was` what it
 *  cost before an offer on it (null: no offer shown). «كما يراه الزبون» keeps only the steps her customers will see, and
 *  leaves out a routine with fewer than two of them; «تحرير» keeps every step, `visible` false for one they will not see. */
export type RoutineView = {
  routine: ShowcaseRoutine;
  steps: { product: Product; label: string; visible: boolean; price: number | null; was: number | null }[];
  totals: ReturnType<typeof routineTotals>;
};
/** The rail id of a routine (ProductsHome draws it in place with the showcase's own block). */
export const routineRail = (id: string) => `routine:${id}`;

/** Her offers and NatureCare's as her customers will see them on the cards. */
export type ShowcaseOffers = { checks: ShowcaseOfferCheck[]; company: ShowcaseCompanyOffer[]; name: (id: string) => string };

/** Her free piece or gift as the card's own free offer, so it gets the gold tag with its mark on the picture, the very
 *  tag NatureCare's offers get, and its terms in words (the owner, 17 December 2026). */
export function ownFreeOffer(own: ShowcaseOffer, name: (id: string) => string): FreeOffer | null {
  if (own.kind !== "bundle" && own.kind !== "gift") return null;
  const base = { kind: own.kind, buy_qty: own.buy_qty ?? 1, get_qty: 1, gift_name: own.kind === "gift" ? name(own.gift_product_id ?? "") : "" };
  return { id: `own:${own.id}`, ...base, title: freeTerms(base), description: "", gift_product_id: own.gift_product_id ?? null,
    ends_at: own.ends_at ?? null, max_per_order: null, remaining: null };
}

/** Her discount as the card's own offer, so it gets the gold discount tag on the picture (and its countdown), as her
 *  customer's store draws it. The id «own:…» keeps it out of NatureCare's «عروض محدودة» rail. */
export function ownDiscountOffer(own: ShowcaseOffer, title: string): PublicOffer | null {
  if (own.kind !== "discount" || !own.discount_type || !(own.discount_value! > 0)) return null;
  return { id: `own:${own.id}`, kind: "discount", title, description: "", discount_type: own.discount_type,
    discount_value: own.discount_value!, ends_at: own.ends_at ?? null, max_per_order: null, remaining: null };
}

function quote(line: ShowcaseLine, mode: ShowcaseMode, hidden: boolean, regular: number | null | undefined, note: string,
  own?: ShowcaseOffer, companyShown = true, name: (id: string) => string = () => ""): PricingTile {
  const money = (n: number) => (hidden ? "••••" : formatMoney(n));
  if (mode === "customer") {
    // Her own discount: the price after it, beside its name and what the price was. A free piece of hers: its name.
    if (own && line.customer_price != null) {
      const check = previewOffer(own, line);
      const title = offerTitle(own, () => "", formatMoney);
      const after = own.kind === "discount" && check.offer_price != null ? check.offer_price : line.customer_price;
      // As her customer's store draws it: the tag on the picture (ownDiscountOffer, ownFreeOffer), the terms in the gold
      // strip under the price (the kit's OfferTerms), and beside them the price before or what the free piece is worth.
      const free = ownFreeOffer(own, name);
      const saved = line.customer_price - after;
      // With her amounts hidden («••••»), the strip hides them too.
      const terms = own.kind === "discount" ? discountPitch(own, saved, money).terms || title : free?.title ?? title;
      const saving = hidden ? undefined : own.kind === "discount" ? `بدلاً من ${formatMoney(line.customer_price)}`
        : own.kind === "bundle" ? `توفّر ${formatMoney(line.customer_price)}` : undefined;
      return { id: line.id, pinLabel: null, favorite: SECTION_TITLES.picks,
        action: { label: "التفاصيل", icon: "view", hint: "يفتح المنتج كما يراه الزبون" },
        lines: { label: "", amount: money(after), note: "", noteTone: "success" },
        offer: { terms, ...(saving ? { saving } : {}) } };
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
  const idOf = (offer: unknown) => (offer && typeof offer === "object" ? String((offer as { id?: unknown }).id ?? "") : "");
  // As her customers' store reads it: what she hid is gone (every kind), and her own offer takes the place of NatureCare's
  // discount (NatureCare's other offers stay beside it).
  const mute = (product: Product, mine = false): Product => mode !== "customer" ? product : {
    ...product,
    ...(product.offer && (mine || muted.has(idOf(product.offer))) ? { offer: null } : {}),
    ...(product.free_offer && muted.has(idOf(product.free_offer)) ? { free_offer: null } : {}),
    ...(product.deal_offer && muted.has(idOf(product.deal_offer)) ? { deal_offer: null } : {}),
    ...(product.delivery_offer && muted.has(idOf(product.delivery_offer)) ? { delivery_offer: null } : {}),
  };
  const tiles = new Map<string, PricingTile>();
  const shown = (line: ShowcaseLine) => (mode === "customer" ? visibleInDraft(line) : matchesFilter(line, filter));
  const notes = new Map(pinsOf(draft).map((pin) => [pin.id, pin.note]));
  const products: Product[] = [];
  for (const product of catalog.products) {
    const line = lineFor(byId, product);
    if (!line || !shown(line)) continue;
    const mine = mode === "customer" ? own.get(line.id) : undefined;
    const shownProduct = mute(product, !!mine);
    tiles.set(product.id, quote(line, mode, hidden, product.regular_price, notes.get(line.id) ?? "", mine,
      !(product.offer && muted.has(String(product.offer.id))), offers?.name));
    const after = mine?.kind === "discount" ? previewOffer(mine, line).offer_price : null;
    const free = mine ? ownFreeOffer(mine, offers?.name ?? (() => "")) : null;
    const discount = mine ? ownDiscountOffer(mine, offerTitle(mine, () => "", formatMoney)) : null;
    const offered = free ? { ...shownProduct, free_offer: free } : discount ? { ...shownProduct, offer: discount } : shownProduct;
    products.push(line.customer_price == null ? offered : { ...offered, price: after ?? line.customer_price });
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

  // A step names a product or its family; the card shown for it is the product itself, else the family's first option.
  const byProduct = new Map<string, Product>();
  for (const product of catalog.products) {
    byProduct.set(product.id, product);
    if (product.family && !byProduct.has(product.family.id)) byProduct.set(product.family.id, product);
  }
  const stepPrice = (line: ShowcaseLine, product: Product) => {
    if (line.customer_price == null) return { price: null, was: null };
    const mine = own.get(line.id);
    const after = mine?.kind === "discount" ? previewOffer(mine, line).offer_price : null;
    if (after != null && after < line.customer_price) return { price: after, was: line.customer_price };
    const shownOffer = line.offer && product.regular_price != null && product.regular_price > line.price
      && !(product.offer && muted.has(String(product.offer.id)));
    return { price: line.customer_price, was: shownOffer ? line.customer_price - line.price + product.regular_price! : null };
  };
  const routines = new Map<string, RoutineView>();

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
    else if (section === "routines") for (const routine of routinesOf(draft)) {
      const steps = routine.steps.flatMap((step) => {
        const product = byProduct.get(step.product_id);
        const line = byId.get(step.product_id) ?? (product ? lineFor(byId, product) : undefined);
        if (!product || !line) return [];
        const visible = visibleInDraft(line);
        if (mode === "customer" && !visible) return [];
        return [{ product: mute(product), label: step.label, visible, ...stepPrice(line, product) }];
      });
      if (steps.length < (mode === "customer" ? 2 : 1)) continue;
      const priced = steps.filter((step) => step.visible && step.price != null).map((step) => ({ price: step.price!, was: step.was }));
      routines.set(routineRail(routine.id), { routine, steps, totals: routineTotals(priced) });
      rails.push({ key: "routine", id: routineRail(routine.id), title: routine.name, sort: "default", items: steps.map((step) => step.product),
        total: steps.length });
    }
    else if (section === "collections") for (const c of draft.collections) add(`collection:${c.id}`, c.name, pick(c.product_ids));
    // Her own offers; NatureCare's that she shows stay in the gallery's own «عروض محدودة» rail.
    else if (section === "offers" && mode === "customer") add("offers", OWN_OFFERS_TITLE, pick([...own.keys()]));
  }
  const base = { ...catalog, products, categories };
  return { home: { ...base, collections: [] }, list: { ...base, collections }, tiles, rails, lines: byId, routines };
}

/** «تسعير جماعي»: the profit each option of a category gets from one rule, for the options that have none yet or are above
 *  their ceiling (a profit she already saved within it is kept). Amounts are whole pounds, never above the ceiling. */
export type BulkRule = { kind: "half" } | { kind: "full" } | { kind: "amount"; amount: number };
export function bulkProfits(lines: ShowcaseLine[], category: string, rule: BulkRule, open?: ReadonlySet<string>) {
  const out: { id: string; amount: number }[] = [];
  for (const line of lines) {
    if (line.category_id !== category || line.status === "hidden") continue;
    const skus = line.skus.length ? line.skus : [{ id: line.id, max_profit: line.max_profit, profit: line.profit, ok: line.status === "ready" }];
    for (const sku of skus) {
      if (rule.kind !== "amount" && open?.has(sku.id)) continue;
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
