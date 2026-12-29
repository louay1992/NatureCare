/** The delivery card is a projection of the signed-in seller's reconciled history. Never add
 * a second row for a grouped order or calculate its totals from a visible FlashList window. */
import type { OrderReply } from "../../../../../packages/naturecare-ui/src/orderConfirmation.ts";
import { formatDate, formatDay, formatMoney } from "../../design/format.ts";
import { cents, type Order, type Product } from "../model.ts";
import { deliveredProfit, latestOrderMoment, orderQuantity, orderReturns, type OrderFilters } from "./orderHistory.ts";
import type { ShippingOrder } from "./shipping.ts";

export const deliveryInterval = 8000;
export const orderBatchSize = 18;
export type OrderProducts = ReadonlyMap<string, Product>;
export type Density = "compact" | "detailed";

export function orderProducts(products?: Product[]): OrderProducts {
  const byId = new Map<string, Product>();
  for (const product of products ?? []) {
    byId.set(product.id, product);
    for (const option of product.options ?? []) byId.set(option.id, option);
  }
  return byId;
}

export function itemCount(order: Order) {
  const n = orderQuantity(order);
  return n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : n + (n >= 3 && n <= 10 ? " قطع" : " قطعة");
}

export function destination(order: Order, shipment?: ShippingOrder) {
  const address = order.customer_address?.trim();
  if (address) return address;
  if (shipment || order.payment?.fulfillment === "shipping") {
    return [order.area || order.province, "استلام من فرع " + (shipment?.company?.trim() || "الشحن")].filter(Boolean).join(" · ");
  }
  return "تفاصيل العنوان غير متاحة";
}

export function deliveryPriority(order: Order, reply?: OrderReply) {
  if (reply?.readiness === "call" && !reply.ready_seen || order.attempt_result === "no_answer" || order.attempt_result === "phone_off") return 0;
  if (order.attempt_result === "address_closed") return 1;
  if (reply?.readiness === "now" || reply?.readiness === "waiting") return 2;
  return 3;
}

export function canGroupDeliveries(filters: OrderFilters, query: string, group: string, task?: string) {
  return !task && group === "all" && !query.trim() && !filters.from && !filters.until && !filters.area && filters.sort === "recent";
}

export function onDelivery(order: Order, shipment?: ShippingOrder, reply?: OrderReply) {
  return order.status === "in_delivery" && order.payment?.fulfillment !== "shipping" && !shipment &&
    reply?.approval !== "dispute" && reply?.approval !== "unknown" && !reply?.review;
}

export function splitDeliveries(orders: Order[], shipping?: ReadonlyMap<string, ShippingOrder>, replies?: Record<string, OrderReply>) {
  const group: Order[] = [], flat: Order[] = [];
  let profit = 0;
  for (const order of orders) {
    if (!onDelivery(order,shipping?.get(order.id),replies?.[order.id])) {
      flat.push(order);
    } else {
      group.push(order);
      profit += deliveredProfit(order);
    }
  }
  group.sort((a, b) => deliveryPriority(a, replies?.[a.id]) - deliveryPriority(b, replies?.[b.id])
    || Date.parse(latestOrderMoment(b).date ?? "") - Date.parse(latestOrderMoment(a).date ?? "")
    || b.order_no - a.order_no);
  return { group, flat, profit: cents(profit) };
}

export function statusTime(order: Order) {
  const date = latestOrderMoment(order).date;
  if (!date) return "غير متاح";
  const text = formatDate(date);
  return formatDay(date) === formatDay(new Date().toISOString()) ? text.split(" · ")[1] : text || "غير متاح";
}

/** Deliberate allowlist. Neither a seller's earnings and notes nor a customer's contact details
 * or address belong on a copy of the bill. A hidden receipt has no shareable representation. */
export function customerReceipt(order: Order, hidden: boolean, fee = order.delivery_fee, total = order.total) {
  if (hidden) return "";
  const returns = orderReturns(order);
  return [
    "NatureCare · طلب " + order.order_no,
    ...order.items.map(item => item.name + " × " + item.qty + " · " + formatMoney(item.unit_price * item.qty)),
    (order.payment?.fulfillment === "shipping" ? "أجرة الشحن " : "أجرة التوصيل ") + formatMoney(fee),
    order.payment?.collection_fee ? "عمولة التحصيل " + formatMoney(order.payment.collection_fee) : "",
    order.discount ? "خصم السلة " + formatMoney(order.discount) : "",
    order.delivery_discount ? "خصم التوصيل " + formatMoney(order.delivery_discount) : "",
    "إجمالي الفاتورة " + formatMoney(total),
    returns?.value ? "قيمة المنتجات المعادة " + formatMoney(returns.value) : "",
  ].filter(Boolean).join("\n");
}
