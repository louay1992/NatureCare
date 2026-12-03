import { digits, type Place, type Product } from "../model.ts";

export type PricingLine = { product_id: string; name: string; qty: number; price: number; max_profit: number };
export type PricingRequest = {
  id: string;
  order_id: string;
  order_no: number;
  customer_name: string;
  status: string;
  captain: string;
  created_at: string;
  note?: string | null;
  items: PricingLine[];
};

export function pricingProduct(line: PricingLine): Product {
  return {
    id: line.product_id, name: line.name, price: line.price, max_profit: line.max_profit,
    category_id: "", description: "", max_order_qty: null, media: [],
  };
}

export type PickupPreference = { mode: "last" | "none" | "fixed"; area?: string };

export function readPickupPreference(value?: Partial<PickupPreference>): PickupPreference {
  if (value?.mode === "fixed" && typeof value.area === "string") return { mode: "fixed", area: value.area };
  return { mode: value?.mode === "none" ? "none" : "last" };
}

export function suggestedArea(prefs: PickupPreference, places: Place[], lastArea?: Place | null) {
  const area = prefs.mode === "fixed" ? prefs.area : prefs.mode === "last" ? lastArea?.id : undefined;
  return places.find((place) => place.id === area);
}

/** The amount as typed (Arabic or Latin digits, optional thousands commas, up to two decimals), before any check of
 *  the balance: the pump meter reads it to show what stays available, or by how much it goes over. */
export function typedAmount(text: string): number | null {
  const formatted = digits(text.trim()).replaceAll("٬", ",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(formatted)) return null;
  const amount = Number(formatted.replaceAll(",", ""));
  return Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}

export function pickupAmount(text: string, balance: number, minimum: number, fee: number) {
  const amount = typedAmount(text);
  if (amount == null || amount <= fee || amount < minimum || amount > balance) return undefined;
  return amount;
}

/** The quarter and half quick picks: rounded down to the thousand, offered only when they make a valid pickup. The
 *  pump meter marks where each leaves the gauge, labelled with `mark`. */
export function pickupPresets(balance: number, minimum: number, fee: number) {
  return ([[0.25, "ربع المتاح", "¼"], [0.5, "نصف المتاح", "½"]] as const)
    .map(([share, label, mark]) => ({ share, label, mark, amount: Math.floor((balance * share) / 1000) * 1000 }))
    .filter(({ amount }) => amount >= Math.max(minimum, fee + 1));
}

export type PickupAmountProblem =
  | { kind: "over"; by: number } | { kind: "minimum"; minimum: number } | { kind: "fee"; fee: number } | { kind: "unreadable" };

/** Why a typed amount cannot be taken, one cause at a time (null when it can, or when nothing is typed yet). Over the
 *  balance comes first: it is what the pump meter shows. */
export function pickupAmountProblem(text: string, balance: number, minimum: number, fee: number): PickupAmountProblem | null {
  if (!text.trim()) return null;
  const amount = typedAmount(text);
  if (amount == null) return { kind: "unreadable" };
  if (amount > balance) return { kind: "over", by: (Math.round(amount * 100) - Math.round(balance * 100)) / 100 };
  if (amount < minimum) return { kind: "minimum", minimum };
  if (amount <= fee) return { kind: "fee", fee };
  return null;
}

export function netPickup(amount: number, fee: number) {
  return (Math.round(amount * 100) - Math.round(fee * 100)) / 100;
}
