// Product availability by governorate: the server reads (server 20261213100000) and the app's shared state around them.
// A server without these functions answers "not found": the feature is then absent (no badge, no panel, no filter) and
// the older stock notes (stockAvailability.ts) keep working as before. The catalogue's labels are cached with the
// catalogue on the phone, so an offline catalogue still shows them; the governorate she last checked is remembered so
// the product page and a notice can re-check at once.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { requestRpc, ServerError } from "../api";
import { AppState } from "react-native";
import { retryDelay } from "./availabilityRefresh";
import { settleLabels } from "../workspaceSync";
import { vault } from "../vault";
import {
  completeCheck, readCatalogue, readCheck, readProvinceAvailability, readWatches, type AvailabilityCatalogue, type AvailabilityWatch, type CheckResult,
  type WatchResult,
} from "./availability";

/** Optional server read: null when the function does not exist yet; throws on other failures. */
async function optionalRpc(name: string, args: Record<string, unknown> = {}): Promise<{ data: unknown } | null> {
  const { data, error, status } = await requestRpc(name, args);
  if (error?.code === "PGRST202") return null;
  if (error) {
    const transient = !status || status >= 500;
    throw new ServerError(transient ? "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة." : error.message || "تعذّر التحقق من التوفّر", !transient, transient, status, error.code);
  }
  return { data };
}

export const availabilityService = {
  catalogue: async () => { const r = await optionalRpc("marketer_availability_catalogue"); if (!r) return null;
    const value = readCatalogue(r.data);
    if (!value) throw Error("نتيجة التوفّر غير مكتملة");
    return value; },
  check: async (province: string, area: string | null, items: { product_id: string; qty: number }[]) => {
    const r = await optionalRpc("marketer_availability_check", { p_province: province, p_area: area || null, p_items: items });
    if (!r) return null;
    const check = readCheck(r.data);
    if (!check || !completeCheck(check, province, area, items)) throw Error("نتيجة التوفّر غير مكتملة. أعيدي المحاولة.");
    return check;
  },
  province: async (province: string) => { const r = await optionalRpc("marketer_province_availability", { p_province: province }); return r ? readProvinceAvailability(r.data) : null; },
  watch: async (product: string, province: string, area: string | null, qty: number) => {
    const r = await optionalRpc("marketer_watch_availability", { p_product: product, p_province: province, p_area: area || null, p_qty: qty });
    if (!r) throw new ServerError("التنبيه غير متاح بعد على النظام.", true);
    return r.data as WatchResult;
  },
  unwatch: async (watch: string) => { const r = await optionalRpc("marketer_unwatch_availability", { p_watch: watch }); return r?.data === true; },
  watches: async (): Promise<AvailabilityWatch[] | null> => { const r = await optionalRpc("marketer_availability_watches"); return r ? readWatches(r.data) : null; },
};

// ── A tiny store: one value, its listeners, a version for useSyncExternalStore. ───────────────────────────────────
function store<T>(initial: T) {
  let value = initial;
  let version = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) { value = next; version++; listeners.forEach((l) => l()); },
    use() {
      useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version, () => version);
      return value;
    },
  };
}

// ── The catalogue's labels ────────────────────────────────────────────────────────────────────────────────────────
/** undefined: not read yet; null: the server has no availability; else the labels. */
const labels = store<AvailabilityCatalogue | null | undefined>(undefined);
const catalogueKey = "availability.catalogue";
let restored = false;
let reading: Promise<void> | null = null;
/** Bumped when the account changes: a read still in flight for the earlier account is dropped when it lands. */
let labelsGeneration = 0;
/** When the copy on the phone was last written (0: not this launch). */
let labelsSavedAt = 0;
const refresh = store({ failures: 0, at: 0, loading: false, next: 0 });
export const useLabelRefresh = () => refresh.use();
// Schedule only while a signed-in workspace is mounted. A successful load
// clears the pending timer. Returning to the foreground also reloads the workspace.
export function useLabelRetry(enabled: boolean) {
  const { failures, next, loading } = useLabelRefresh();
  useEffect(restoreLabels, []);
  useEffect(() => {
    if (!enabled || loading || !failures) return;
    const timer = setTimeout(() => {
      if (AppState.currentState === "active") void loadAvailabilityCatalogue();
    }, Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [enabled, failures, next, loading]);
}
function restoreLabels() {
  if (!restored) {
    restored = true;
    const started = labelsGeneration;
    void vault.get<AvailabilityCatalogue>(catalogueKey).then((saved) => {
      const read = saved ? readCatalogue(saved) : null;
      if (read && labels.get() === undefined && started === labelsGeneration) labels.set(read);
    }).catch(() => {});
  }
}
export function loadAvailabilityCatalogue(force = false) {
  if (reading) return reading;
  const previous = refresh.get();
  if (!force && previous.next > Date.now()) return Promise.resolve();
  refresh.set({ ...previous, loading: true });
  const started = labelsGeneration;
  const read: Promise<void> = availabilityService.catalogue()
    .then((next) => {
      if (started !== labelsGeneration) return;
      const now = Date.now();
      if (next) {
        // Unchanged labels keep their products object and skip the 390 KB write (workspaceSync.settleLabels).
        const settled = settleLabels(labels.get(), next, labelsSavedAt, now);
        labels.set(settled.labels);
        if (settled.write) { labelsSavedAt = now; void vault.set(catalogueKey, settled.labels).catch(() => {}); }
      } else {
        labels.set(next);
        labelsSavedAt = 0;
        void vault.remove(catalogueKey).catch(() => {});
      }
      refresh.set({ at: now, failures: 0, loading: false, next: 0 });
    })
    .catch(() => {
      if (started !== labelsGeneration) return;
      const failures = previous.failures + 1;
      refresh.set({ ...previous, failures, loading: false, next: Date.now() + retryDelay(failures) });
    })
    .finally(() => { if (reading === read) reading = null; });
  reading = read;
  return reading;
}
/** Sign-out and a change of account (App.tsx, with the sync cursors): the labels, their refresh state and the copy on the
 *  phone go; the next account reads its own with its first catalogue. */
export function forgetAvailabilityCatalogue() {
  labelsGeneration++;
  labelsSavedAt = 0;
  reading = null;
  labels.set(undefined);
  refresh.set({ failures: 0, at: 0, loading: false, next: 0 });
  return vault.remove(catalogueKey).catch(() => {});
}
export const useAvailabilityCatalogue = () => labels.use();
export const availabilityCatalogue = () => labels.get();

// ── The governorate she last checked (product page, notices, the category filter) ─────────────────────────────────
export type AvailabilityPlace = { province_id: string; province_name: string; area_id?: string | null; area_name?: string | null };
const place = store<AvailabilityPlace | null>(null);
const placeKey = "availability.place";
let placeRestored = false;
export function useAvailabilityPlace() {
  useEffect(() => {
    if (placeRestored) return;
    placeRestored = true;
    void vault.get<AvailabilityPlace>(placeKey).then((saved) => {
      if (saved && typeof saved.province_id === "string" && !place.get()) place.set(saved);
    }).catch(() => {});
  }, []);
  return place.use();
}
export function setAvailabilityPlace(next: AvailabilityPlace | null) {
  const now = place.get();
  if (now?.province_id === next?.province_id && (now?.area_id ?? null) === (next?.area_id ?? null) && now?.province_name === next?.province_name) return;
  place.set(next);
  if (next) void vault.set(placeKey, next).catch(() => {}); else void vault.remove(placeKey).catch(() => {});
}
/** A notice (or a push) asked to re-check a product: the product page re-reads once when this changes. */
const recheck = store(0);
export const requestAvailabilityRecheck = () => recheck.set(recheck.get() + 1);
export const useAvailabilityRecheck = () => recheck.use();

// ── The cart's check at a destination ─────────────────────────────────────────────────────────────────────────────
export type CartCheck = {
  check: CheckResult | null;
  /** When that check landed (ms), to tell it from a newer refusal of the send; 0 before one. */
  checkedAt: number;
  /** false: the server has no availability check (the older stock notes apply). undefined: not known yet. */
  supported: boolean | undefined;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  /** Checks now (before the final send), without waiting for the debounce. Only a confirmed missing RPC yields legacy. */
  now: () => Promise<CheckResult | "legacy" | "offline" | null>;
};
let knownSupport: boolean | undefined;
/** The cart's availability at the chosen governorate (and area), read again whenever they or a quantity change. */
/** The cart lines a check key carries (province|area|id:qty,…). */
const parse = (k: string) => k.split("|")[2].split(",").filter(Boolean).map((x) => { const [product_id, qty] = x.split(":"); return { product_id, qty: Number(qty) }; });

export function useAvailabilityCheck(province: string, area: string, items: { product_id: string; qty: number }[]): CartCheck {
  const list = items.map((i) => i.product_id + ":" + i.qty).sort().join(",");
  const key = province && list ? `${province}|${area}|${list}` : "";
  const [state, setState] = useState<{ key: string; check: CheckResult | null; failed: boolean; loading: boolean; at: number }>({ key: "", check: null, failed: false, loading: false, at: 0 });
  const [supported, setSupported] = useState<boolean | undefined>(knownSupport);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const read = useCallback(async (id: number) => {
    if (!key || id !== generation.current) return null;
    setState({ key, check: null, failed: false, loading: true, at: 0 });
    try {
      const check = await availabilityService.check(province, area || null, parse(key));
      if (id !== generation.current) return null;
      if (!check && knownSupport === true) throw Error("تعذّر تحديث التوفّر");
      knownSupport = !!check;
      setSupported(knownSupport);
      setState({ key, check, failed: false, loading: false, at: Date.now() });
      return check ?? ("legacy" as const);
    } catch (error) {
      if (id !== generation.current) return null;
      setState({ key, check: null, loading: false, failed: true, at: 0 });
      // Only a transport failure with no HTTP response can use the reviewed order's retry path.
      // Refusals, incomplete reads, HTTP errors and superseded requests must still stop checkout.
      return error instanceof ServerError && error.connection && error.status === 0 ? "offline" as const : null;
    }
  }, [key, province, area]);
  useEffect(() => {
    const counter = generation;
    const id = ++counter.current;
    if (!key) return;
    const timer = setTimeout(() => { void read(id); }, 300);
    return () => { ++counter.current; clearTimeout(timer); };
  }, [key, attempt, read]);
  // Also invalidate a scheduled or in-flight background check for this same key.
  const now = useCallback(() => read(++generation.current), [read]);
  const current = state.key === key ? state.check : null;
  return { check: current, checkedAt: state.key === key ? state.at : 0, supported, loading: !!key && supported !== false && (state.loading || state.key !== key), failed: state.failed && state.key === key,
    retry: useCallback(() => setAttempt((n) => n + 1), []), now };
}
