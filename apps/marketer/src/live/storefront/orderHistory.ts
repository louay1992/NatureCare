import { cents, digits, localPhone, orderProfit, type Order } from "../model.ts";
import { fold } from "./catalogue.ts";
import { canonicalSyrianMobile, normalizeSyrianMobileInput } from "../syrianMobile.ts";

export function orderMoment(order: Order) {
  if (order.status === "delivered") return { label: "تاريخ التسليم", date: order.delivered_at ?? order.status_at };
  if (order.status === "cancelled") return { label: "تاريخ الإلغاء", date: order.status_at };
  if (order.status === "returned") return { label: "تاريخ الإرجاع", date: order.status_at };
  return { label: "تاريخ الطلب", date: order.created_at };
}

export function latestOrderMoment(order: Order) {
  if (order.status_at && Number.isFinite(Date.parse(order.status_at))) return { label: "آخر حالة", date: order.status_at };
  const terminal = ["delivered", "cancelled", "returned"].includes(order.status) ? orderMoment(order) : undefined;
  if (terminal?.date && Number.isFinite(Date.parse(terminal.date))) return terminal;
  return { label: "إنشاء الطلب", date: order.created_at };
}

function milliseconds(date?: string | null) {
  const time = date ? Date.parse(date) : NaN;
  return Number.isFinite(time) ? time : -Infinity;
}

export function recentOrders(orders: Order[]) {
  return [...orders].sort((a, b) =>
    milliseconds(orderMoment(b).date) - milliseconds(orderMoment(a).date) ||
    milliseconds(b.created_at) - milliseconds(a.created_at) ||
    b.order_no - a.order_no);
}

// What came back from a delivered order by partial returns: pieces, the customer's money, her reversed profit and
// points, the pieces she kept, and the receipts oldest first. Undefined when nothing came back (or on an older server).
export function orderReturns(order: Order) {
  const pieces = order.items.reduce((total, item) => total + Number(item.returned_qty ?? 0), 0);
  const receipts = order.returns ?? [];
  if (!pieces && !receipts.length) return undefined;
  return {
    pieces,
    value: cents(Number(order.refunded_total ?? 0)),
    profit: cents(receipts.reduce((total, r) => total + Number(r.profit), 0)),
    points: receipts.reduce((total, r) => total + Number(r.points), 0),
    kept: order.items.reduce((total, item) => total + item.qty - Number(item.returned_qty ?? 0), 0),
    receipts,
  };
}

// Her profit from the order after its partial returns (the recorded profit, already net of approved discounts).
export function deliveredProfit(order: Order) {
  return cents(orderProfit(order).profit - (orderReturns(order)?.profit ?? 0));
}

export function deliveredPoints(order: Order) {
  if (order.status !== "delivered" || order.items.some((item) => item.points_per_unit == null)) return undefined;
  return order.items.reduce((total, item) => total + (item.points_per_unit ?? 0) * (item.qty - Number(item.returned_qty ?? 0)), 0);
}

export function profitRate(order: Order) {
  const goods = (order.items_total ?? order.total - order.delivery_fee) - Number(order.refunded_total ?? 0);
  return goods > 0 ? Math.round(deliveredProfit(order) / goods * 10_000) / 100 : undefined;
}

export function deliveredCustomers(orders: Order[]) {
  const grouped = new Map<string, Order[]>();
  for (const order of orders) {
    const raw = order.customer_phone || "";
    const phone = canonicalSyrianMobile(raw, { allowLegacyPrefix: true, allowLegacyFormat: true })
      ?? normalizeSyrianMobileInput(raw);
    if (!phone) continue;
    const group = grouped.get(phone);
    if (group) group.push(order);
    else grouped.set(phone, [order]);
  }
  return [...grouped].flatMap(([key, history]) => {
    const phone = localPhone(key);
    const sorted = recentOrders(history);
    const received = sorted.filter((order) => order.status === "delivered");
    return received.length ? [{ phone, name: received[0].customer_name, address: received[0].customer_address,
      lastDelivery: orderMoment(received[0]).date, delivered: received.length, orders: sorted }] : [];
  }).sort((a, b) => milliseconds(b.lastDelivery) - milliseconds(a.lastDelivery) || a.name.localeCompare(b.name, "ar"));
}


export function phoneSearch(value: string) {
  // Search also recognizes punctuation in older saved/contact-card numbers. This
  // is deliberately not the validator used for creating or editing a number.
  const normalized = normalizeSyrianMobileInput(value).replace(/[().]/g, "");
  return /^\+?\d+$/.test(normalized) ? localPhone(normalized) : "";
}

// Compile once per keystroke. Never retain customer names or numbers across accounts.
export function customerMatcher(query: string) {
  const text = fold(query.trim());
  const number = text ? phoneSearch(query) : "";
  return (name: string, phone: string) => !text || fold(name).includes(text) || (!!number && localPhone(phone).includes(number));
}
export function matchesCustomer(name: string, phone: string, query: string) {
  return customerMatcher(query)(name, phone);
}
export function orderMatcher(query: string) {
  const text = query.trim();
  const number = digits(text);
  const numeric = /^\d+$/.test(number);
  const customer = customerMatcher(text);
  return (order: Order) => !text || (numeric && String(order.order_no).includes(number)) ||
    customer(order.customer_name, order.customer_phone);
}
export function matchesOrder(order: Order, query: string) {
  return orderMatcher(query)(order);
}

export type OrderSort = "recent" | "oldest" | "amountHigh" | "amountLow" | "quantityHigh" | "quantityLow";
export type OrderFilters = { sort: OrderSort; area: string; from: string; until: string };
export const defaultOrderFilters: OrderFilters = { sort: "recent", area: "", from: "", until: "" };
export const orderSortLabels: Record<OrderSort, string> = {
  recent: "الأحدث أولاً", oldest: "الأقدم أولاً", amountHigh: "المبلغ الأعلى", amountLow: "المبلغ الأقل",
  quantityHigh: "القطع الأكثر", quantityLow: "القطع الأقل",
};
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });
export const orderQuantity = (order: Order) => order.items.reduce((total, item) => total + item.qty, 0);
export function orderDate(value: string) {
  const raw = digits(value.trim());
  if (!raw) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw Error("اكتبي التاريخ بالصيغة سنة-شهر-يوم.");
  const date = new Date(raw + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw Error("التاريخ غير صالح.");
  return raw;
}
export function filteredOrders(orders: Order[], filters: OrderFilters) {
  const sorted = recentOrders(orders).filter((order) => {
    if (filters.area && order.area_id !== filters.area) return false;
    const date = orderMoment(order).date;
    if (!filters.from && !filters.until) return true;
    if (!date || !Number.isFinite(Date.parse(date))) return false;
    const day = dayFormat.format(new Date(date));
    return (!filters.from || day >= filters.from) && (!filters.until || day <= filters.until);
  });
  // Sorting starts from the same stable history order, so equal values retain their relative positions.
  if (filters.sort === "oldest") return sorted.reverse();
  if (filters.sort === "amountHigh") return sorted.sort((a, b) => b.total - a.total);
  if (filters.sort === "amountLow") return sorted.sort((a, b) => a.total - b.total);
  if (filters.sort === "quantityHigh") return sorted.sort((a, b) => orderQuantity(b) - orderQuantity(a));
  if (filters.sort === "quantityLow") return sorted.sort((a, b) => orderQuantity(a) - orderQuantity(b));
  return sorted;
}
