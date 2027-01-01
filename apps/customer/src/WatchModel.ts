import { optionPrice, storeOfferOn, liveDeals, type OpenStore, type StoreProduct } from "./model.ts";

// No account, contact, cart, coordinates or address details. One observed public
// price/quantity, at a named service area, on this browser. Never scheduled push.
export type WatchArea = { area: string; name: string; provinceName: string };
export type Watch = {
  code: string; shop: string; area: string; place: string; id: string; option: string | null; name: string;
  kind: "stock" | "quantity" | "price"; target: number; deal?: string; at?: number; ended?: boolean;
};
export const MAX_WATCHES = 40;
export const watchKey = (w: Pick<Watch, "code" | "area" | "id" | "option">) => JSON.stringify([w.code,w.area,w.id,w.option]);
const id = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0 && v.length <= 320;
const valid = (w: Watch) => !!w && typeof w.code === "string" && /^[A-Z0-9]{5,12}$/.test(w.code) && w.code !== "PREVIEW" &&
  id(w.area) && id(w.id) && (w.option === null || id(w.option)) && text(w.name) && text(w.shop) && text(w.place) &&
  ["price","quantity","stock"].includes(w.kind) && Number.isFinite(w.target) && w.target > 0 &&
  (w.kind === "price" || (Number.isSafeInteger(w.target) && w.target <= 99)) &&
  (w.kind !== "quantity" || text(w.deal)) && (w.kind !== "stock" || w.target === 1) &&
  (w.at == null || (Number.isSafeInteger(w.at) && w.at > 0 && w.at < 8.64e15)) &&
  (w.ended == null || typeof w.ended === "boolean");

export function readWatches(raw: string | null): Watch[] {
  if (!raw || raw.length > 100000) return [];
  try {
    const list: Watch[] = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const found = new Set<string>();
    return list.filter(w => {
      if (!valid(w) || found.has(watchKey(w))) return false;
      found.add(watchKey(w));
      return true;
    }).slice(0, MAX_WATCHES);
  } catch { return []; }
}

function goals(store: OpenStore, p: StoreProduct, now: number) {
  const own = storeOfferOn(store, p.id, now);
  return [...(own ? [{ ...own, owner: "seller" }] : []), ...liveDeals(p, now).map(d => ({ ...d, owner: "company" }))]
    .filter(d => d.kind === "bundle" || d.kind === "gift" || d.kind === "multibuy")
    .map(d => ({ deal: JSON.stringify([d.owner, d.id, d.kind]), kind: d.kind, id: d.id, owner: d.owner,
      qty: (d.buy_qty ?? 1) + (d.kind === "multibuy" ? d.get_qty ?? 1 : 0) }))
    .filter(g => Number.isSafeInteger(g.qty) && g.qty > 0 && g.qty <= 99);
}

// No rule from a stale screen, product name, another colour or a guessed default.
function reading(store: OpenStore, area: string, p: StoreProduct, option: string | null, now: number) {
  if (store.store.code === "PREVIEW" || store.stockArea !== area || p.is_demo || p.price == null) return null;
  const sku = p.options.find(o => o.id === option);
  if (option ? !sku : p.options.length > 0) return null;
  const limit = (sku ?? p).order_limit;
  const price = optionPrice(store, p, sku, now);
  if (limit == null || !Number.isSafeInteger(limit) || limit < 0 || price == null || !Number.isFinite(price)) return null;
  return { limit, price, sku };
}

export function watchFor(store: OpenStore, area: WatchArea, p: StoreProduct, option: string | null, now = Date.now()): Watch | null {
  const r = reading(store, area.area, p, option, now);
  if (!r) return null;
  const goal = goals(store, p, now).find(g => g.qty > r.limit);
  const w: Watch = {
    code: store.store.code, shop: store.store.display_name, area: area.area, place: [area.provinceName,area.name].filter(Boolean).join(" · "),
    id: p.id, option, name: p.name + (r.sku ? " · " + r.sku.value : ""),
    ...(goal ? { kind: "quantity", target: goal.qty, deal: goal.deal } :
      r.limit === 0 ? { kind: "stock", target: 1 } : { kind: "price", target: r.price })
  };
  return valid(w) ? w : null;
}

/** A one-time observation, never a promise that stock is reserved. Replacing a
 * promotion, even with a lower threshold, cannot satisfy the old subscription. */
export function observeWatches(list: Watch[], store: OpenStore, area: string, now = Date.now()) {
  const alerts: Watch[] = [];
  let changed = false;
  const rows = list.map(w => {
    if (w.at || w.ended || w.area !== area || w.code !== store.store.code) return w;
    const p = store.products.find(p => p.id === w.id);
    const r = p && reading(store, area, p, w.option, now);
    if (!p || !r) return w;
    if (w.kind === "quantity") {
      const rule = goals(store, p, now).find(g => g.deal === w.deal && g.qty === w.target);
      if (!rule) { changed = true; return { ...w, ended: true }; }
      if (rule.owner === "company") {
        const terms = store.stockTerms?.[w.option ?? w.id];
        const term = rule.kind === "multibuy" ? terms?.multibuy : rule.kind === "bundle" ? terms?.bundle : terms?.gift;
        if (!term || term.id !== rule.id || !(term.pieces > 0)) return w;
      }
    }
    if (w.kind === "price" ? r.limit < 1 || Math.round(r.price * 100) >= Math.round(w.target * 100) ||
      !!(p.offer?.ends_at && Date.parse(p.offer.ends_at) <= now) : r.limit < w.target) return w;
    const hit = { ...w, at: now };
    alerts.push(hit);
    changed = true;
    return hit;
  });
  return { rows: changed ? rows : list, alerts };
}
