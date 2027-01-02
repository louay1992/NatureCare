import type { SupabaseClient } from "@supabase/supabase-js";
import type { Order, Snapshot } from "../domain/types.ts";

export const payColumns = "id,amount,note,created_at,kind,wallet_order_id";
export const priceColumns = "id,order_id,status,old_total,new_total,reason,admin_note,created_at,decided_at";
const orderColumns = "*,order_items(id,product_id,qty,unit_price,list_price,offer,products(name,pack_of,pack_size))";
type Mark = { order_id: string; duplicate_nos: number[] | null; trusted_customer: boolean | null };
type Table = "orders" | "captain_payments" | "price_requests" | "notifications";
type Unwrap = (response: { data: unknown; error: unknown; status: number }) => unknown;

// The shared controller bounds an ID batch to ten. Keep the explicit account filter
// beside RLS. A missing row (e.g. reassigned order) must remove exactly its own ID.
export function liveRowReads(client: Pick<SupabaseClient, "from" | "rpc">, unwrap: Unwrap) {
  async function rows<T extends { id: string }>(table: Table, columns: string, ids: string[], captain: string): Promise<(T | null)[]> {
    if (!ids.length) return [];
    const wanted = new Set(ids);
    const query = client.from(table).select(columns).eq("captain_id", captain);
    if (table === "notifications") query.eq("audience", "captain");
    const result = unwrap(await (ids.length === 1 ? query.eq("id", ids[0]) : query.in("id", [...wanted])));
    if (!Array.isArray(result)) throw Error("تعذّرت قراءة التحديثات");
    const byId = new Map<string, T>();
    for (const row of result) {
      if (!wanted.has(row?.id) || byId.has(row.id) ||
        ((table === "orders" || table === "notifications") && row.captain_id !== captain) ||
        (table === "notifications" && row.audience !== "captain"))
        throw Error("بيانات غير متوافقة مع الحساب");
      byId.set(row.id, row);
    }
    return ids.map(id => byId.get(id) ?? null);
  }

  async function orderRows(ids: string[], captain: string) {
    const orders = await rows<Order>("orders", orderColumns, ids, captain);
    const visible = [...new Set(orders.flatMap(row => row ? [row.id] : []))];
    if (!visible.length) return orders;
    // Keep the older server's behaviour: without order_marks the orders still open.
    const { data } = await client.rpc("order_marks", { p_orders: visible });
    if (!Array.isArray(data)) return orders;
    const marks = new Map((data as Mark[]).map(mark => [mark.order_id, mark]));
    return orders.map(row => {
      const mark = row && marks.get(row.id);
      if (!row || !mark) return row;
      return { ...row, duplicates: (mark.duplicate_nos ?? []).map(n => ({ order_no: Number(n) })), trusted_customer: mark.trusted_customer === true };
    });
  }

  return {
    orderRows,
    async order(id: string, captain: string) { return (await orderRows([id], captain))[0]; },
    paymentRows: (ids: string[], captain: string) => rows<Snapshot["payments"][number]>("captain_payments", payColumns, ids, captain),
    priceRows: (ids: string[], captain: string) => rows<Snapshot["prices"][number]>("price_requests", priceColumns, ids, captain),
    noticeRows: (ids: string[], captain: string) => rows<Snapshot["notifications"][number]>("notifications", "*", ids, captain),
  };
}

// Apply the same inserts, removals and history cap as individual signals in order.
export function mergeSignalRows<T extends { id: string }>(list: T[], ids: string[], rows: (T | null)[], limit?: number) {
  return ids.reduce((all, id, index) => {
    const at = all.findIndex(row => row.id === id), row = rows[index];
    if (!row) return at < 0 ? all : all.filter(old => old.id !== id);
    const next = at < 0 ? [row, ...all] : all.map((old, i) => i === at ? row : old);
    return limit && next.length > limit ? next.slice(0, limit) : next;
  }, list);
}
