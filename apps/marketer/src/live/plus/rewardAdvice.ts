import type { Item } from "../model";
import type { PersonalItem } from "../personalOrders";
import { usableReward, type RewardVoucher } from "./rewardVoucherModel.ts";
import { withBasketGift } from "../../../../../packages/naturecare-ui/src/basket.ts";

export type AdviceInput = {
  channel: "customer" | "personal";
  items: (Item | PersonalItem)[];
  area?: string;
  province?: string;
  team?: string | null;
  gift?: string | null;
  selected?: string | null;
};
export type Advice = {
  status: "ready" | "near" | "provisional";
  voucher: RewardVoucher;
  missing: number;
} | { status: "offer" | "coverage" | "product" | "over" | "unavailable" };

export function adviceRequest({ channel, items, area, province, team, gift, selected }: AdviceInput) {
  // A wheel sale/gift is already a separate, explicit product allocation. Never suggest another coupon on it.
  if (!items.length || selected?.includes(":")) return null;
  const lines = channel === "personal" ? items.map(({ product_id, qty, offer }) => ({
    product_id, qty, ...(offer === false ? { offer: false as const } : {}),
  })) : items;
  return {
    p_channel: channel, p_area: area || null, p_province: province || null,
    p_team: channel === "personal" ? team || null : null, p_selected: selected || null,
    p_items: withBasketGift(lines, gift),
  };
}

/** Re-check the displayed entitlement when the sheet is open across expiry or a change of channel. */
export function currentAdvice(hint: Advice | null, channel: AdviceInput["channel"], selected?: string | null, now = Date.now()): Advice | null {
  if (!hint || !("voucher" in hint)) return hint;
  if (selected && hint.voucher.id !== selected) return null;
  if (!usableReward(hint.voucher, channel, now)) return selected ? { status: "unavailable" } : null;
  return hint;
}

export function rewardSaleLine(cart: Item[], sale: Item) {
  const line = cart.find(i => i.product_id === sale.product_id);
  if (line && line.qty !== sale.qty) return { status: "adjust" } as const;
  return line ? { status: "existing" } as const : { status: "add", line: sale } as const;
}
