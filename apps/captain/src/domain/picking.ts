import type { Order } from "./types";
export interface PreparedLine {
  quantity: number;
  product: string;
  /** Whose bag it is in and what it is called: an order that loses the piece can still say to take it out. Absent on older saves. */
  order?: string;
  name?: string;
}
export type Prepared = Record<string, PreparedLine>;
// A bag may be packed before he sets out; leaving the round ends it. A later return needs
// a fresh check; an old check must never silently prepare a new delivery.
export function reconcilePrepared(orders: Order[], saved: Prepared): Prepared {
  const next: Prepared = {}, mine = new Set<string>();
  for (const order of orders.filter((o) => o.status === "in_delivery" || o.status === "assigned")) {
    mine.add(order.id);
    for (const item of order.order_items) {
      const old = saved[item.id],
        product = item.product_id || "name:" + item.products.name;
      if (
        old?.product === product &&
        Number.isFinite(old.quantity) &&
        old.quantity > 0
      )
        next[item.id] = old.order === order.id ? old : {
          product,
          quantity: Math.min(old.quantity, Math.max(0, Number(item.qty) || 0)),
        };
    }
  }
  // Packed for an order that is still his, and no longer in it: the piece stands in the bag until he takes it out.
  for (const [id, line] of Object.entries(saved)) if (!next[id] && line.order && mine.has(line.order) && line.quantity > 0) next[id] = line;
  return next;
}
export interface PickingRow {
  key: string;
  name: string;
  quantity: number;
  prepared: number;
  remaining: number;
  lines: { id: string; qty: number }[];
}
// Work from all open orders, not the currently filtered/paginated cards.
export function pickingRows(orders: Order[], prepared: Prepared): PickingRow[] {
  const rows = new Map<string, PickingRow>();
  for (const o of orders.filter((o) => o.status === "in_delivery"))
    for (const item of o.order_items) {
      const key = item.product_id || "name:" + item.products.name;
      const row = rows.get(key) || {
        key,
        name: item.products.name,
        quantity: 0,
        prepared: 0,
        remaining: 0,
        lines: [],
      };
      const qty = Math.max(0, Number(item.qty) || 0);
      const old = prepared[item.id];
      const taken =
        old?.product === key ? Math.min(qty, Math.max(0, old.quantity)) : 0;
      row.quantity += qty;
      row.prepared += taken;
      row.remaining += qty - taken;
      row.lines.push({ id: item.id, qty });
      rows.set(key, row);
    }
  return [...rows.values()].sort(
    (a, b) =>
      Number(a.remaining === 0) - Number(b.remaining === 0) ||
      a.name.localeCompare(b.name, "ar"),
  );
}
export function markPrepared(
  row: PickingRow,
  current: Prepared,
  done: boolean,
): Prepared {
  const out = { ...current };
  for (const line of row.lines)
    if (done) out[line.id] = { product: row.key, quantity: line.qty };
    else delete out[line.id];
  return out;
}
export function pickingCount(rows: PickingRow[], unit: "kinds" | "units") {
  return rows.reduce(
    (n, r) => n + (unit === "kinds" ? Number(r.remaining > 0) : r.remaining),
    0,
  );
}
