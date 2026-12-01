import type { Item } from "./model";
import type { PersonalContext } from "./personalOrders";

// Messages the owner asked for, word for word.
export const balanceNotice = "سيتم خصم ثمن هذا الطلب من رصيدك المالي.";
export const balanceShort = "لا يمكن إتمام طلبك، رصيدك الحالي لا يكفي لإتمام الطلب.";

/** Instant check against the role prices the server returned with the context (the server re-checks at review and submit). */
export function balanceEstimate(context: Pick<PersonalContext, "available" | "products" | "areas">, cart: Pick<Item, "product_id" | "qty">[], area: string) {
  const items = cart.reduce((sum, line) => sum + (context.products.find((p) => p.id === line.product_id)?.price ?? 0) * line.qty, 0);
  const fee = area ? context.areas.find((a) => a.id === area)?.delivery_fee ?? null : null;
  const total = items + (fee ?? 0);
  return { items, fee, total, available: context.available, short: total > context.available, remaining: context.available - total };
}
