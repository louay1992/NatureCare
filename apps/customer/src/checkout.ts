// The pure side of signing in and ordering (docs/customer-app-plan.ar.md, phase 3): the cart kept on the device meets the
// cart kept on her account, a phone is written the one way the server keeps it, an attempt keeps one key until it gives
// an order, and a changed price is told as «before → after». No screen, no network: the screens and tests share it.
import { cartReducer, emptyCart, lineFor, lineKey, catalogLimit, type Cart, type CartLine } from "./cart.ts";
import type { OpenStore } from "./model.ts";

/** A line as the server keeps a cart (customer_cart_save) and prices it (customer_quote_order). */
export type ServerItem = { product_id: string; option_id?: string | null; qty: number; price?: number };

/** What to send for a cart: the lines that can be ordered (a sold-out line waits in the cart, outside the order). */
export function serverItems(cart: Cart, soldOut: readonly string[] = [], withPrice = true): ServerItem[] {
  return cart.lines.filter((l) => !soldOut.includes(lineKey(l))).map((l) => {
    const item: ServerItem = { product_id: l.product_id, option_id: l.option_id, qty: l.qty };
    if (withPrice) item.price = l.price;
    return item;
  });
}

/** The same lines and counts, in any order and at any price. */
export const sameItems = (a: readonly ServerItem[], b: readonly ServerItem[]) => {
  const of = (items: readonly ServerItem[]) => items.map((i) => `${i.product_id}:${i.option_id ?? ""}=${i.qty}`).sort().join();
  return of(a) === of(b);
};

/** Her account's cart and the one on this device, as one: every line of either, the larger count where both have it.
 *  A line the store no longer sells is left out (the store says what it sells now). */
export function mergeCarts(local: Cart, saved: readonly ServerItem[], store: OpenStore, now = Date.now()): Cart {
  let cart = { ...local, lines: [...local.lines] };
  const byId = new Map(store.products.map((p) => [p.id, p]));
  for (const item of saved) {
    const product = byId.get(item.product_id);
    if (!product) continue;
    const line = lineFor(store, product, item.option_id ?? null, item.qty);
    if (!line) continue;
    const key = lineKey(line);
    const here = cart.lines.find((l) => lineKey(l) === key);
    if (here) {
      if (item.qty > here.qty) cart = cartReducer(cart, { type: "set", key, qty: item.qty, max: catalogLimit(product) }, now);
    } else {
      cart = cartReducer(cart, { type: "add", line, max: catalogLimit(product) }, now);
    }
  }
  return cart.lines.length === local.lines.length && cart.lines.every((l, i) => l === local.lines[i]) ? local : cart;
}

/** The two again after they had already met, when her account was saved from elsewhere meanwhile. `base` is what both held
 *  then: a line only one of them changed is as that one left it, so a count she lowered or a line she took out does not
 *  come back; changed on both, the larger count. */
export function meetCart(local: Cart, saved: readonly ServerItem[], base: readonly ServerItem[], store: OpenStore, now = Date.now()): Cart {
  const keyOf = (item: ServerItem) => lineKey({ product_id: item.product_id, option_id: item.option_id ?? null });
  const counts = (items: readonly ServerItem[]) => new Map(items.map((item) => [keyOf(item), item.qty]));
  const then = counts(base), there = counts(saved);
  const untouched = (l: CartLine) => then.get(lineKey(l)) === l.qty && there.get(lineKey(l)) !== l.qty;
  const kept = local.lines.some(untouched) ? { ...local, lines: local.lines.filter((l) => !untouched(l)), updated_at: now } : local;
  return mergeCarts(kept, saved.filter((item) => then.get(keyOf(item)) !== item.qty), store, now);
}

/** A cart from the server alone (a new device, or the other person's device after she signed out). */
export const cartFromServer = (code: string, saved: readonly ServerItem[], store: OpenStore, now = Date.now()) =>
  mergeCarts(emptyCart(code, now), saved, store, now);

/** A Syrian mobile as the server keeps it (09XXXXXXXX), from what she typed: spaces, +963, 00963, Arabic digits. Null when
 *  it is not one. */
export function syrianMobile(typed: string): string | null {
  const digits = typed.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-()]/g, "");
  const local = digits.replace(/^(\+|00)963/, "0").replace(/^9(\d{8})$/, "09$1");
  return /^09\d{8}$/.test(local) ? local : null;
}

/** One order attempt: the same key while the same order is being confirmed (a lost reply or a second tap sends the same
 *  key, and the server answers with the order it already placed), a new key for anything else. */
export type Attempt = { key: string; content: string };
export function attemptFor(previous: Attempt | null, content: string, newKey: () => string): Attempt {
  return previous && previous.content === content ? previous : { key: newKey(), content };
}

/** An order that went out and was never shown to her as placed: its answer was lost, or came after she had left the page.
 *  What went out is kept so the server can be asked whether it arrived (customer_order_answer). It is never sent again:
 *  when it did not arrive, she reviews and confirms a new one. Written on the device before it leaves, and gone once its
 *  answer has reached her; closing the page keeps it. */
export type SentAttempt = Attempt & { quote: string; payload: Record<string, unknown>; total: number;
  /** The lines that went out, and what she had filled in. */
  lines?: CartLine[]; draft?: OrderDraft;
  /** «أعد الطلب»: the old order these lines came from (they were never her cart), the comparison's quote it was confirmed
   *  from, and how many of its products her own cart held when it went out (lineKey → pieces). */
  reorder?: string; base?: string; held?: Record<string, number>;
  /** The store's name, for an order asked about from another store. */
  seller?: string;
  /** The order it gave, when the answer came after she had left. */
  answered?: string };
/** Such an attempt and the store it was sent from. */
export type LostAttempt = SentAttempt & { code: string };
export type OrderDraft = { province: string; area: string; door: boolean; form: ContactForm };
/** Kept under the account that sent it (its opaque id), so it is asked about by that person only. */
export const keepAttempt = (code: string, user: string, attempt: SentAttempt) => JSON.stringify({ v: 1, code, user, attempt });
type KeptAttempt = { v?: number; code?: string; user?: string; attempt?: SentAttempt } | null;
/** Read back for the account signed in only; anything else, or a broken value, is no attempt. */
export function readAttempt(raw: string | null | undefined, user: string): LostAttempt | null {
  try {
    const value = JSON.parse(raw || "null") as KeptAttempt;
    const a = value?.attempt;
    return value?.v === 1 && typeof value.code === "string" && value.user === user && a && typeof a.key === "string" && typeof a.content === "string"
      && typeof a.quote === "string" && !!a.payload && typeof a.payload === "object" && typeof a.total === "number" ? { ...a, code: value.code } : null;
  } catch {
    return null;
  }
}

/** The kept attempt, now that its order is known though she was not there to see it. Null: another took its place. */
export function answeredAttempt(raw: string | null | undefined, user: string, key: string, order: string): string | null {
  const a = readAttempt(raw, user);
  if (a?.key !== key) return null;
  const { code, ...attempt } = a;
  return keepAttempt(code, user, { ...attempt, answered: order });
}

/** Signing out leaves nothing of her account on the device, yet an order she never saw placed must still be asked about
 *  when she is back, or it becomes a second one. What stays says nothing of her: the attempt's own key, the store and the
 *  total, under her account's opaque id; no name, phone, address or product. Null: nothing to keep. */
export function attemptAfterSignOut(raw: string | null | undefined): string | null {
  let user: string | undefined;
  try { user = (JSON.parse(raw || "null") as KeptAttempt)?.user; } catch { return null; }
  const a = user ? readAttempt(raw, user) : null;
  return a && keepAttempt(a.code, user!, { key: a.key, content: "", quote: "", payload: {}, total: a.total,
    ...(a.reorder ? { reorder: a.reorder } : {}), ...(a.answered ? { answered: a.answered } : {}) });
}

/** Which of her unseen orders to ask about before another leaves: this store's first, then any other's (her account may
 *  have moved since, and the same products can go out again from here). `raws`: all the device holds. `known`: the order
 *  her comparison already told her of. */
export function lostAmong(raws: readonly (string | null)[], code: string, user: string, known?: string): LostAttempt | null {
  const hers = raws.flatMap((raw) => { const a = readAttempt(raw, user); return a && !(a.answered && a.answered === known) ? [a] : []; });
  return hers.find((a) => a.code === code) ?? hers[0] ?? null;
}

/** An order's lines as her cart holds them, for an attempt that no longer has its own (kept over a sign-out): a line of
 *  the same product and count. */
export const orderedOf = (cart: Cart, lines: readonly { product_id: string; qty: number; free?: boolean }[]): CartLine[] =>
  cart.lines.filter((c) => lines.some((l) => !l.free && l.qty === c.qty && (l.product_id === c.product_id || l.product_id === c.option_id)));

/** Whether another tab changed this cart since it was read here. */
export const sameLines = (a: Cart, b: Cart) => {
  const of = (c: Cart) => c.lines.map((l) => `${lineKey(l)}=${l.qty}`).sort().join();
  return of(a) === of(b);
};

/** Whether the form she had filled in for a lost reorder still fits the confirmation on screen: the same comparison, or a
 *  later one that goes to the same area. An area she chose since is what she wants now. */
export const draftStillFits = (sent: SentAttempt, now: { area: string; base: string }) => !!sent.draft && (sent.base === now.base || sent.draft.area === now.area);

/** The contents of a lost order (null: kept by an earlier build, without them), and whether her cart now holds anything else. */
export function lostOrder(cart: Cart, sent: SentAttempt): { lines: CartLine[] | null; edited: boolean } {
  if (!Array.isArray(sent.lines)) return { lines: null, edited: false };
  const counts = new Map(sent.lines.map((l) => [lineKey(l), l.qty]));
  return { lines: sent.lines, edited: cart.lines.length !== counts.size || cart.lines.some((l) => counts.get(lineKey(l)) !== l.qty) };
}

/** Whether she changed her cart since that order herself: a line the store hid meanwhile (kept aside) or ran out of is
 *  not her doing. */
export function editedSince(cart: Cart, sent: SentAttempt, soldOut: readonly string[]): boolean {
  const counts = new Map((sent.lines ?? []).map((l) => [lineKey(l), l.qty])), held = new Map([...(cart.aside ?? []), ...cart.lines].map((l) => [lineKey(l), l.qty]));
  return !!sent.lines && ([...counts].some(([key, qty]) => held.get(key) !== qty) || cart.lines.some((l) => !counts.has(lineKey(l)) && !soldOut.includes(lineKey(l))));
}

/** Her cart once a lost order turns out to have arrived: its lines leave, those the store hid since too (they would come
 *  back to the cart once shown again), and what she added or changed since stays. */
export function cartAfterOrder(cart: Cart, sent: readonly CartLine[], now = Date.now()): Cart {
  const counts = new Map(sent.map((l) => [lineKey(l), l.qty])), { aside, ...rest } = cart;
  const hers = (l: CartLine) => counts.get(lineKey(l)) !== l.qty, kept = aside?.filter(hers);
  return { ...rest, lines: cart.lines.filter(hers), updated_at: now, ...(kept?.length ? { aside: kept } : {}) };
}

/** How many of a reorder's products her own cart holds as it goes out, those kept aside included. */
export const heldOf = (cart: Cart, ordered: readonly CartLine[]): Record<string, number> => {
  const keys = new Set(ordered.map(lineKey));
  return Object.fromEntries([...(cart.aside ?? []), ...cart.lines].filter((l) => keys.has(lineKey(l))).map((l) => [lineKey(l), l.qty]));
};
/** Her cart without the lines of a reorder that arrived, as the server takes them out with the order. A line she added or
 *  changed after it went out (`held`: what the cart had then) is hers since, and stays. */
export function cartWithout(cart: Cart, ordered: readonly CartLine[], held?: Record<string, number>, now = Date.now()): Cart {
  const keys = new Set(ordered.map(lineKey)), { aside, ...rest } = cart;
  const hers = (l: CartLine) => !keys.has(lineKey(l)) || (!!held && held[lineKey(l)] !== l.qty), kept = aside?.filter(hers);
  return { ...rest, lines: cart.lines.filter(hers), updated_at: now, ...(kept?.length ? { aside: kept } : {}) };
}

/** Her cart once this order was placed, whichever way it went out. */
export const leftAfter = (cart: Cart, sent: Pick<SentAttempt, "lines" | "reorder" | "held">, now = Date.now()): Cart =>
  sent.reorder ? cartWithout(cart, sent.lines ?? [], sent.held, now) : cartAfterOrder(cart, sent.lines ?? [], now);

/** A reorder's lines with their names, to show what was sent: as the store sells them now, or as they were priced when it
 *  no longer shows one. */
export const sentLines = (store: OpenStore, items: readonly ServerItem[], priced: readonly QuoteLine[]): CartLine[] => items.map((item) => {
  const product = store.products.find((p) => p.id === item.product_id), option = item.option_id ?? null;
  const was = priced.find((l) => !l.free && l.product_id === (option ?? item.product_id));
  return (product && lineFor(store, product, option, item.qty))
    ?? { product_id: item.product_id, option_id: option, qty: item.qty, price: was?.unit_price ?? 0, name: was?.name ?? "منتج" };
});

/** A server reason, then what to do: each its own sentence, whatever ending the reason came with. */
export const reasonThen = (reason: string, next: string) => `${reason.trim().replace(/[.…]+$/u, "").trim()}. ${next}`;

/** A quote as the server shows it. */
export type QuoteLine = {
  product_id: string; name: string; qty: number; unit_price: number; regular_unit_price?: number; line_total: number;
  free?: boolean; offer?: { title?: string; kind?: string; buy_qty?: number }; company_offer?: { title?: string };
};
/** NatureCare's customer threshold the cart reached, and the next one with what is missing (20261217130000). */
export type QuoteThreshold = { title: string; min: number; kind: "percent" | "amount" | "none"; value: number; free_delivery: boolean;
  counted: number; discount?: number; delivery_discount?: number; missing?: number };
export type QuoteAnswer = {
  lines: QuoteLine[]; items_total: number; discount: number; total: number; payment_method?: string;
  offer?: QuoteThreshold; offer_next?: QuoteThreshold;
  /** NatureCare's free delivery with a product in her cart (20261217140000). */
  delivery_offer?: { title: string };
  delivery: { mode: "street" | "door"; fulfillment: string; area_fee: number; door_fee: number; officer_fee: number;
    collection_fee: number; discount: number; fee: number; shipping_company?: string };
};
/** What her offers saved her on this order: each line against its price before the offers (a free piece at its whole price),
 *  the threshold's discount and the delivery taken off. */
export function quoteSaving(q: Pick<QuoteAnswer, "lines" | "discount" | "delivery">): number {
  let saved = q.discount + q.delivery.discount;
  for (const l of q.lines) if (l.regular_unit_price != null) saved += Math.max(0, l.regular_unit_price * l.qty - l.line_total);
  return Math.round(saved);
}
export type Difference = { label: string; before: number | null; after: number | null };

/** Whether the server prices her cart otherwise than the store she sees: a price that moved, or a free piece her offer no
 *  longer gives. The store is then read again, and the cart says what changed. NatureCare's own offers are added by the
 *  quote alone, so a line under one is not compared. */
export function quoteDrifts(cart: CartLine[], lines: QuoteLine[]): boolean {
  return [...new Set(cart.map((l) => l.product_id))].some((id) => {
    const mine = cart.filter((l) => l.product_id === id), theirs = lines.filter((l) => l.product_id === id && !l.free);
    if (!theirs.length || theirs.some((l) => l.company_offer)) return false;
    const seen = mine.reduce((n, l) => n + l.price * l.qty, 0), asked = theirs.reduce((n, l) => n + l.line_total, 0);
    if (Math.abs(seen - asked) >= 0.01) return true;
    const buy = mine[0].offer?.buy;
    return !!buy && mine.reduce((n, l) => n + l.qty, 0) >= buy && !lines.some((l) => l.free);
  });
}

/** What changed between the quote she agreed to and the price now, in the order she reads a receipt. */
export function differences(before: QuoteAnswer, after: QuoteAnswer): Difference[] {
  const out: Difference[] = [];
  const key = (l: QuoteLine) => `${l.product_id}:${l.free ? "free" : "paid"}`;
  const was = new Map(before.lines.map((l) => [key(l), l]));
  const now = new Map(after.lines.map((l) => [key(l), l]));
  for (const [k, l] of now) {
    const old = was.get(k);
    const name = l.free ? `${l.name} (مجاناً)` : l.name;
    if (!old) out.push({ label: name, before: null, after: l.line_total });
    else if (old.unit_price !== l.unit_price || old.qty !== l.qty) out.push({ label: name, before: old.line_total, after: l.line_total });
  }
  for (const [k, l] of was) if (!now.has(k)) out.push({ label: l.free ? `${l.name} (مجاناً)` : l.name, before: l.line_total, after: null });
  if (before.delivery.fee !== after.delivery.fee) out.push({ label: "التوصيل", before: before.delivery.fee, after: after.delivery.fee });
  if (before.discount !== after.discount) out.push({ label: "الخصم", before: before.discount, after: after.discount });
  if (before.total !== after.total) out.push({ label: "الإجمالي", before: before.total, after: after.total });
  return out;
}

/** The contact part of an order, checked on the device the way the server checks it. */
export const GIFT_NOTE = "هدية ·";
export const NOTE_LIMIT = 500;
export type ContactForm = { name: string; phone: string; contactPhone: string; backupPhone: string; address: string; note: string;
  door: { street: string; building: string; floor: string; apartment: string; landmark: string } };
export type ContactErrors = Partial<Record<"name" | "phone" | "contactPhone" | "backupPhone" | "address" | "street" | "building" | "floor", string>>;

export function checkContact(form: ContactForm, { door, shipping }: { door: boolean; shipping: boolean }): ContactErrors {
  const errors: ContactErrors = {};
  const name = form.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 120) errors.name = "اكتب اسم المستلم.";
  if (!syrianMobile(form.phone)) errors.phone = "رقم موبايل سوري، مثل 0944123456.";
  if (form.contactPhone.trim() && !syrianMobile(form.contactPhone)) errors.contactPhone = "رقم موبايل سوري.";
  if (form.backupPhone.trim() && !syrianMobile(form.backupPhone)) errors.backupPhone = "رقم موبايل سوري.";
  if (!shipping && form.address.trim().length < 3) errors.address = "اكتب العنوان: الحي والشارع وأقرب معلم.";
  if (door) {
    if (form.door.street.trim().length < 3) errors.street = "الشارع.";
    if (!form.door.building.trim()) errors.building = "البناء.";
    if (!form.door.floor.trim()) errors.floor = "الطابق.";
  }
  return errors;
}

/** The contact as the server takes it (customer_submit_order). */
export function contactPayload(form: ContactForm) {
  const optional = (v: string) => (v.trim() ? syrianMobile(v) ?? v.trim() : undefined);
  return {
    recipient: { name: form.name.trim().replace(/\s+/g, " "), phone: syrianMobile(form.phone) ?? form.phone.trim() },
    contact_phone: optional(form.contactPhone), backup_phone: optional(form.backupPhone),
    address: form.address.trim(), note: form.note.trim() || undefined,
  };
}

/** One quote request (the lines, where they go, and how): a quote answers its own request only, so a new one waits for
 *  the server, and a quote she already has (from «أعد الطلب») is shown at once when the request is the same. `round`: a fresh start
 *  (after an order that never arrived) asks again even for the same request. */
export const quoteKey = (province: string, area: string, items: readonly ServerItem[], door: boolean, doorForm: ContactForm["door"], round = 0) =>
  JSON.stringify([province, area, JSON.stringify(items), door, door ? JSON.stringify(doorForm) : "", ...(round ? [round] : [])]);

/** The delivery choice as the quote takes it. */
export function deliveryOptions(door: boolean, form: ContactForm) {
  if (!door) return { delivery_mode: "street", payment_method: "cash" };
  const d = Object.fromEntries(Object.entries(form.door).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  return { delivery_mode: "door", payment_method: "cash", door_address: d };
}
