// What the customer saves on the offers (owner, 8 December 2026): the customer's usual price of every piece she will
// receive, less what she actually pays for those pieces after the offers, before the shipping and delivery fees. One
// rule for the marketer's cart (an estimate from the catalogue) and the order's review (the server's quote).
//
// A line's usual unit price is its offer's `regular_unit_price` (the regular price with the marketer's profit, as the
// server sends it on a discount, a 2+1 half-price piece and a bundle's part). A free piece (role «free»: 1+1, 2+1, a gift
// product, the basket gift) arrives at 0 with a regular price of 0, so its usual price is its product's usual price in the
// same order (the line that sells it), else the catalogue's (`regularOf`). Each benefit counts once: the free piece is
// counted on its own line only, never again from the offer's details; a bundle's saving is in the price of its parts;
// a paid piece of 1+1 sells at its usual price and saves nothing. The basket tier's order discount (`orderDiscount`) is
// part of what is paid for the pieces; its free delivery is not (fees are left out).
// Pure, tested in apps/marketer/tests/savings.test.ts.

export type SavingsLine = { product_id?: string | null; qty: number; unit_price: number; offer?: unknown };

const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN);
const record = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : null);
const cents = (n: number) => Math.round(n * 100) / 100;

/** The customer's usual unit price of each product a line sells (not a free piece): its regular price, else its price. */
export function usualPrices(lines: readonly SavingsLine[]) {
  const usual = new Map<string, number>();
  for (const line of lines) {
    const offer = record(line.offer);
    if (!line.product_id || offer?.role === "free" || usual.has(line.product_id)) continue;
    const regular = num(offer?.regular_unit_price), unit = num(line.unit_price);
    const value = Number.isFinite(regular) && regular > 0 ? Math.max(regular, Number.isFinite(unit) ? unit : 0) : unit;
    if (Number.isFinite(value) && value > 0) usual.set(line.product_id, value);
  }
  return usual;
}

/** Σ (usual price − price paid) × pieces, plus the order discount; never below 0. */
export function customerSavings(lines: readonly SavingsLine[], { regularOf, orderDiscount = 0 }: {
  /** The customer's usual unit price of a product no line sells (the catalogue's), for a free piece of another product. */
  regularOf?: (productId: string) => number | undefined;
  /** The basket tier's discount off the products (the quote's `discount`). */
  orderDiscount?: number;
} = {}) {
  const usual = usualPrices(lines);
  let total = 0;
  for (const line of lines) {
    const offer = record(line.offer), qty = num(line.qty), unit = num(line.unit_price);
    if (!(qty > 0) || !Number.isFinite(unit)) continue;
    const regular = offer?.role === "free"
      ? (line.product_id ? usual.get(line.product_id) ?? regularOf?.(line.product_id) : undefined)
      : num(offer?.regular_unit_price);
    if (regular != null && Number.isFinite(regular) && regular > unit) total += (regular - unit) * qty;
  }
  const off = num(orderDiscount);
  if (Number.isFinite(off) && off > 0) total += off;
  return cents(total);
}
