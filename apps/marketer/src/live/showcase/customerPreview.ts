import { holdingOffers, pinsOf, routinesOf, withDraftStatus, type ShowcaseState } from "../../../../../packages/naturecare-ui/src/showcase.ts";
import { readDealOffer, readDeliveryOffer } from "../../../../../packages/naturecare-ui/src/deals.ts";
import type { Catalog, Product } from "../model";
import { showcaseGallery, lineFor } from "./showcaseGalleryModel.ts";

// Only allow customer fields over the preview channel. Never serialize a whole
// seller record, catalogue row, draft, source price, session or offer check.
export function customerPreview(catalog: Catalog, state: ShowcaseState, edit: boolean, avatar?: string, coverPhoto?: string, images:Record<string,string|undefined>={}, focus?:{target:string;stamp:number}) {
  const { draft, offer_checks: checks = [] } = state;
  const lines = withDraftStatus(state.products, draft);
  const names = new Map(catalog.products.map(p => [p.id, p.name]));
  const view = showcaseGallery(catalog, lines, draft, "customer", "all", false, {
    checks, company: state.company_offers ?? [], name: id => names.get(id) ?? "",
  });
  const image = (p: Product) => p.media.filter(m => ["image", "video", "panorama", "spin360"].includes(m.kind))
    .map(({ kind, url, thumb, alt, frames }) => ({ kind, url, thumb, alt, frames }));
  const shown = new Map<string,string>();
  const products = view.home.products.flatMap(p => {
    const line = lineFor(view.lines, p);
    if (!line || line.customer_price == null) return [];
    shown.set(line.id, p.id);
    shown.set(p.id, p.id);
    if (p.family) shown.set(p.family.id, p.id);
    const options = (p.options ?? []).flatMap(o => {
      const sku = line.skus.find(s => s.id === o.id);
      if (!sku?.ok || sku.customer_price == null) return [];
      return [{ id: o.id, value: o.option_value, swatch: o.option_swatch, media: image(o), price: sku.customer_price, available: o.available !== false && o.available !== 0 }];
    });
    const f = p.free_offer, d = readDealOffer(p.deal_offer), delivery = readDeliveryOffer(p.delivery_offer);
    const deals = [
      ...(f && !f.id.startsWith("own:") && f.remaining !== 0 ? [{ id: f.id, title: f.title, kind: f.kind, buy_qty: f.buy_qty, get_qty: f.get_qty, gift_name: f.gift_name, ends_at: f.ends_at }] : []),
      ...(d ? [{ id: d.id, kind: "multibuy", title: d.title, buy_qty: d.buy_qty, get_qty: d.get_qty, discount_value: d.discount_value, ends_at: d.ends_at }] : []),
      ...(delivery ? [{ ...delivery, kind: "delivery" }] : []),
    ];
    const discount = p.offer && !p.offer.id.startsWith("own:") ? p.offer : null;
    return [{
      id: p.id, name: p.name, category_id: p.category_id, summary: p.summary, description: p.description,
      usage: p.usage, ingredients: p.ingredients, warnings: p.warnings,
      tags: p.tags ?? [], media: image(p), fresh: p.fresh, popular_rank: p.popular_rank, max_order_qty: p.max_order_qty,
      options, option_name: p.family?.option_name, available: !p.options?.length || options.some(o => o.available),
      price: line.customer_price, deals,
      regular_price: discount && p.regular_price != null ? line.customer_price + p.regular_price - line.price : null,
      offer: discount && { id: discount.id, discount_type: discount.discount_type, discount_value: discount.discount_value, ends_at: discount.ends_at },
    }];
  });
  const ids = (list: string[]) => list.flatMap(id => shown.get(id) ?? []);
  const { display_name, bio, welcome, cover, reply_hours } = draft.identity;
  const layout=draft.studio;
  const [where,key]=focus?.target.split(":")??[];
  const target=focus&&where==="product"?{...focus,target:"product:"+(shown.get(key)??"")}:focus;
  return { type: "shop-draft", edit, avatar, coverPhoto, focus:target, store: {
    ...(layout?{studio:{
      sections:layout.sections.map(b=>({...b,products:b.products?ids(b.products):undefined})),
      cats:layout.cats,ads:layout.ads.flatMap(({path,...a})=>{
        const dest=a.type==="product"?shown.get(a.dest):a.dest;
        return dest&&!a.hide?[{...a,dest,preview:path?images[path]:undefined}]:[];
      })}}:{}),
    status: "open", store: { code: "PREVIEW", display_name, bio, welcome, cover, reply_hours, revision: state.draft_revision },
    products, sections: draft.sections, category_order: draft.category_order,
    categories: view.home.categories.map(({ id, name }) => ({ id, name, image_url: catalog.categories.find(c => c.id === id)?.image_url })),
    pins: pinsOf(draft).flatMap(p => ids([p.id]).map(id => ({ id, note: p.note }))), picks: ids(draft.picks),
    collections: draft.collections.filter(c=>!layout?.hidden?.includes("collections:"+c.id)).map(c => ({ id: c.id, name: c.name, product_ids: ids(c.product_ids), cover: c.cover ? shown.get(c.cover) : undefined })),
    routines: routinesOf(draft).filter(r=>!layout?.hidden?.includes("routines:"+r.id)).map(r => ({ id: r.id, name: r.name, note: r.note,
      steps: r.steps.flatMap(s => ids([s.product_id]).map(product_id => ({ product_id, label: s.label }))) })).filter(r => r.steps.length >= 2),
    offers: holdingOffers(draft, checks).flatMap(o => {
      const gift = o.gift_product_id && shown.get(o.gift_product_id);
      if (o.paused || o.draft || (o.kind === "gift" && !gift)) return [];
      return ids([o.product_id]).map(product_id => ({ id: o.id, kind: o.kind, product_id, buy_qty: o.buy_qty, gift_product_id: gift,
        discount_type: o.discount_type, discount_value: o.discount_value, ends_at: o.ends_at }));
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
