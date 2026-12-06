// A repeated order (server 20261206110000): another order not delivered yet has the same customer phone and the same
// products. The server sends the other orders' numbers as `duplicates: [{ order_no }]` on every order the captain, the
// marketer and the console read, with `trusted_customer` when two or more of the customer's other orders were
// delivered. These are the words both apps show, so they say it the same way.

type WithDuplicates = { duplicates?: ReadonlyArray<{ order_no?: unknown } | null> | null } | null | undefined;

/** The other orders' numbers: whole and positive, each once, smallest first. Anything else is ignored. */
export function duplicateNumbers(order: WithDuplicates): number[] {
  const list = Array.isArray(order?.duplicates) ? order!.duplicates! : [];
  const out = new Set<number>();
  for (const item of list) {
    const n = Number(item?.order_no ?? Number.NaN);
    if (Number.isInteger(n) && n > 0) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

const listed = (nos: readonly number[], mark: string) => nos.map((n) => mark + n).join(" و");

/** «طلب مكرر على النظام برقم #202» (the owner's words), every number listed. */
export function duplicateSentence(nos: readonly number[]): string {
  return nos.length ? "طلب مكرر على النظام برقم " + listed(nos, "#") : "";
}

/** The card's short form: «مكرر #202», «مكرر #202 و#205», then «مكرر مع 3 طلبات». */
export function duplicateShort(nos: readonly number[]): string {
  if (!nos.length) return "";
  return nos.length > 2 ? `مكرر مع ${nos.length} طلبات` : "مكرر " + listed(nos, "#");
}

/** What a screen reader says: the sentence with plain numbers (no «#»). */
export function duplicateSpoken(nos: readonly number[]): string {
  return nos.length ? "طلب مكرر على النظام برقم " + listed(nos, "") : "";
}

/** The owner's words for a customer who received two or more other orders (the console says the same). */
export const TRUSTED_CUSTOMER = "زبون دائم وموثوق";
export const TRUSTED_CUSTOMER_HINT = "استلم طلبين أو أكثر من قبل.";

/** Only the server's `true` counts: anything else, or an older server without the field, is not a trusted customer. */
export function isTrustedCustomer(order: { trusted_customer?: unknown } | null | undefined): boolean {
  return order?.trusted_customer === true;
}
