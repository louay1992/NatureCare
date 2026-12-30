import type { Customer, Item, Catalog, Order } from "../model.ts";
import { lineFor, localPhone } from "../model.ts";
import { productIndex } from "./options.ts";

export type NoticeKind = "team" | "order" | "pickup" | "points" | "offer" | "update" | "system" | "product";
export type Notice = {
  id: string; kind: NoticeKind; title: string; body: string; order_id?: string | null;
  plus_activity?: "draw"|"wheel"|"month"|null; plus_campaign?:string|null; plus_ticket?:string|null;
  team_announcement?: string | null;
  team_route?: "requests" | "account" | "decision" | "order" | "chat" | null;
  team_order_id?: string | null; chat_thread?: string | null; chat_member?: string | null; team_id?: string | null; applicant_id?: string | null;
  pickup_id?: string | null; created_at: string; read_at: string | null;
  /** A product notice (server 20261213100000): the product came back for order, or the administration answered her
   *  availability inquiry; it opens the product and re-checks it at this governorate. */
  product_id?: string | null; province_id?: string | null;
  /** Where an ad notice leads (server 20261206170000): her campaign and the offer it announced, her pages, or her list. */
  target?: "ads_campaign" | "ads_pages" | "ads" | "showcase" | "customer_chat" | null; customer_room?: string | null; ads_campaign_id?: string | null; ads_quote_id?: string | null; ads_quote_version?: number | null;
};
export type Followup = { id: string; order_id: string; opened_at: string };
export type Activity = { plus_ticket_pending?: boolean; notices: Notice[]; unread: number; followups: Followup[] };
export type RepeatOrder = { province: string | null; area: string | null; customer: Customer; items: Item[] };

export function repeatDraft(order: RepeatOrder, catalog: Catalog, saved: Record<string, number>) {
  const issues: string[] = [];
  const items = order.items.flatMap((previous) => {
    const product = productIndex(catalog).get(previous.product_id);
    if (!product) {
      issues.push("أُزيل منتج لم يعد متاحاً في الكتالوج.");
      return [];
    }
    const qty = Math.min(previous.qty, product.max_order_qty ?? 10000);
    const candidate = saved[product.id] ?? previous.profit;
    const profit = candidate > product.max_profit || candidate < 0 ? 0 : candidate;
    if (qty !== previous.qty) issues.push(`تم تعديل كمية ${product.name} إلى الحد المتاح ${qty}.`);
    if (profit !== candidate) issues.push(`راجعي ربح ${product.name} قبل التأكيد.`);
    return [lineFor(product, String(qty), String(profit))];
  });
  const area = catalog.areas.find((place) => place.id === order.area && place.province_id === order.province);
  if (!area) issues.push("اختاري منطقة التوصيل من جديد.");
  return { items, province: area?.province_id ?? "", area: area?.id ?? "", customer: order.customer, issues };
}

const damascusDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });

export function latestOrder(orders: Order[]) {
  return orders.reduce<Order | undefined>((last, order) =>
    !last || Date.parse(order.created_at) > Date.parse(last.created_at) ? order : last, undefined);
}
const newestFirst = (orders: Order[]) => [...orders].filter((o) => Number.isFinite(Date.parse(o.created_at)))
  .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
/** The areas of her newest orders, each once: offered in the place picker as «سابقاً», never chosen for her. */
export function recentAreas(orders: Order[], count = 3) {
  const seen: string[] = [];
  for (const order of newestFirst(orders)) {
    if (order.area_id && !seen.includes(order.area_id)) seen.push(order.area_id);
    if (seen.length === count) break;
  }
  return seen;
}
/** The area of this customer's newest order (offered as «منطقة الزبون»). */
export function customerArea(orders: Order[], phone: string) {
  const normalized = localPhone(phone);
  if (normalized.length < 7) return undefined;
  return newestFirst(orders).find((order) => order.area_id && localPhone(order.customer_phone) === normalized)?.area_id ?? undefined;
}
export function recentCustomerOrder(orders: Order[], phone: string, time = new Date()) {
  const normalized = localPhone(phone);
  if (normalized.length < 7) return undefined;
  const today = damascusDay.format(time);
  return latestOrder(orders.filter((order) => {
    const created = Date.parse(order.created_at);
    return Number.isFinite(created) && localPhone(order.customer_phone) === normalized && damascusDay.format(created) === today;
  }));
}
