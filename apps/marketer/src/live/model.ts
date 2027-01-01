import type { RewardVoucherReceipt } from "./plus/rewardVoucherModel";
import type { OptionsPacket, OrderPayment } from "./storefront/checkoutOptions";
import type { LineOffer, PublicOffer } from "../../../../packages/naturecare-ui/src/offer.ts";
import type { FreeOffer } from "../../../../packages/naturecare-ui/src/freeOffer.ts";
import { expiredDiscount, liveOffer, priceRefreshMessage } from "./storefront/offers.ts";
import { normalizeSyrianMobileInput, validateSyrianMobile, type SyrianMobileOptions } from "./syrianMobile.ts";
import { preservesOriginalPhone } from "./phoneEditing.ts";
// `offer: false` asks the server to sell the line at its regular price, outside every offer (offers phase 2). The cart
// sends it when she removes a free-piece offer («إزالة العرض», phase 5, storefront/freeOffers.ts); «إعادة العرض» drops it.
/** `wait`: her consent to wait for supply at this destination and quantity (server 20261213100000): sent with the order
 *  as `item.wait`, dropped once the governorate, the area or the quantity changes (storefront/availability.ts). */
export type Item = { product_id: string; qty: number; profit: number; offer?: false; wait?: import("./storefront/availability").WaitConsent };
export type Customer = {
  name: string;
  phone: string;
  address: string;
  note: string;
};
export type Product = {
  unit?: string | null;
  is_demo?: boolean;
  available?: boolean | number | null;
  open_profit?: boolean;
  id: string;
  name: string;
  category_id: string;
  description: string;
  price: number;
  max_profit: number;
  max_order_qty: number | null;
  marketer_points?: number;
  point_campaigns?:{id:string;title:string;extra_points:number;ends_at:string}[];
  summary?: string;
  usage?: string;
  ingredients?: string;
  warnings?: string;
  tags?: string[];
  complements?: string[];
  alternatives?: string[];
  media: { kind: string; url: string; alt?: string; frames?: string[]; role?: string; thumb?: string | null; gallery?: string | null; width?: number | null; height?: number | null }[];
  // The automatic rankings (20261207010000): the place among «الأكثر طلباً» (1 = the most ordered; only the first
  // popular_count products have one) and whether it was first published within new_days («وصل حديثاً»). No sales
  // figures are sent. An older cached catalogue has neither: treat a missing one as no ranking (storefront/catalogue.ts).
  popular_rank?: number | null;
  fresh?: boolean;
  fresh_rank?: number | null;
  // A time-limited discount (20261207020000): `price` is then the discounted price, `regular_price` the price without
  // it, `max_profit` the lower cap at the discounted price, and the product earns no points (marketer_points 0, no point
  // campaigns). Read through storefront/offers.ts (liveOffer), never directly: an older server sends neither.
  regular_price?: number | null;
  offer?: PublicOffer | null;
  // Product options (20261207030000): a family's card (id = the family's first product, name = the family's title)
  // carries `family` and `options`, each option a full product document with its value, colour and whether it is in
  // stock. One price for every option. Read through storefront/options.ts, never directly.
  family?: { id: string; name: string; option_name: string } | null;
  options?: ProductOption[] | null;
  // A free-piece offer (20261207050000): «1+1», «2+1» or «هدية». The paid pieces are a normal sale at her price with her
  // profit and points (20261207120000); only the free pieces earn nothing. The discount, if any, stays in `offer` and
  // applies below the condition. Read through storefront/freeOffers.ts (productFree), never directly: an older server
  // sends none.
  free_offer?: FreeOffer | null;
  // The owner's new offers (20261208120000). `deal_offer`: «اشترِ قطعتين وخذ الثالثة بنصف السعر» (kind multibuy), read
  // through the kit's readDealOffer. `delivery_offer`: free delivery for any customer order with this product, read
  // through readDeliveryOffer. A clearance or the 24-hour offer is a style of `offer` (readOfferStyle). An older server
  // sends none of them.
  deal_offer?: unknown;
  delivery_offer?: unknown;
};
/** One option of a family: its own product (id, composed name «العنوان · القيمة», images, stock). */
export type ProductOption = Product & { option_value: string; option_swatch?: string | null; available?: boolean | number | null };
// A marketing collection chosen by the administration (its picks or a campaign in its window).
export type Collection = { id: string; name: string; description?: string; kind: "curated" | "campaign"; cover?: string | null; ends_at?: string | null; product_ids: string[] };
export type Place = {
  id: string;
  name: string;
  province_id?: string;
  delivery_fee?: number;
  image_url?: string | null;
};
// The windows behind the rankings, as the administration set them (days, and how many products are ranked).
export type Rankings = { new_count?: number; new_days: number; popular_days: number; popular_count: number };
export type Catalog = {
  price_guidance?: import("./storefront/priceGuidance").Rules;
  team_id?: string;
  team?: string;
  products: Product[];
  collections?: Collection[];
  rankings?: Rankings;
  categories: Place[];
  provinces: Place[];
  areas: Place[];
  // The live basket gift tiers, lowest first (20261207060000): read through the kit's readBasketTiers, never directly.
  basket_offers?: unknown;
  // The live tiers that take a discount off a customer order or waive its delivery (20261207150000): read through the
  // kit's readOrderTiers.
  order_offers?: unknown;
  // Today's 24-hour offer and the next one in the queue (readDailyDeals), and the bundles at her prices (readCombos)
  // (20261208110000, 20261208120000).
  daily_deals?: unknown;
  combos?: unknown;
};
export type Order = {
  id: string;
  order_no: number;
  status: string;
  /** What the captain's latest attempt came to (20261224032000): an address nobody opened is no_answer with this. */
  attempt_result?: "no_answer" | "phone_off" | "address_closed" | null;
  customer_name: string;
  customer_address: string;
  customer_note?: string | null;
  customer_phone: string;
  created_at: string;
  delivered_at?: string | null;
  status_at?: string | null;
  items_total?: number;
  delivery_fee: number;
  total: number;
  // The basket tier the order took and what it took off (20261207150000; total is already net): readOrderOffer.
  discount?: number;
  delivery_discount?: number;
  offer?: unknown;
  assignment_reason: string | null;
  area_id?: string | null;
  area?: string | null;
  province?: string | null;
  // returned_qty: pieces of a delivered order taken back by a partial return; qty stays as invoiced
  // (absent on a server before 20261205194500).
  // offer: the line's time-limited discount as sold (20261207020000), null without one.
  items: { product_id?: string; name: string; qty: number; returned_qty?: number; unit_price: number; profit: number; points_per_unit?: number | null; offer?: LineOffer | null }[];
  // The customer's money for the returned pieces, and each return receipt with her own reversed share (20261205194500).
  refunded_total?: number;
  returns?: OrderReturn[];
  // Discounts approved by the administration, taken from this order's profit (absent on an older server).
  adjustments?: { amount: number; reason: string; decided_at: string }[];
  // Door delivery and the payment method (absent on a server before 20261202150000).
  payment?: OrderPayment;
  // Repeated orders (20261206110000): other orders not delivered yet with the same customer phone and the same
  // products, by number only (absent on an older server).
  duplicates?: { order_no: number }[];
  // «زبون دائم وموثوق» (20261206110000): two or more of the customer's other orders were delivered.
  trusted_customer?: boolean;
};
// One return receipt: when, the pieces by product, and her own profit and points that went with them.
export type OrderReturn = { id: string; at: string; pieces: number; items: { name: string; qty: number }[]; profit: number; points: number };
export type Profile = {
  /** Optional for an older server. Tokens from the same authorized profile snapshot. */
  refs?: { home: string; places: string; studio: string; boundary: number | null; photos?: string; team?: string };
  /** Active assignment only in the independently authenticated supervisor build. */
  supervision?: import("./supervisor/data").SupervisorSession;
  name: string;
  role: string;
  team: string | null;
  membership: string | null;
  province: string | null;
  // Set after an administrator-assisted recovery until she picks her own password (absent on an older server).
  must_change_password?: boolean;
};
export type Quote = {
  reward_voucher?: RewardVoucherReceipt | null;
  revision: string;
  items_total: number;
  delivery_fee: number;
  total: number;
  // commerce_quote_order_v2: the area fee and the door fee inside delivery_fee, and the chosen method.
  area_fee?: number;
  door_fee?: number;
  delivery_mode?: "street" | "door";
  payment_method?: "cash" | "shamcash_cod" | "shamcash_prepaid";
  // 20261202200000: a shipping area names its fulfilment and company; delivery_fee is then the shipping fee.
  fulfillment?: "shipping";
  shipping_company?: string | null;
  // 20261202210000: a cash shipping order adds the company's collection fee (on products and shipping) to its total;
  // 0 when paid in advance, null when the company has no fee bands.
  collection_fee?: number | null;
  // product_id and offer since 20261207020000: the line's discount, with its regular unit price (her profit included).
  items: { product_id?: string; name: string; qty: number; unit_price: number; profit: number; price?: number; offer?: LineOffer | null }[];
  // Where the basket stands toward a gift tier, in console prices (20261207060000; only while a tier is live): read
  // through the kit's readBasket.
  basket?: unknown;
  // The basket tier's order discount and waived delivery (20261207150000; total is already net of both), the tier and the
  // next one with what is missing: read through the kit's readOrderOffer and readOrderOfferNext.
  discount?: number;
  delivery_discount?: number;
  offer?: unknown;
  offer_next?: unknown;
};
export type Submission = {
  p_service?: import("./storefront/expressLive").ServiceSelection;
  p_request: string;
  p_revision: string;
  p_province: string;
  p_area: string;
  p_customer: Customer;
  p_items: Item[];
  /** Delivery and payment choice; present only when the server offers it (sent through the v2 functions). */
  p_options?: OptionsPacket;
  /** The basket gift she picked in the review (20261207130000): sent inside p_items as {"basket_gift": product}. */
  basket_gift?: string;
  reward_voucher?: string;
};
export const statuses: Record<string, string> = {
  new: "بانتظار الإسناد",
  assigned: "أُسند للكابتن",
  in_delivery: "قيد التوصيل",
  no_answer: "لم يردّ الزبون",
  closed: "الهاتف مغلق",
  other: "ملاحظة من الكابتن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
  returned: "مرتجع",
};
/** The status in her words. `closed` is the customer's phone; an attempt at an address nobody opened says so («العنوان
 *  مغلق»), apart from «لم يردّ الزبون» (owner's decision, 23 December 2026). */
export function orderStatusLabel(status: unknown, attempt?: unknown): string {
  if (status === "no_answer" && attempt === "address_closed") return "العنوان مغلق";
  return typeof status === "string" && Object.hasOwn(statuses, status) ? statuses[status] : "حالة غير معروفة";
}
export const digits = (s: string) =>
  s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace("٫", ".");
export function localPhone(s: string) {
  // Historical records/search may contain other unambiguous international forms.
  // New writes must validate the original input with validateSyrianMobile first.
  return normalizeSyrianMobileInput(s)
    .replace(/^(?:\+963|00963|963|(?=9\d{8}$))/, "0");
}
export function lineFor(product: Product, qty: string, profit: string, now = Date.now()): Item {
  if (expiredDiscount(product, now)) throw Error(priceRefreshMessage);
  const q = Number(digits(qty));
  if (!Number.isInteger(q) || q < 1 || q > (product.max_order_qty ?? 10000))
    throw Error("راجعي الكمية المسموحة لهذا المنتج.");
  // An offer's limits, in the words the server would use (commerce_quote_order).
  const deal = liveOffer(product, now)?.offer;
  if (deal?.max_per_order != null && q > deal.max_per_order) throw Error(`حد العرض «${deal.title}» ${deal.max_per_order} قطع في الطلب الواحد`);
  if (deal?.remaining != null && q > deal.remaining) throw Error(`بقي من العرض «${deal.title}» ${deal.remaining} قطع فقط`);
  const amount = digits(profit.trim()).replaceAll("٬", ",");
  if (!amount) throw Error("أدخلي مبلغ الربح، أو اختاري بلا ربح.");
  if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/.test(amount))
    throw Error("أدخلي مبلغ ربح صالحاً بخانتين عشريتين على الأكثر.");
  const value = Number(amount.replaceAll(",", ""));
  if (!Number.isFinite(value) || value > product.max_profit)
    throw Error(deal ? "مبلغ الربح يتجاوز السقف المسموح لهذا المنتج بسعر العرض." : "مبلغ الربح يتجاوز السقف المسموح لهذا المنتج.");
  return { product_id: product.id, qty: q, profit: value };
}
/** The customer as the server receives her. A shipping order needs no street address: the customer collects it from the
 * shipping company's branch, so the address is left empty. */
export function checkoutCustomer(c: Customer, shipping = false) {
  const parsed = validateSyrianMobile(c.phone);
  if (!parsed.valid) throw Error(parsed.message!);
  return customerWithPhone(c, parsed.local!, shipping);
}
/** A saved order may retain exactly its original legacy phone while its name/address/items change. New orders and
 * any different phone remain strict. Preserve the stored string as well as its identity for the server's edit guard. */
export function editedCustomer(c: Customer, originalPhone: string, shipping = false) {
  return preservesOriginalPhone(c.phone, originalPhone)
    ? customerWithPhone(c, originalPhone, shipping) : checkoutCustomer(c, shipping);
}
function customerWithPhone(c: Customer, phone: string, shipping: boolean) {
  if (c.name.trim().length < 1)
    throw Error(shipping ? "أدخلي اسم الزبون ورقم موبايل صالحاً." : "أدخلي اسم الزبون ورقم موبايل صالحاً وعنواناً تفصيلياً.");
  if (!shipping && c.address.trim().length < 3) throw Error("أدخلي اسم الزبون ورقم موبايل صالحاً وعنواناً تفصيلياً.");
  return {
    name: c.name.trim(),
    phone,
    address: shipping ? "" : c.address.trim(),
    note: c.note.trim(),
  };
}
export const money = (n: number) =>
  Number(n).toLocaleString("ar-SY", { maximumFractionDigits: 2 }) + " ل.س";

export const cents = (n: number) => Math.round(n * 100) / 100;
// The profit of one order as the marketer should see it: what remains, what was taken, and what it was before.
export function orderProfit(o: Pick<Order, "items" | "adjustments">) {
  const profit = cents(o.items.reduce((a, i) => a + i.profit * i.qty, 0));
  const discount = cents(
    (o.adjustments ?? []).reduce((a, x) => a + Number(x.amount), 0),
  );
  return { profit, discount, before: cents(profit + discount) };
}

export function phoneProblem(raw: string, options: SyrianMobileOptions = {}) {
  return validateSyrianMobile(raw, options).message ?? "";
}
export type RegisterForm = { name: string; phone: string; province: string; password: string; confirm: string; code: string;
  /** The supervisor's sign-up only: her first team's name and joining code. */
  teamName?: string; teamCode?: string };
// Field checks the app makes before calling the server; the server repeats all of them.
export function registerProblems(f: RegisterForm): Partial<Record<keyof RegisterForm, string>> {
  const out: Partial<Record<keyof RegisterForm, string>> = {};
  if (f.name.trim().replace(/\s+/g, " ").length < 2) out.name = "اكتبي الاسم الكامل.";
  const p = phoneProblem(f.phone);
  if (p) out.phone = p;
  if (!f.province) out.province = "اختاري محافظتك.";
  if (f.password.length < 8) out.password = "كلمة المرور 8 أحرف على الأقل.";
  else if (f.confirm !== f.password) out.confirm = "كلمتا المرور غير متطابقتين.";
  if (!/^[A-Za-z0-9]{6,24}$/.test(f.code.trim())) out.code = "كود الفريق من 6 إلى 24 حرفاً أو رقماً، تأخذينه من مشرفتك.";
  return out;
}

export type OrderEvent = { status: string; at: string; kind: "created" | "status" | "price" | "admin_cancel" | "edit" | "marketer_cancel" | "payment" | "payment_method" | "partial_return"; note?: string };

// The person's earnings ledger as the server keeps it (balance already excludes withdrawals in progress).
export type LedgerEntry = { id: number; kind: string; role: string | null; amount: number; order_no: number | null; reason: string | null; at: string };
export type Withdrawal = { id: string; amount: number; status: "pending" | "paid" | "rejected"; requested_at: string; decided_at: string | null; note: string | null };
export type Statement = { balance: number; held: number; entries: LedgerEntry[]; withdrawals: Withdrawal[]; settings: { enabled: boolean; min: number; note: string } };
export const entryKinds: Record<string, string> = {
  exchange_profit: "تسوية ربح التبديل", exchange_fee: "أجرة التبديل",
  order_profit: "ربح طلب مسلَّم", order_return: "عكس ربح طلب مرتجع", admin_deduction: "حسم من الإدارة", admin_reward: "مكافأة من الإدارة",
  team_reward_in: "مكافأة من المشرفة", team_reward_out: "مكافأة لمسوّقة", withdrawal: "طلب سحب", withdrawal_release: "إعادة مبلغ سحب مرفوض",
  ad_campaign_hold: "حجز ميزانية إعلان", ad_campaign_capture: "مصروف إعلان", ad_campaign_release: "فك حجز إعلان",
  challenge_hold: "حجز جائزة تحدّي الفريق", challenge_release: "عودة جائزة تحدّي الفريق", challenge_share: "حصتكِ من جائزة تحدّي الفريق",
};
export const withdrawalStates: Record<string, string> = { pending: "قيد المراجعة", paid: "تم الصرف", rejected: "مرفوض" };
// Profit of orders that are on their way: not yet due (it becomes due on delivery).
export function expectedProfit(orders: Pick<Order, "status" | "items" | "adjustments">[]) {
  return orders.filter((o) => !["delivered", "cancelled", "returned"].includes(o.status)).reduce((a, o) => a + orderProfit(o).profit, 0);
}
export function withdrawalProblem(raw: string, s: Pick<Statement, "balance" | "settings">) {
  const v = Number(digits(raw.trim()));
  if (!s.settings.enabled) return "السحب غير مفعّل حالياً.";
  // Exact for two decimals: `v * 100` is not (19.99 * 100 = 1998.9999…), so it refused 1,146 valid amounts in 0.01–100.
  if (!Number.isFinite(v) || v <= 0 || Math.round(v * 100) / 100 !== v) return "اكتبي مبلغاً صحيحاً.";
  if (v < Number(s.settings.min)) return "أقل مبلغ للسحب " + s.settings.min + ".";
  if (v > Number(s.balance)) return "المبلغ أكبر من رصيدك المتاح.";
  return "";
}

// Products of a collection in the administration's order, only those still in the catalogue.
export function collectionProducts(catalog: Catalog, id: string): Product[] {
  const c = (catalog.collections ?? []).find((x) => x.id === id);
  if (!c) return [];
  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  return c.product_ids.map((pid) => byId.get(pid)).filter((p): p is Product => !!p);
}
// The administration's related products for one product, in their order, only those on sale.
export function relatedOf(catalog: Catalog, p: Product): { complements: Product[]; alternatives: Product[] } {
  const byId = new Map(catalog.products.map((x) => [x.id, x]));
  const pick = (ids: string[] | undefined, opposite: "alternatives" | "complements") =>
    [...new Set(ids)].map(id => byId.get(id)).filter((x): x is Product => !!x && distinctPair(p, x, opposite));
  return { complements: pick(p.complements, "alternatives"), alternatives: pick(p.alternatives, "complements") };
}

function distinctPair(p: Product, x: Product, opposite: "alternatives" | "complements") {
  const source = p.family?.id ?? p.id, target = x.family?.id ?? x.id;
  return source !== target && p.id !== x.id && !p[opposite]?.includes(x.id) && !p[opposite]?.includes(target)
    && !x[opposite]?.includes(p.id) && !x[opposite]?.includes(source);
}

// With a destination the server also knows reverse links. Its empty answer is final.
// Without one, rely only on explicit catalogue links. A replacement must not silently select a shade.
export function replacementIds(current: Product | undefined, index: ReadonlyMap<string, Product>, listed?: string[] | null) {
  if (!current) return [];
  const ids = listed === undefined ? current.alternatives : listed;
  return [...new Set(ids ?? [])].filter(id => {
    const product = index.get(id);
    return !!product && !product.family && distinctPair(current, product, "complements");
  });
}
