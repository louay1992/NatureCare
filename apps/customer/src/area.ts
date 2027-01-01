// Where she wants it delivered, chosen before any phone number: kept on this device for each store, shown beside the
// search, and used by «يصل إلى» and by the cart's delivery line. Guests read customer_store_places.
// Linked customers read customer_places. An unknown fee is never shown as free.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { inTime, readPlaces, type Places } from "./account";
import { activeRead } from "./activeRead";
import { useActiveRead } from "./useActiveRead";
import { readStorePlaces, type StorePlaces } from "./api";
import { load, save } from "./storage";

export type ChosenArea = { province: string; area: string; name: string; provinceName: string };
const key = (code: string) => `naturecare.customer.area.${code}`;
export function readArea(raw: string | null): ChosenArea | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && ["province", "area", "name", "provinceName"].every((k) => typeof v[k] === "string") ? { province: v.province, area: v.area, name: v.name, provinceName: v.provinceName } : null;
  } catch { return null; }
}

// The four public fields form a local revision for the selected names, independent of price or coverage.
const nameRevision = (x: ChosenArea | null) => x && JSON.stringify([x.province, x.provinceName, x.area, x.name]);
// Only the coarse choice survives closing the sheet. No fee, coverage or door service goes to disk.
const choices = new Map<string, ChosenArea | null>();
const restoring = new Set<string>();
const listeners = new Set<() => void>();
const put = (code: string, value: ChosenArea | null) => { choices.set(code, value); listeners.forEach(fn => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const guest = activeRead<StorePlaces | null>();
const linked = activeRead<Places>();
const FEE_MS = 60_000;

/** Checkout has a separate scope and always asks the server for itself. */
export function useLinkedPlaces(code: string, user: string | null, scope: string | null) {
  const read = useCallback(() => inTime(readPlaces(code)), [code]);
  return useActiveRead(linked, user && scope ? JSON.stringify([user, code, scope]) : null, read, FEE_MS);
}

type View = "cart" | "areas" | "product" | false;
/** An open cart, picker or product with a known destination asks for live coverage. Shelves only read names. */
export function useArea(code: string, view: View = false, user: string | null = null) {
  const stored = useSyncExternalStore(subscribe, () => choices.get(code), () => undefined);
  useEffect(() => {
    if (choices.has(code) || restoring.has(code)) return;
    restoring.add(code);
    void load(key(code)).then(raw => { if (!choices.has(code)) put(code, readArea(raw)); }).finally(() => restoring.delete(code));
  }, [code]);
  const choose = useCallback((chosen: ChosenArea | null) => {
    const previous = choices.get(code);
    if (previous !== undefined && nameRevision(previous) === nameRevision(chosen)) return;
    put(code, chosen);
    void save(key(code), JSON.stringify(chosen));
  }, [code]);
  const ask = view && stored !== undefined && (view !== "product" || stored);
  const scope = ask ? JSON.stringify([view, stored?.province, stored?.area]) : null;
  const read = useCallback((signal: AbortSignal) => readStorePlaces(code, signal), [code]);
  const publicRead = useActiveRead(guest, !user && scope ? JSON.stringify([code, scope]) : null, read, FEE_MS);
  const privateRead = useLinkedPlaces(code, user, scope);
  const { state, retry } = user ? privateRead : publicRead;
  const places = state.phase === "ready" ? state.value : undefined;
  const zones = privateRead.state.phase === "ready" ? privateRead.state.value : null;
  const failed = state.phase === "failed" || (state.phase === "ready" && !!state.stale) || places === null;
  const province = stored && places?.provinces.find(p => p.id === stored.province);
  const now = !failed && stored && places ? province?.areas.find(a => a.id === stored.area) ?? null : undefined;
  useEffect(() => {
    if (stored && province && now && choices.get(code) === stored) {
      choose({ province: province.id, provinceName: province.name, area: now.id, name: now.name });
    }
  }, [stored, province, now, code, choose]);
  return useMemo(() => ({
    chosen: stored ?? null, places, zones, failed,
    now, gone: !!stored && now === null, choose, retry,
  }), [stored, places, zones, failed, now, choose, retry]);
}
export type AreaApi = ReturnType<typeof useArea>;
