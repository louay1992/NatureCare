// Shopper-side comparison in customer currency. There is no submitted order here.
// Only customer_quote_order (which also sees non-advertised offers) is authoritative.
import { lineKey, MAX_LINES, orderLimit, type Cart } from "./cart.ts";
import { liveDeals, optionPrice, storeOfferOn, type OpenStore, type StoreProduct } from "./model.ts";
import { bestThreshold, tierDiscount } from "./threshold.ts";
import { dealPieces } from "../../../packages/naturecare-ui/src/deals.ts";
import { cleanProductName } from "../../../packages/naturecare-ui/src/productName.ts";

export type Gift = { productId: string | null; optionId: string | null; name: string; qty: number };
const cents = (n: number) => Math.round(n * 100);
const productsIndex = new WeakMap<StoreProduct[], Map<string, StoreProduct>>();
function indexed(products: StoreProduct[]) {
  const cached = productsIndex.get(products);
  if (cached) return cached;
  const map = new Map(products.map(p => [p.id, p]));
  productsIndex.set(products, map);
  return map;
}

/** subtotal is the price of the paid lines after the published per-unit discounts.
 * discount contains only the additional quantity and basket discounts. The delivery
 * waiver applies to the area fee once, never to a shipping company or the door charge. */
export function quoteCart(store: OpenStore, cart: Cart, fee: number, extra = 0, now = Date.now(), shipping = false) {
  const byId = indexed(store.products);
  const blocked = new Set<string>(), seen = new Set<string>();
  const gifts: Gift[] = [];
  let pending = !store.stockArea, subtotal = 0, savings = 0, counted = 0, excluded = 0, freeDelivery = false;
  const inStock = new Map<string, { count: number; keys: Set<string> }>();
  const request = (id: string, qty: number, key: string) => {
    const demand = inStock.get(id) ?? { count: 0, keys: new Set<string>() };
    demand.count += qty;
    demand.keys.add(key);
    inStock.set(id, demand);
  };
  for (const line of cart.lines) {
    const p = byId.get(line.product_id), key = lineKey(line), qty = line.qty;
    const opt = p?.options.find(o => o.id === line.option_id);
    if (!p || p.is_demo || seen.has(key) || !Number.isSafeInteger(qty) || qty <= 0 ||
        (line.option_id ? !opt : !!p.options.length) || qty > orderLimit(p, line.option_id)) {
      blocked.add(key);
      continue;
    }
    seen.add(key);
    const price = optionPrice(store, p, opt, now);
    if (price == null || !Number.isFinite(price) || price < 0) { blocked.add(key); continue; }
    if (line.price !== price || (p.offer?.ends_at && Date.parse(p.offer.ends_at) <= now)) pending = true;
    const units = cents(price);
    subtotal += units * qty;
    if (!opt) request(p.id, qty, key);
    const own = storeOfferOn(store, p.id, now);
    const deals = liveDeals(p, now);
    const terms = store.stockTerms?.[opt?.id ?? p.id];
    const addGift = (kind: "bundle" | "gift", buy: number, get: number, giftId?: string, label?: string, cap = Infinity) => {
      if (![buy, get].every(v => Number.isSafeInteger(v) && v > 0)) { pending = true; return; }
      const n = Math.min(cap, Math.floor(qty / buy) * get);
      if (!n) return;
      if (kind === "bundle") {
        // This exact option's purchase limit already includes its own free pieces.
        gifts.push({ productId: p.id, optionId: line.option_id, name: cleanProductName(p.name) + (opt ? " · " + opt.value : ""), qty: n });
        return;
      }
      // A name is not an identity. Never infer a warehouse SKU from the gift label.
      const other = giftId && byId.get(giftId);
      if (other && !other.options.length) request(other.id, n, key);
      else pending = true;
      gifts.push({ productId: giftId ?? null, optionId: null, name: cleanProductName((other && other.name) || label || "هدية"), qty: n });
    };
    if (own?.kind === "bundle" || own?.kind === "gift")
      addGift(own.kind, own.buy_qty ?? 1, own.gift_qty ?? 1, own.gift_product_id);
    const free = deals.find(d => d.kind === "bundle" || d.kind === "gift");
    let freeGiven = false;
    if (free && (free.kind === "bundle" || free.kind === "gift")) {
      const rule = terms?.[free.kind];
      const exact = rule?.id === free.id && Number.isSafeInteger(rule.pieces) && rule.pieces >= 0;
      const before = gifts.length;
      addGift(free.kind, free.buy_qty ?? 1, free.get_qty ?? 1, exact ? rule.gift : free.gift_product_id, free.gift_name,
        exact ? rule.pieces : undefined);
      freeGiven = gifts.length > before;
    }
    const multi = deals.find(d => d.kind === "multibuy");
    let reduced = false;
    if (multi && !freeGiven) {
      const rule = terms?.multibuy;
      const n = dealPieces({ buy_qty: multi.buy_qty ?? 1, get_qty: multi.get_qty ?? 1, max_per_order: null, remaining: null }, qty);
      if (n && rule?.id === multi.id && Number.isSafeInteger(rule.pieces) && rule.pieces >= 0 &&
          Number.isFinite(rule.ordinary) && Number.isFinite(rule.reduced) && rule.reduced! >= 0 && rule.ordinary! >= rule.reduced!) {
        const discounted = Math.min(n, rule.pieces);
        if (discounted > 0) {
          reduced = true;
          subtotal += qty * (cents(rule.ordinary!) - units);
          savings += discounted * (cents(rule.ordinary!) - cents(rule.reduced!));
        }
      } else if (n) pending = true;
    }
    if (deals.some(d => d.kind === "delivery")) freeDelivery = true;
    if (!own && !p.offer && !(p.regular_price != null && p.regular_price > price) && !freeGiven && !reduced && !(fee > 0 && !shipping && deals.some(d => d.kind === "delivery")))
      counted += qty * units;
    else excluded++;
  }
  for (const [id, demand] of inStock) {
    const p = byId.get(id);
    if (p && demand.count > orderLimit(p)) for (const k of demand.keys) blocked.add(k);
  }
  const charged = !!seen.size;
  const delivered = charged && !shipping && !freeDelivery ? fee : 0;
  const threshold = { ...bestThreshold(store.thresholds ?? [], counted / 100, delivered), counted: counted / 100, excluded };
  const tier = threshold.reached;
  if (tier) savings += cents(tierDiscount(tier, counted / 100));
  const delivery = charged && (shipping || !(freeDelivery || tier?.free_delivery)) ? fee : 0;
  const door = charged && !shipping ? extra : 0;
  return {
    valid: !blocked.size && cart.lines.length <= MAX_LINES && cart.code === store.store.code &&
      [fee, extra].every(v => Number.isFinite(v) && v >= 0),
    threshold, subtotal: subtotal / 100, discount: savings / 100, delivery, extra: door, gifts, pending, blocked: [...blocked],
    free: charged && !shipping && (freeDelivery || !!tier?.free_delivery),
    total: (subtotal - savings + cents(delivery) + cents(door)) / 100,
  };
}
