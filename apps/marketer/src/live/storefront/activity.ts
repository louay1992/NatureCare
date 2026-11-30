import type { Customer, Item, Catalog, Order } from "../model.ts";
import { lineFor, localPhone } from "../model.ts";

export type NoticeKind = "order" | "pickup" | "points" | "offer" | "update" | "system";
export type Notice = {
  id: string; kind: NoticeKind; title: string; body: string; order_id?: string | null;
  pickup_id?: string | null; created_at: string; read_at: string | null;
};
export type Followup = { id: string; order_id: string; opened_at: string };
export type Activity = { notices: Notice[]; unread: number; followups: Followup[] };
export type RepeatOrder = { province: string | null; area: string | null; customer: Customer; items: Item[] };

export function repeatDraft(order: RepeatOrder, catalog: Catalog, saved: Record<string, number>) {
  const issues: string[] = [];
  const items = order.items.flatMap((previous) => {
    const product = catalog.products.find(({ id }) => id === previous.product_id);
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
export function recentCustomerOrder(orders: Order[], phone: string, time = new Date()) {
  const normalized = localPhone(phone);
  if (normalized.length < 7) return undefined;
  const today = damascusDay.format(time);
  return latestOrder(orders.filter((order) => {
    const created = Date.parse(order.created_at);
    return Number.isFinite(created) && localPhone(order.customer_phone) === normalized && damascusDay.format(created) === today;
  }));
}
