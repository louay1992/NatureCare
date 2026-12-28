import { gainAt, tierOf, type SellerDesk } from "./desk.ts";

export type Source = "0" | "1" | "2" | "custom" | "zero";
export type ItemDesk = {
  book?: SellerDesk["book"];
  pref?: SellerDesk["prefs"][string];
  busy?: boolean;
  problem?: string;
  retry?: () => void;
  guard: ExitGuard;
  pin: () => void;
  unsure: boolean;
  save: (source: Source, amount: number) => Promise<boolean>;
};

export function itemRates(book: ItemDesk["book"], price: number, ceiling: number) {
  const cap = Number.isInteger(price) ? Math.floor(ceiling) : ceiling;
  return (
    book?.percent.map((p, index) => {
      const rate = p.values[tierOf(p.limits, price)];
      const gain = gainAt(price, rate);
      const name = p.name === "بيع أسرع" ? "بيع سريع" : p.name === "توازن" ? "متوازن" : p.name;
      return { name, key: String(index) as Source, amount: Math.min(cap, gain), capped: gain > cap, rate };
    }) ?? []
  );
}

export function indexForX(x: number, width: number, count = 4) {
  return Math.max(0, Math.min(count - 1, Math.floor((count * (width - x)) / Math.max(width, 1))));
}
export type ExitGuard = { current: null | ((next: () => void) => boolean) };
export function hasEdit(picked: Source | undefined, profit: number | null, pref: ItemDesk["pref"]) {
  return !!picked && (pref?.[0] !== profit || pref?.[4] !== picked);
}
