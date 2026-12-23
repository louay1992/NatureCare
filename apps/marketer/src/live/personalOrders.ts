import { supervisorApp } from "./variant";
import { withRewardVoucher, type RewardVoucherReceipt } from "./plus/rewardVoucherModel";
import type { LineOffer, PublicOffer } from "../../../../packages/naturecare-ui/src/offer.ts";
import { withoutConsent, type WaitConsent } from "./storefront/availability";
import { withBasketGift } from "../../../../packages/naturecare-ui/src/basket.ts";
import { rpc, ServerError } from "./api";
import { personalMissing, personalUnavailable } from "./personalAccess";
import type { Offer } from "./balance";
async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return await rpc<T>(name, args);
  } catch (e) {
    if (e instanceof ServerError && personalMissing(e))
      throw new ServerError(personalUnavailable, e.definitive, e.connection, e.status, e.code);
    throw e;
  }
}
// `offer: false`: she removed a free-piece offer from the line in the cart (phase 5); the balance quote sells it normally.
export /** `wait`: her consent to wait for supply (server 20261213100000), sent with the order only, never with the quote. */
type PersonalItem = { product_id: string; qty: number; offer?: false; wait?: WaitConsent };
export type PersonalContext = {
  enabled: boolean;
  name: string;
  phone: string;
  role: string;
  available: number;
  held: number;
  offers?: Offer[];
  team_id: string | null;
  teams: { id: string; name: string }[];
  // The live basket gift tiers, lowest first (20261207060000).
  basket_offers?: unknown;
  areas: {
    id: string;
    name: string;
    province_id: string;
    delivery_fee: number;
  }[];
  products: {
    id: string;
    name: string;
    description: string;
    price: number;
    image: string | null;
    max_order_qty: number | null;
    // A time-limited discount (20261207020000): price is then the discounted price, regular_price the price without it.
    regular_price?: number | null;
    offer?: PublicOffer | null;
  }[];
};
export type PersonalAccess = Omit<PersonalContext, "products" | "areas">;
export type PersonalQuote = {
  reward_voucher?: RewardVoucherReceipt | null;
  revision: string;
  items: {
    product_id: string;
    name: string;
    qty: number;
    unit_price: number;
    // The line's time-limited discount, with its regular unit price (20261207020000).
    offer?: LineOffer | null;
  }[];
  items_total: number;
  delivery_fee: number;
  discount?: number;
  delivery_discount?: number;
  offer?: Offer | null;
  offers_applied?: Offer[];
  total: number;
  available: number;
  remaining: number;
  // Where the basket stands toward a gift tier, in console prices (20261207060000; only while a tier is live).
  basket?: unknown;
};
export type PersonalPacket = {
  p_request: string;
  p_revision: string;
  p_team: string;
  p_area: string;
  p_customer: { name: string; phone: string; address: string; note: string };
  p_items: PersonalItem[];
  /** The basket gift she picked (20261207130000): sent inside p_items as {"basket_gift": product}. */
  basket_gift?: string;
  reward_voucher?: string;
};
export type PersonalOrder = {
  id: string;
  order_no: number;
  status: string;
  state: string;
  created_at: string;
  total: number;
  items_total: number;
  delivery_fee: number;
  discount?: number;
  delivery_discount?: number;
  customer_address: string;
  customer_name: string;
  customer_phone: string;
  items: { name: string; qty: number; unit_price: number; returned_qty?: number }[];
  returns?: {
    refunded: number;
    net_products: number;
    fee_retained: number;
    partial: boolean;
    history: { id: string; at: string; amount: number; note: string; restock: boolean;
      items: { name: string; qty: number; unit_price: number }[] }[];
  };
};
export const personalOrders = {
  context: (team?: string, supervisorSale = supervisorApp) =>
    call<PersonalContext>(
      supervisorSale && !team ? "supervisor_personal_order_context" : "personal_order_context",
      team ? { p_team: team } : {},
    ),
  /** The context without its products and areas: enough to know whether «طلب لنفسي» is open, for which team and with which
   *  offers. The full one is 1.7 MB, so only the cart and the personal shop, which list its products, read it. */
  access: async (supervisorSale = supervisorApp): Promise<PersonalAccess> => {
    try {
      return await rpc<PersonalAccess>("personal_order_access", { p_supervisor: supervisorSale });
    } catch (e) {
      // A server before 20261224012000 has only the full one.
      if (e instanceof ServerError && personalMissing(e)) return personalOrders.context(undefined, supervisorSale);
      throw e;
    }
  },
  quote: (team: string, area: string, items: PersonalItem[], gift?: string | null, voucher?: string | null) =>
    call<PersonalQuote>("personal_order_quote", {
      p_team: team,
      p_area: area,
      p_items: withRewardVoucher(withBasketGift(withoutConsent(items), gift), voucher),
    }),
  submit: ({ basket_gift: gift, reward_voucher: voucher, ...packet }: PersonalPacket) =>
    call<string>("personal_order_submit", { ...packet, p_items: withRewardVoucher(withBasketGift(packet.p_items, gift), voucher) }),
  list: () => call<PersonalOrder[]>("personal_order_list"),
  cancel: (order: string) =>
    call<void>("personal_order_cancel", { p_order: order }),
};
export function personalOrderState(state: string) {
  return (
    (
      {
        held: "محجوز من الرصيد",
        paid: "مدفوع من الرصيد",
        partially_refunded: "مرتجع جزئي · أُعيد ثمن القطع لرصيدك",
        released: "أُعيد الحجز لرصيدك",
        refunded: "أُعيد ثمن المنتجات لرصيدك",
      } as Record<string, string>
    )[state] ?? state
  );
}
