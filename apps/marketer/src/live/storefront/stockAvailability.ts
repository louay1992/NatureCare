// Stock availability in the area's warehouse (server: 20261202140000_order_stock_holds.sql). The server decides, the
// app only explains: before sending, a cart line that the captain serving the area cannot cover yet shows why and
// when it is expected, with two choices (wait, or replace it by an alternative); a sent order that waits for stock
// carries «بانتظار توفر المخزون» on its card and details. A server without these functions answers "not found" and
// the app simply shows nothing.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { requestRpc } from "../api";
import type { Alternatives, OrderHold, StockCheck } from "./stockWords";
export * from "./stockWords";

/** Optional server read: null when the function does not exist yet; throws on other failures. */
async function optionalRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const { data, error, status } = await requestRpc(name, args);
  if (error?.code === "PGRST202" || status === 404) return null;
  if (error) throw Object.assign(new Error(error.message || "تعذّر قراءة توفر المخزون"), { code: error.code, status });
  return data as T;
}
export const stockService = {
  check: (area: string, items: { product_id: string; qty: number }[]) =>
    optionalRpc<StockCheck>("marketer_stock_check", { p_area: area, p_items: items }),
  alternatives: (area: string, product: string, qty: number) =>
    optionalRpc<Alternatives>("marketer_product_alternatives", { p_area: area, p_product: product, p_qty: qty }),
  holds: () => optionalRpc<Record<string, OrderHold>>("marketer_order_stock_holds"),
};

// ── Her choices per product while the cart is open ("wait" or replaced), shared by the cart and the review. ─────
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };
export const waitChoices = {
  has: (id: string) => waiting.has(id),
  set(id: string, on: boolean) { if (on) waiting.add(id); else waiting.delete(id); emit(); },
  clear() { if (waiting.size) { waiting.clear(); emit(); } },
};
export function useWaitChoices() {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version, () => version);
  return waitChoices;
}

/** The cart's availability, re-read (debounced) whenever the area or the lines change. */
export function useStockCheck(area: string, items: { product_id: string; qty: number }[]) {
  const key = area ? area + "|" + items.map((i) => i.product_id + ":" + i.qty).sort().join(",") : "";
  const [state, setState] = useState<{ key: string; check: StockCheck | null; loading: boolean; failed: boolean }>({ key: "", check: null, loading: false, failed: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const list = key.split("|")[1].split(",").filter(Boolean).map((x) => { const [product_id, qty] = x.split(":"); return { product_id, qty: Number(qty) }; });
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, loading: true }));
      stockService.check(area, list)
        .then((check) => { if (live) setState({ key, check, loading: false, failed: false }); })
        .catch(() => { if (live) setState((s) => ({ ...s, key, loading: false, failed: true })); });
    }, 320);
    return () => { live = false; clearTimeout(timer); };
  }, [key, area, retry]);
  const current = state.key === key ? state.check : null;
  const byProduct = new Map((current?.covered ? current.items : []).map((i) => [i.product_id, i]));
  return { check: current, byProduct, loading: !!key && (state.loading || state.key !== key), failed: state.failed && state.key === key,
    retry: useCallback(() => setRetry((n) => n + 1), []) };
}

// ── Held orders: one shared read, refreshed with the orders list. ──────────────────────────────────────────────
let holdCache: Record<string, OrderHold> = {};
let fetchedKey = -1, wantedKey = -1;
let holdRead: Promise<void> | null = null;
const holdListeners = new Set<() => void>();
let holdVersion = 0;
function loadHolds(key: number) {
  wantedKey = key;
  if (holdRead || fetchedKey === key) return;
  holdRead = stockService.holds()
    .then((h) => { holdCache = h && typeof h === "object" && !Array.isArray(h) ? h : {}; holdVersion++; holdListeners.forEach((l) => l()); })
    .catch(() => {})
    .finally(() => { holdRead = null; fetchedKey = key; if (wantedKey !== key) loadHolds(wantedKey); });
}
/** Re-reads held orders whenever refreshKey changes (the orders' update time), without re-rendering the caller when they
 *  arrive. The app's root calls it: tabs do not re-render while hidden (TabPane), so the orders list cannot keep an
 *  order's details fresh from behind them. */
export function useOrderHoldsRefresh(refreshKey: number) {
  useEffect(() => { loadHolds(refreshKey); }, [refreshKey]);
}
/** Held orders, re-read whenever refreshKey changes (the orders list's update time). */
export function useOrderHolds(refreshKey: number) {
  useOrderHoldsRefresh(refreshKey);
  return useHeldOrders();
}
/** The last read of held orders, without asking the server (the app's root keeps it fresh). */
export function useHeldOrders() {
  useSyncExternalStore((l) => { holdListeners.add(l); return () => holdListeners.delete(l); }, () => holdVersion, () => holdVersion);
  return holdCache;
}
