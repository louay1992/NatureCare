import { cleanProductName } from "../../../packages/naturecare-ui/src/productName.ts";
// The customer's cart, one per store, kept on her device (no account needed to fill it). Pure: the screens hand it the
// store as the server sends it, and it says what changed since the customer last looked (a product withdrawn, an option
// gone or sold out, a new price), so nothing in the cart is ever silently different from the store.
//
// The prices kept here are what she saw when she added each line, so a change can be named. What an order costs is the
// server's to say (customer_quote_order, stage 3); the cart's total is an estimate and says so.
import { optionPrice, pictureOf, productOffers, storeOfferOn, type OpenStore, type StoreProduct, type StoreRoutine } from "./model.ts";

export const CART_VERSION = 1;
export const MAX_LINES = 40;
export const DEFAULT_MAX_QTY = 20;

export type CartLine = {
  product_id: string; option_id: string | null; qty: number;
  /** The price of one piece when it was added (or last saw it). */
  price: number; name: string; option?: string; image?: string;
  /** The offer she saw on it, so its end can be told. `buy`: the pieces her seller's own offer asks for one free. */
  offer?: LineOffer;
};
export type LineOffer = { label: string; free: boolean; buy?: number };
/** A line the store stopped selling, kept aside for a week: a product hidden and shown again (an event does it within
 *  minutes) comes back to her cart with the count and option she chose. */
export type AsideLine = CartLine & { since: number };
export const ASIDE_MS = 7 * 86400_000;
export type Cart = { v: typeof CART_VERSION; code: string; lines: CartLine[]; updated_at: number; aside?: AsideLine[] };

export const emptyCart = (code: string, now = Date.now()): Cart => ({ v: CART_VERSION, code, lines: [], updated_at: now });
export const lineKey = (l: Pick<CartLine, "product_id" | "option_id">) => `${l.product_id}:${l.option_id ?? ""}`;
export const cartCount = (cart: Cart) => cart.lines.reduce((n, l) => n + l.qty, 0);
export const cartTotal = (cart: Cart) => cart.lines.reduce((n, l) => n + l.qty * l.price, 0);

/** The most pieces of a product one order takes: the catalogue's limit, or the store's default. */
export const catalogLimit = (product: Pick<StoreProduct, "max_order_qty">) =>
  product.max_order_qty && product.max_order_qty > 0 ? Math.min(product.max_order_qty, 99) : DEFAULT_MAX_QTY;

/** A selected area's paid limit is distinct from the seller's order limit.
 * Keep the latter for stored carts, so a temporary local shortage never shrinks a saved line. */
export function maxQty(product: Pick<StoreProduct, "max_order_qty" | "order_limit">) {
  return Math.min(catalogLimit(product), product.order_limit ?? Infinity);
}
export function orderLimit(product: StoreProduct, optionId?: string | null) {
  const option = optionId ? product.options.find(o => o.id === optionId) : null;
  if (optionId && !option) return 0;
  if (!(option ? option.available : product.available)) return 0;
  return Math.min(maxQty(product), option?.order_limit ?? Infinity);
}

/** A cart read back from storage: anything that is not a cart of this store (an old version, another store, a broken
 *  value) starts an empty one instead of failing. */
export const readCart = (raw: string | null | undefined, code: string, now = Date.now()): Cart => storedCart(raw, code, now) ?? emptyCart(code, now);
/** The same, telling an empty cart she left from no cart at all. */
export function storedCart(raw: string | null | undefined, code: string, now = Date.now()): Cart | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Cart>;
    if (value?.v !== CART_VERSION || value.code !== code || !Array.isArray(value.lines)) return null;
    const whole = (l: CartLine | null | undefined): l is CartLine => !!l && typeof l.product_id === "string" && Number.isInteger(l.qty) && l.qty > 0
      && typeof l.price === "number" && typeof l.name === "string";
    const lines = value.lines.filter(whole).slice(0, MAX_LINES).map(l => ({ ...l, name: cleanProductName(l.name) }));
    const aside = Array.isArray(value.aside) ? value.aside.filter((l) => whole(l) && typeof l.since === "number").slice(0, MAX_LINES) : [];
    return { v: CART_VERSION, code, lines, updated_at: typeof value.updated_at === "number" ? value.updated_at : now, ...(aside.length ? { aside } : {}) };
  } catch {
    return null;
  }
}

export type CartAction =
  | { type: "add"; line: CartLine; max: number }
  | { type: "set"; key: string; qty: number; max: number }
  | { type: "remove"; key: string }
  /** «تراجع»: a removed line comes back where it was. Added again meanwhile, it stays as she left it. */
  | { type: "restore"; line: CartLine; at: number }
  /** A change previewed against a specific cart must not overwrite edits from another tab or a newer quote. */
  | { type: "replace"; cart: Cart; expected?: Cart }
  | { type: "clear" };

export function cartReducer(cart: Cart, action: CartAction, now = Date.now()): Cart {
  const touch = (lines: CartLine[]): Cart => ({ ...cart, lines, updated_at: now });
  switch (action.type) {
    case "add": {
      if (action.max < 1 || !Number.isSafeInteger(action.line.qty)) return cart;
      const key = lineKey(action.line);
      const at = cart.lines.findIndex((l) => lineKey(l) === key);
      if (at < 0) {
        if (cart.lines.length >= MAX_LINES) return cart;
        return touch([...cart.lines, { ...action.line, qty: Math.min(Math.max(1, action.line.qty), action.max) }]);
      }
      if (cart.lines[at].qty >= action.max) return cart;
      const lines = [...cart.lines];
      lines[at] = { ...lines[at], ...action.line, qty: Math.min(lines[at].qty + action.line.qty, action.max) };
      return touch(lines);
    }
    case "set": {
      if (!Number.isSafeInteger(action.qty) || (action.qty > 0 && action.max < 1)) return cart;
      if (action.qty <= 0) return touch(cart.lines.filter((l) => lineKey(l) !== action.key));
      return touch(cart.lines.map((l) => (lineKey(l) === action.key ? { ...l, qty: Math.min(action.qty, action.max) } : l)));
    }
    case "remove": return touch(cart.lines.filter((l) => lineKey(l) !== action.key));
    case "restore": {
      if (cart.lines.some((l) => lineKey(l) === lineKey(action.line)) || cart.lines.length >= MAX_LINES) return cart;
      const lines = [...cart.lines];
      lines.splice(Math.min(Math.max(0, action.at), lines.length), 0, action.line);
      return touch(lines);
    }
    case "replace": return action.expected && action.expected !== cart ? cart : action.cart;
    case "clear": {
      const { aside: _dropped, ...rest } = touch([]);
      return rest;
    }
  }
}

/** The offer that decides what she gets with a product: her discount, or the free piece (her seller's, else NatureCare's). */
function offerOn(store: OpenStore, product: StoreProduct, now: number): LineOffer | undefined {
  const offers = productOffers(store, product, now), free = offers.find((o) => o.nudge && o.nudge.kind !== "half");
  if (free) return { label: free.label, free: true, ...(free.source === "own" ? { buy: free.nudge!.buy_qty } : {}) };
  const own = offers.find((o) => o.source === "own");
  return own && { label: own.label, free: false };
}

/** How long until the first offer on something in her cart runs out: the page then looks at the cart again. */
export function nextOfferEnd(cart: Cart, store: OpenStore, now = Date.now()): number | null {
  const inCart = new Set(cart.lines.map((l) => l.product_id));
  const left = store.products.filter((p) => inCart.has(p.id)).flatMap((p) => productOffers(store, p, now))
    .flatMap((o) => (o.ends_at ? [Date.parse(o.ends_at) - now] : [])).filter((ms) => ms > 0);
  return left.length ? Math.min(...left) : null;
}

/** A cart line for a product and one of its options, at what it costs now. */
export function lineFor(store: OpenStore, product: StoreProduct, optionId: string | null, qty = 1, now = Date.now()): CartLine | null {
  const option = optionId ? product.options.find((o) => o.id === optionId) : undefined;
  if (optionId && !option) return null;
  const price = optionPrice(store, product, option, now);
  if (price == null) return null;
  const line: CartLine = { product_id: product.id, option_id: option?.id ?? null, qty, price, name: cleanProductName(product.name) };
  const image = pictureOf(product, option);
  if (option) line.option = option.value;
  if (image) line.image = image;
  const offer = offerOn(store, product, now);
  if (offer) line.offer = offer;
  return line;
}

/** The option a product is added with when the customer did not choose one: the first one on sale. */
export function defaultOption(product: StoreProduct) {
  return product.options.find((o) => o.available) ?? null;
}

export type CartChange =
  | { key: string; name: string; kind: "withdrawn" }
  | { key: string; name: string; kind: "back"; option?: string }
  | { key: string; name: string; kind: "option_gone"; option?: string }
  | { key: string; name: string; kind: "sold_out"; option?: string }
  | { key: string; name: string; kind: "price"; from: number; to: number; ended?: true }
  | { key: string; name: string; kind: "offer"; from: string; to?: string }
  | { key: string; name: string; kind: "capped"; to: number };

/** The cart against the store as it is now. Withdrawn products and options leave the order (kept aside, and back with their
 *  count if the store sells them again), sold-out ones stay (marked,
 *  so the customer can choose another option) but are not counted, prices follow the store, and the count follows its limit. */
export function reconcile(cart: Cart, store: OpenStore, now = Date.now()): { cart: Cart; changes: CartChange[]; soldOut: string[] } {
  const byId = new Map(store.products.map((p) => [p.id, p]));
  const changes: CartChange[] = [];
  const soldOut: string[] = [];
  const lines: CartLine[] = [];
  const held = cart.aside ?? [];
  const inCart = new Set(cart.lines.map(lineKey));
  const returned = held.filter((l) => now - l.since < ASIDE_MS && !inCart.has(lineKey(l)) && sold(store, byId.get(l.product_id), l, now));
  const back = new Set(returned.map(lineKey));
  const aside = held.filter((l) => now - l.since < ASIDE_MS && !inCart.has(lineKey(l)) && !back.has(lineKey(l)));
  for (const { since: _since, ...line } of returned) changes.push({ key: lineKey(line), name: byId.get(line.product_id)!.name, kind: "back", ...(line.option ? { option: line.option } : {}) });
  const away = (line: CartLine) => { aside.push({ ...line, since: now }); };
  for (const line of [...cart.lines, ...returned.map(({ since: _since, ...l }): CartLine => l)]) {
    const key = lineKey(line);
    const product = byId.get(line.product_id);
    if (!product) { changes.push({ key, name: line.name, kind: "withdrawn" }); away(line); continue; }
    const option = line.option_id ? product.options.find((o) => o.id === line.option_id) : undefined;
    if (line.option_id && !option) { changes.push({ key, name: product.name, kind: "option_gone", option: line.option }); away(line); continue; }
    if (!line.option_id && product.options.length > 0) { changes.push({ key, name: product.name, kind: "option_gone" }); continue; }
    const available = option ? option.available : product.available;
    if (!available) soldOut.push(key);
    const price = optionPrice(store, product, option, now);
    if (price == null) { changes.push({ key, name: product.name, kind: "withdrawn" }); away(line); continue; }
    const was = line.offer, offer = offerOn(store, product, now);
    let next: CartLine = { ...line, name: product.name, option: option?.value ?? line.option, image: pictureOf(product, option) ?? line.image };
    if (offer) next.offer = offer; else delete next.offer;
    // The free piece is the product's, whatever its options: its end is told once.
    if (was?.free && was.label !== offer?.label && !changes.some((c) => c.kind === "offer" && c.key.startsWith(line.product_id)))
      changes.push({ key, name: product.name, kind: "offer", from: was.label, ...(offer?.free ? { to: offer.label } : {}) });
    if (price !== line.price) { changes.push({ key, name: product.name, kind: "price", from: line.price, to: price, ...(was && !was.free && !offer && price > line.price ? { ended: true as const } : {}) }); next = { ...next, price }; }
    const max = catalogLimit(product);
    if (next.qty > max) { changes.push({ key, name: product.name, kind: "capped", to: max }); next = { ...next, qty: max }; }
    lines.push(next);
  }
  const same = changes.length === 0 && aside.length === held.length && lines.every((l, i) => l.name === cart.lines[i].name && l.image === cart.lines[i].image && l.option === cart.lines[i].option
    && l.offer?.label === cart.lines[i].offer?.label && l.offer?.buy === cart.lines[i].offer?.buy);
  const { aside: _held, ...rest } = cart;
  return { cart: same ? cart : { ...rest, lines, updated_at: now, ...(aside.length ? { aside } : {}) }, changes, soldOut };
}

/** Whether the store sells this very line again: its product, its option, at a price. */
function sold(store: OpenStore, product: StoreProduct | undefined, line: CartLine, now: number): boolean {
  if (!product) return false;
  const option = line.option_id ? product.options.find((o) => o.id === line.option_id) : undefined;
  if (line.option_id ? !option : product.options.length > 0) return false;
  return optionPrice(store, product, option, now) != null;
}

/** Sold-out lines are kept but left out of what is counted and ordered. */
export const orderableTotal = (cart: Cart, soldOut: string[]) =>
  cart.lines.filter((l) => !soldOut.includes(lineKey(l))).reduce((n, l) => n + l.qty * l.price, 0);

export type RoutineAdd = { cart: Cart; added: string[]; skipped: { name: string; why: string }[] };

/** «أضف الروتين»: one piece of each step that is on sale, in its first available option; a step already in the cart is
 *  left as it is (not doubled). Says what it added and what it left out, and why. */
export function addRoutine(cart: Cart, store: OpenStore, routine: StoreRoutine, now = Date.now()): RoutineAdd {
  const byId = new Map(store.products.map((p) => [p.id, p]));
  const added: string[] = [];
  const skipped: { name: string; why: string }[] = [];
  let next = cart;
  for (const step of routine.steps) {
    const product = byId.get(step.product_id);
    if (!product) continue;
    if (next.lines.some((l) => l.product_id === product.id)) { skipped.push({ name: product.name, why: "في السلة من قبل" }); continue; }
    const option = product.options.length ? defaultOption(product) : null;
    if ((product.options.length && !option) || (!product.options.length && !product.available)) { skipped.push({ name: product.name, why: "نفد حالياً" }); continue; }
    const line = lineFor(store, product, option?.id ?? null);
    if (!line) { skipped.push({ name: product.name, why: "غير متاح الآن" }); continue; }
    const before = next.lines.length;
    next = cartReducer(next, { type: "add", line, max: orderLimit(product, line.option_id) }, now);
    if (next.lines.length === before) { skipped.push({ name: product.name, why: "السلة ممتلئة" }); continue; }
    added.push(product.name);
  }
  return { cart: next, added, skipped };
}

/** The words for a change, as a line in the cart's notice. */
export function changeText(change: CartChange, money: (n: number) => string) {
  const what = "option" in change && change.option ? `${change.name} (${change.option})` : change.name;
  switch (change.kind) {
    case "back": return `${what}: عاد إلى المعرض، فأعدناه إلى السلة بالعدد نفسه.`;
    case "withdrawn": return `${change.name}: لم يعد في المعرض، فأزلناه من السلة.`;
    case "option_gone": return `${what}: هذا الخيار لم يعد متاحاً، فأزلناه. يمكن اختيار خيار آخر من صفحة المنتج.`;
    case "sold_out": return `${what}: نفد حالياً.`;
    case "offer": return change.to ? `${change.name}: تغيّر العرض من «${change.from}» إلى «${change.to}».`
      : `${change.name}: انتهى عرض «${change.from}»، ولم يعد معه شيء مجاني.`;
    case "price": return change.ended ? `${change.name}: انتهى الخصم، فصار السعر ${money(change.to)} بدل ${money(change.from)}.` : `${change.name}: تغيّر السعر من ${money(change.from)} إلى ${money(change.to)}.`;
    case "capped": return `${change.name}: الحد الأعلى ${change.to} قطعة في الطلب، فعدّلنا العدد.`;
  }
}

/** Whether the store's offer on a line's product is the kind that adds a free piece (shown in the cart as a note). */
export const freePieceOffer = (store: OpenStore, productId: string) => {
  const o = storeOfferOn(store, productId);
  return o && (o.kind === "bundle" || o.kind === "gift") ? o : undefined;
};
