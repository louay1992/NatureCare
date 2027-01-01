import { lineKey, type CartLine } from "../cart.ts";
import { bill, preview, propose, resolve, withDelivery, type Context, type Picked } from "./ComparePricing.ts";

export type Extra = Picked & { qty:number };
export type Adjustment = { line:CartLine; available:number };

/** These are local proposals only. Never change a saved quantity on a stock refresh. */
export function shortages(c: Context) {
  const changes: Adjustment[] = [];
  for (const line of c.cart.lines) {
    const item = resolve(c.store,line);
    if (item && Number.isSafeInteger(item.limit) && item.limit >= 0 && item.limit < line.qty)
      changes.push({line,available:item.limit});
  }
  return changes;
}

/** All requested extras (or all identified shortages) are reviewed together, including triggered gifts and delivery. */
export function cartReview(c: Context, extras: Extra[] | "short") {
  const draft = preview(c);
  if (!draft && !withDelivery(c)) return null;
  const before = bill(c), cart = c.cart;
  if (!draft && before.pending) return null;
  let next = cart;
  if (extras === "short") {
    const changes = shortages(c);
    if (!changes.length) return null;
    const replacements = new Map(changes.map(({line,available}) => [lineKey(line),available]));
    const lines = cart.lines.flatMap(line => {
      const qty = replacements.get(lineKey(line));
      return qty == null ? [line] : qty === 0 ? [] : [{...line,qty}];
    });
    next = {...cart,lines,updated_at:Date.now()};
  } else {
    if (!before.valid || !extras.length || new Set(extras.map(lineKey)).size !== extras.length) return null;
    for (const item of extras) {
      const target = resolve(c.store,item);
      const proposal = target && propose({...c,cart:next},target,item.qty);
      if (!proposal) return null;
      next = proposal.next;
    }
  }
  const after = bill(c,next);
  if (!after.valid || (!draft && after.pending) || !Number.isFinite(after.total)) return null;
  const signature = JSON.stringify([c.store.store.code,c.area,c.fee,c.shipping,c.door,before,next.lines,after]);
  return {cart,next,before,after,signature};
}

export function reviewAgain(c: Context, extras: Extra[] | "short", previous: ReturnType<typeof cartReview>) {
  if (!previous || previous.cart !== c.cart) return null;
  const current = cartReview(c,extras);
  return current?.signature === previous.signature ? current.next : null;
}
