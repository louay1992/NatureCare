import { date, money } from "./model.ts";
import { toWhom } from "./money-view.ts";
import type { Withdrawal, WithdrawalReceipt } from "./types.ts";

export type PickupAttempt = Pick<Withdrawal, "id" | "revision" | "request_no" | "name" | "amount" | "fee" | "net">;
export type PostedPickup = WithdrawalReceipt & { id?: string; revision?: number };

export function pickupAttempt({ id, revision, request_no, name, amount, fee, net }: Withdrawal): PickupAttempt {
  return { id, revision, request_no, name, amount, fee, net };
}

function cents(value: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return NaN;
  const n = Math.round(value * 100);
  return Number.isSafeInteger(n) && Math.abs(n / 100 - value) < 1e-8 ? n : NaN;
}

function sameTerms(w: PickupAttempt, r: Pick<WithdrawalReceipt, "request_no" | "name" | "amount" | "fee" | "net">) {
  return r.request_no === w.request_no && r.name === w.name &&
    cents(w.net) > 0 && cents(w.fee) >= 0 && cents(w.net) + cents(w.fee) === cents(w.amount) &&
    cents(r.amount) === cents(w.amount) && cents(r.fee) === cents(w.fee) && cents(r.net) === cents(w.net);
}

export function sameAttempt(w: PickupAttempt, other: PickupAttempt) {
  return w.id === other.id && w.revision === other.revision && sameTerms(w, other);
}

export function matchingReceipt(w: PickupAttempt, r: PostedPickup | null, recovered: boolean): r is PostedPickup {
  if (!r || !sameTerms(w, r) || !r.delivered_at || !Number.isFinite(Date.parse(r.delivered_at))) return false;
  // Older direct replies lack the two fields. A separate recovery read must always identify the posting.
  if ((recovered || r.id !== undefined) && r.id !== w.id) return false;
  if (w.revision !== undefined && (recovered || r.revision !== undefined) && r.revision !== w.revision + 1) return false;
  return cents(r.custody_after) >= 0 && cents(r.custody_before) - cents(r.custody_after) === cents(w.amount);
}

/** The receipt as he shares it: whom, how much and when. His custody and his wage are his own. */
export function pickupShareText(r: Pick<WithdrawalReceipt, "request_no" | "name" | "net" | "delivered_at">, currency: string) {
  return ["NatureCare، إيصال دفع", `طلب القبض ${r.request_no}`, `دفعت ${toWhom(r.name)} ${money(r.net, currency)}`, date(r.delivered_at)].filter(Boolean).join("\n");
}
