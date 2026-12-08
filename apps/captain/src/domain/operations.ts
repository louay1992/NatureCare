// Pure rules for the captain 3.x operations: restored orders, private sales, line edits and cash withdrawals.
// The server stays the authority; these helpers only shape what the screens show before a request is sent.
import type { CatalogProduct, Order, Withdrawal } from "./types";
import { money } from "./model.ts";
import { editMin, followItems, isFreeItem, productOffer, saleLine } from "./offers.ts";

export const PRIVATE_SOURCE = "captain_sale";
const open = ["assigned", "in_delivery", "no_answer", "closed", "other"];

export function isPrivate(order: Pick<Order, "order_source">) {
  return order.order_source === PRIVATE_SOURCE;
}
export function isRestored(order: Pick<Order, "restored_at" | "status">) {
  return Boolean(order.restored_at) && (order.status === "assigned" || order.status === "new");
}
/** Open private sales, newest first: the "my private orders" section shows only while this list is not empty. */
export function privateOpen(orders: Order[]) {
  return orders
    .filter((o) => isPrivate(o) && !["delivered", "cancelled", "returned"].includes(o.status))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
export function canHandOff(order: Order) {
  return order.order_source !== "personal_wallet" && open.includes(order.status) && !isPrivate(order);
}
export function canEditItems(order: Order) {
  return order.order_source !== "personal_wallet" && open.includes(order.status) && !isPrivate(order);
}
export function canRestore(order: Order) {
  return order.order_source !== "personal_wallet" && order.status === "cancelled" && !isPrivate(order);
}

/** Ceiling of the captain's own profit on one unit: like a marketer without a team margin. */
export function privateMaxProfit(p: Pick<CatalogProduct, "admin_price" | "profit_cap">) {
  if (p.profit_cap == null) return 0;
  return Math.trunc(Number(p.admin_price) * Number(p.profit_cap)) / 100;
}

export interface CartLine {
  product: CatalogProduct;
  qty: number;
  profit: number;
}
export function cartProblem(lines: CartLine[], withProfit: boolean, now = Date.now()): string | null {
  if (!lines.length) return "أضف منتجًا واحدًا على الأقل";
  for (const l of lines) {
    if (!Number.isInteger(l.qty) || l.qty < 1) return `راجع كمية ${l.product.name}`;
    if (l.qty > l.product.available) return `المتاح من ${l.product.name} ${l.product.available} فقط`;
    if (l.product.max_order_qty && l.qty > l.product.max_order_qty)
      return `الحد الأعلى لـ ${l.product.name} في الطلب ${l.product.max_order_qty}`;
    // A bundle at its condition (phase 5) takes no discount: the discount's limits skip it, and his profit's cap is the
    // regular console price's (captain_sale_submit).
    const sale = saleLine(l.product, l.qty, 0, now);
    // A time-limited discount's limits, in the server's words (offer_check_qty).
    const deal = sale.bundle ? undefined : productOffer(l.product, now)?.offer;
    if (deal?.max_per_order != null && l.qty > deal.max_per_order) return `حد العرض «${deal.title}» ${deal.max_per_order} قطع في الطلب الواحد`;
    if (deal?.remaining != null && l.qty > deal.remaining) return `بقي من العرض «${deal.title}» ${deal.remaining} قطع فقط`;
    const profit = withProfit ? l.profit : 0;
    if (!Number.isFinite(profit) || profit < 0 || Math.round(profit * 100) !== profit * 100)
      return `راجع ربح ${l.product.name}`;
    const max = privateMaxProfit(sale.bundle ? { admin_price: sale.unit, profit_cap: l.product.profit_cap } : l.product);
    if (profit > max)
      return deal ? `ربحك يتجاوز سقف ${l.product.name} بسعر العرض (${money(max, "")})` : `ربحك يتجاوز سقف ${l.product.name}`;
  }
  return null;
}
/** `giftPicked`: a basket gift is picked, so every line sells at its regular console price (owner, 8 December 2026). */
export function cartTotals(lines: CartLine[], withProfit: boolean, giftPicked = false) {
  let total = 0,
    owed = 0,
    profit = 0,
    pieces = 0;
  for (const l of lines) {
    // A bundle at its condition (phase 5): the regular console price with his profit; the free pieces cost nothing.
    const sale = saleLine(l.product, l.qty, withProfit ? l.profit : 0, Date.now(), giftPicked);
    total += (sale.unit + sale.profit) * l.qty;
    owed += sale.unit * l.qty;
    profit += sale.profit * l.qty;
    pieces += l.qty;
  }
  return { total, owed, profit, pieces };
}
export function cartPayload(lines: CartLine[], withProfit: boolean) {
  return lines
    .map((l) => ({ product_id: l.product.id, qty: l.qty, profit: withProfit ? l.profit : 0 }))
    .sort((a, b) => a.product_id.localeCompare(b.product_id));
}

/** What one added unit costs the customer on this order, or null when it waits for the marketer's approval. */
export function addedUnitPrice(order: Order, p: CatalogProduct): number | null {
  if (order.order_source !== "marketer_app") return Number(p.admin_price);
  if (!p.marketer) return null;
  return p.marketer.saved_profit == null ? null : Number(p.marketer.price) + Number(p.marketer.saved_profit);
}

export interface EditLine {
  product_id: string;
  name: string;
  qty: number;
  unit_price: number | null;
  existing: boolean;
  /** The least the line may keep: an offer's condition when it brings free pieces (phase 5); absent: 1. */
  min?: number;
}
/** The order's sold lines as an edit names them. Free pieces (phase 5) are never part of it: the server makes them
 *  follow the paid quantity, and they are shown read-only. */
export function editLines(order: Order): EditLine[] {
  const byProduct = new Map<string, EditLine>();
  // The reduced pieces of a half-price offer and a bundle's line beside its product (8 December 2026) follow their
  // product: counting them in its quantity would add pieces on save.
  const follow = new Set(followItems(order));
  for (const i of order.order_items) {
    if (isFreeItem(i) || follow.has(i)) continue;
    const key = i.product_id || i.id;
    const prev = byProduct.get(key);
    if (prev) prev.qty += Number(i.qty);
    else
      byProduct.set(key, {
        product_id: key,
        name: i.products?.name || "منتج",
        qty: Number(i.qty),
        unit_price: Number(i.unit_price),
        existing: true,
        ...(editMin(i) > 1 ? { min: editMin(i) } : {}),
      });
  }
  return [...byProduct.values()];
}
export function editSummary(order: Order, draft: EditLine[]) {
  const before = new Map(editLines(order).map((l) => [l.product_id, l]));
  const changes: string[] = [];
  let pending = 0;
  for (const l of draft) {
    const b = before.get(l.product_id);
    if (!b) {
      changes.push(`+ ${l.name} ×${l.qty}`);
      if (l.unit_price == null) pending += 1;
    } else if (b.qty !== l.qty) changes.push(`${l.name} ${b.qty}←${l.qty}`);
  }
  for (const b of before.values()) if (!draft.some((l) => l.product_id === b.product_id)) changes.push(`− ${b.name} ×${b.qty}`);
  const known = draft.reduce((sum, l) => sum + (l.unit_price == null ? 0 : l.unit_price * l.qty), 0);
  // A basket tier on the order (stage C2): the net total holds while nothing changes; a change makes the server recount
  // the tier at the console prices (it stays while the basket reaches it, lapses below, and an edit never adds one).
  const off = order.offer && typeof order.offer === "object" ? Number(order.discount ?? 0) + Number(order.delivery_discount ?? 0) : 0;
  // The reduced pieces and the bundles count at their price while nothing changes; a change makes the server price them again.
  const follow = followItems(order);
  const kept = changes.length ? 0 : follow.reduce((sum, i) => sum + Number(i.unit_price) * Number(i.qty), 0);
  return { changes, pending, itemsTotal: known + kept, total: known + kept + Number(order.delivery_fee || 0) - (changes.length ? 0 : off),
    recount: (off > 0 || follow.length > 0) && changes.length > 0 };
}
/** The order's free pieces in a few words: «ماء الورد ×2، زيت الأرغان ×1». */
export function freeItemsLabel(order: Order) {
  return order.order_items.filter(isFreeItem).map((i) => `${i.products?.name || "منتج"} ×${Number(i.qty)}`).join("، ");
}
/** The same changes as rows for «مراجعة التعديل» (before ← after), each one keyed so it can be undone on its own.
 *  `dropGifts`: the captain's «إزالة الهدية» (server 20261207110000), one row for every free piece of the order. */
export function editChangeList(order: Order, draft: EditLine[], dropGifts = false): { key: string; label: string; before: string; after: string }[] {
  const before = editLines(order);
  const out: { key: string; label: string; before: string; after: string }[] = [];
  for (const b of before) {
    const now = draft.find((l) => l.product_id === b.product_id);
    if (!now) out.push({ key: "line:" + b.product_id, label: b.name, before: `× ${b.qty}`, after: "أُزيل" });
    else if (now.qty !== b.qty) out.push({ key: "line:" + b.product_id, label: b.name, before: `× ${b.qty}`, after: `× ${now.qty}` });
  }
  for (const l of draft) if (!before.some((b) => b.product_id === l.product_id)) out.push({ key: "line:" + l.product_id, label: l.name, before: "غير موجود", after: `جديد × ${l.qty}` });
  const gifts = dropGifts ? freeItemsLabel(order) : "";
  if (gifts) out.push({ key: "gifts", label: "القطع المجانية", before: gifts, after: "تُزال" });
  return out;
}
/** The draft with one reviewed change taken back: a product's quantity restored, a removed one returned, an added one dropped. */
export function undoEditLine(order: Order, draft: EditLine[], key: string): EditLine[] {
  const id = key.replace(/^line:/, "");
  const original = editLines(order).find((l) => l.product_id === id);
  if (!original) return draft.filter((l) => l.product_id !== id);
  return draft.some((l) => l.product_id === id) ? draft.map((l) => (l.product_id === id ? { ...l, qty: original.qty } : l)) : [...draft, original];
}
export function editProblem(draft: EditLine[]): string | null {
  if (!draft.length) return "لإزالة كل المنتجات استخدم إلغاء الطلب";
  if (draft.some((l) => !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 10000)) return "الكمية يجب أن تكون عددًا صحيحًا";
  return null;
}

/** Custody must cover the full amount (the net paid plus the captain's fee). */
export function withdrawalCheck(w: Pick<Withdrawal, "amount">, custody: number) {
  const missing = Math.max(0, Number(w.amount) - Number(custody || 0));
  return { allowed: missing === 0, missing };
}
export const withdrawalStages = {
  in_progress: "في الطريق",
  no_answer: "لم تردّ",
  closed: "هاتفها مغلق",
  other: "ملاحظة",
} as const;
