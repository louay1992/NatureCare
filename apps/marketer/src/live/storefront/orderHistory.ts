import { localPhone, orderProfit, type Order } from "../model.ts";

export function orderMoment(order: Order) {
  if (order.status === "delivered") return { label: "تاريخ التسليم", date: order.delivered_at ?? order.status_at };
  if (order.status === "cancelled") return { label: "تاريخ الإلغاء", date: order.status_at };
  if (order.status === "returned") return { label: "تاريخ الإرجاع", date: order.status_at };
  return { label: "تاريخ الطلب", date: order.created_at };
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

export function deliveredPoints(order: Order) {
  if (order.status !== "delivered" || order.items.some((item) => item.points_per_unit == null)) return undefined;
  return order.items.reduce((total, item) => total + (item.points_per_unit ?? 0) * item.qty, 0);
}

export function profitRate(order: Order) {
  const goods = order.items_total ?? order.total - order.delivery_fee;
  return goods > 0 ? Math.round(orderProfit(order).profit / goods * 10_000) / 100 : undefined;
}

export function deliveredCustomers(orders: Order[]) {
  const grouped = new Map<string, Order[]>();
  for (const order of orders) {
    const phone = localPhone(order.customer_phone || "");
    if (!phone) continue;
    const group = grouped.get(phone);
    if (group) group.push(order);
    else grouped.set(phone, [order]);
  }
  return [...grouped].flatMap(([phone, history]) => {
    const sorted = recentOrders(history);
    const received = sorted.filter((order) => order.status === "delivered");
    return received.length ? [{ phone, name: received[0].customer_name, address: received[0].customer_address,
      lastDelivery: orderMoment(received[0]).date, delivered: received.length, orders: sorted }] : [];
  }).sort((a, b) => milliseconds(b.lastDelivery) - milliseconds(a.lastDelivery) || a.name.localeCompare(b.name, "ar"));
}
