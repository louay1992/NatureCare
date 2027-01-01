import { hiddenOffersOf, orderedCategories, pinsOf, routinesOf, visibleInDraft, withDraftStatus, type ShowcaseState } from "../../../../../packages/naturecare-ui/src/showcase.ts";
import { readDealOffer, readDeliveryOffer } from "../../../../../packages/naturecare-ui/src/deals.ts";
import { liveFreeOffer } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";
import { cleanProductName } from "../../../../../packages/naturecare-ui/src/productName.ts";
import { isShowing } from "../../../../../packages/naturecare-ui/src/studio.ts";
import type { Catalog, Product } from "../model";
import { optionAvailable } from "../storefront/options.ts";
import { liveOffer } from "../storefront/offers.ts";
import { displayLine, displayOffers, type CustomerThreshold } from "./customerDisplay.ts";
import { lineFor } from "./showcaseGalleryModel.ts";

const imagesOf = (p: Product) => p.media.filter(m => ["image", "video", "panorama", "spin360"].includes(m.kind))
  .map(({ kind, url, thumb, alt, frames }) => ({ kind, url, thumb, alt: alt && cleanProductName(alt), frames }));

// Project the original catalogue, not cards already repriced for seller-side display.
// In particular a seller bundle must not overwrite an independent company gift or
// lead to a second discount in the customer renderer.
export function customerPreview(catalog: Catalog, state: ShowcaseState, edit: boolean, avatar?: string, coverPhoto?: string,
  images: Record<string, string | undefined> = {}, focus?: { target: string; stamp: number }, thresholds?: CustomerThreshold[], now = Date.now()) {
  const { draft, offer_checks: checks = [] } = state;
  const lines = new Map(withDraftStatus(state.products, draft).map(line => [line.id, line]));
  const always = new Set((state.company_offers ?? []).filter(o => o.everywhere).map(o => o.id));
  const muted = new Set(hiddenOffersOf(draft).filter(id => !always.has(id)));
  const shown = new Map<string, string>();
  const products = catalog.products.flatMap(p => {
    const source = lineFor(lines, p);
    if (!source || !visibleInDraft(source) || p.is_demo === true) return [];
    const selected = displayLine(source, p);
    if (!selected || selected.line.customer_price == null) return [];
    const { line, admitted } = selected;
    const options = (p.options ?? []).flatMap(o => {
      const price = admitted.get(o.id);
      if (price === undefined) return [];
      return [{ id: o.id, value: o.option_value, swatch: o.option_swatch, media: imagesOf(o), price, available: optionAvailable(o) }];
    });
    shown.set(line.id, p.id);
    shown.set(p.id, p.id);
    if (p.family) shown.set(p.family.id, p.id);
    const f = liveFreeOffer(p.free_offer, now);
    const d = readDealOffer(p.deal_offer, now);
    const delivery = readDeliveryOffer(p.delivery_offer, now);
    const deals = [
      ...(f && !muted.has(f.id) && (!f.starts_at || Date.parse(f.starts_at) <= now)
        ? [{ id: f.id, title: f.title, kind: f.kind, buy_qty: f.buy_qty, get_qty: f.get_qty, gift_name: cleanProductName(f.gift_name), ends_at: f.ends_at }] : []),
      ...(d && !muted.has(d.id) && d.remaining !== 0 ? [{ id: d.id, kind: "multibuy" as const, title: d.title, buy_qty: d.buy_qty, get_qty: d.get_qty, discount_value: d.discount_value, ends_at: d.ends_at }] : []),
      ...(delivery && !muted.has(delivery.id) ? [{ id: delivery.id, title: delivery.title, ends_at: delivery.ends_at, kind: "delivery" as const }] : []),
    ];
    const offer = liveOffer(p, now)?.offer;
    const discount = offer && !muted.has(offer.id) && offer.remaining !== 0 && (!offer.starts_at || Date.parse(offer.starts_at) <= now) ? offer : null;
    return [{
      id: p.id, name: cleanProductName(p.family?.name || p.name), category_id: p.category_id, unit: p.unit,
      summary: p.summary, description: p.description, usage: p.usage, ingredients: p.ingredients, warnings: p.warnings,
      tags: p.tags ?? [], media: imagesOf(p), fresh: p.fresh, popular_rank: p.popular_rank, max_order_qty: p.max_order_qty,
      options, option_name: p.family?.option_name, available: options.length ? options.some(o => o.available) : optionAvailable(p),
      price: selected.line.customer_price, deals,
      regular_price: discount && p.regular_price != null && p.regular_price > line.price
        ? Math.round((selected.line.customer_price + p.regular_price - line.price) * 100) / 100 : null,
      offer: discount && { id: discount.id, title: discount.title, discount_type: discount.discount_type, discount_value: discount.discount_value, ends_at: discount.ends_at },
    }];
  });
  const ids = (list: string[]) => [...new Set(list.flatMap(id => shown.get(id) ?? []))];
  const { display_name, bio, welcome, cover, reply_hours } = draft.identity;
  const categories = new Set(products.map(p => p.category_id));
  const available = new Set(products.filter(p => p.available).map(p => p.id));
  const stocked = new Set(products.filter(p => p.available).map(p => p.category_id));
  const layout = draft.studio;
  const blocks = layout?.sections.filter(b => !b.category || categories.has(b.category))
    .map(({ id, title, style, hide, custom, category, products }) => ({ id, title, style, hide, custom, category, products: products ? ids(products) : undefined }));
  const [where, key] = focus?.target.split(":") ?? [];
  const target = focus && where === "product" ? { stamp: focus.stamp, target: "product:" + (shown.get(key) ?? "") } : focus;
  const validations = new Map(checks.map(c => [c.id, c]));
  return { type: "shop-draft", edit, avatar, coverPhoto, focus: target, store: {
    ...(layout ? { studio: {
      sections: blocks,
      cats: layout.cats.filter(c => categories.has(c.id)).map(({ id, title, hide }) => ({ id, title, hide })),
      ads: layout.ads.flatMap(a => {
        const { id, title, brand, button, plain, type, image, x, y, start, end } = a;
        const dest = type === "product" ? shown.get(a.dest) : a.dest;
        if (!dest || !isShowing(a, now) || (type === "product" ? !available.has(dest) : type === "category"
          ? !stocked.has(dest) : !blocks?.some(b => b.id === dest && !b.hide))) return [];
        return [{ id, title, brand, button, plain, type, image, x, y, start, end, dest, preview: a.path ? images[a.path] : undefined }];
      }),
    } } : {}),
    status: "open", store: { code: "PREVIEW", display_name, bio, welcome, cover, reply_hours, revision: state.draft_revision },
    products, sections: draft.sections, category_order: draft.category_order.filter(id => categories.has(id)),
    ...(thresholds !== undefined ? { thresholds } : {}),
    categories: orderedCategories(catalog.categories, draft.category_order).filter(c => categories.has(c.id))
      .map(({ id, name }) => ({ id, name, image_url: catalog.categories.find(c => c.id === id)?.image_url })),
    pins: pinsOf(draft).flatMap(p => ids([p.id]).map(id => ({ id, note: p.note }))), picks: ids(draft.picks),
    collections: draft.collections.filter(c => !layout?.hidden?.includes("collections:" + c.id))
      .map(c => ({ id: c.id, name: c.name, product_ids: ids(c.product_ids), cover: c.cover ? shown.get(c.cover) : undefined }))
      .filter(c => c.product_ids.length > 0),
    routines: routinesOf(draft).filter(r => !layout?.hidden?.includes("routines:" + r.id)).map(r => ({ id: r.id, name: r.name, note: r.note,
      steps: r.steps.flatMap(s => ids([s.product_id]).map(product_id => ({ product_id, label: s.label }))) })).filter(r => r.steps.length >= 2),
    offers: displayOffers(draft, checks, new Set(shown.keys()), now).flatMap(o => {
      const check = validations.get(o.id);
      const gift = o.gift_product_id && shown.get(o.gift_product_id);
      return ids([o.product_id]).map(product_id => ({ id: o.id, kind: o.kind, product_id, buy_qty: o.buy_qty, gift_product_id: gift,
        discount_type: o.discount_type, discount_value: o.discount_value, ends_at: o.ends_at,
        offer_price: check?.offer_price, pieces: check?.pieces }));
    }),
  } };
}

export type PreviewAction = "identity" | "offers" | "collections" | "routines" | "arrange";
export type PreviewProps = {
  request?:number;
  controls?: {
    studio?:import("./studioModel").StudioProps;
    close: () => void; suspended: boolean; notice: string;
    switchEdit?: (edit: boolean) => void; manage?: () => void; review?: () => void; share?: () => void;
  };
  build: () => ReturnType<typeof customerPreview>; edit: boolean; action: (key: PreviewAction) => void };
export const isTool = (key: unknown): key is PreviewAction => typeof key === "string" && ["identity","offers","collections","routines","arrange"].includes(key);
