// Where she wants it delivered, chosen before any phone number: kept on this device for each store, shown beside the
// search, and used by «يصل إلى» and by the cart's delivery line. The fees are the server's (customer_store_places, a
// guest read); a fee it does not give is said to be unknown, never zero.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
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

type Held = { chosen?: ChosenArea | null; places?: StorePlaces | null; failed?: boolean };
const held = new Map<string, Held>();
const listeners = new Set<() => void>();
const put = (code: string, part: Held) => { held.set(code, { ...held.get(code), ...part }); listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const asking = new Set<string>();

/** `ask`: the fees are wanted now (the sheet, the cart); the store itself never waits for them. */
export function useArea(code: string, ask = false) {
  const state = useSyncExternalStore(subscribe, () => held.get(code), () => undefined);
  useEffect(() => { if (held.get(code)?.chosen === undefined) void load(key(code)).then((raw) => { if (held.get(code)?.chosen === undefined) put(code, { chosen: readArea(raw) }); }); }, [code]);
  const read = useCallback(() => {
    if (asking.has(code)) return;
    asking.add(code);
    void readStorePlaces(code).then((places) => put(code, { places, failed: false }), () => put(code, { failed: true })).finally(() => asking.delete(code));
  }, [code]);
  const missing = ask && state?.places === undefined && !state?.failed;
  useEffect(() => { if (missing) read(); }, [missing, read]);
  const choose = useCallback((chosen: ChosenArea | null) => { put(code, { chosen }); void save(key(code), JSON.stringify(chosen)); }, [code]);
  return useMemo(() => {
    const chosen = state?.chosen ?? null, places = state?.places;
    // The area as the server lists it now: gone from the list, it is asked for again.
    const now = chosen && places ? places.provinces.find((p) => p.id === chosen.province)?.areas.find((a) => a.id === chosen.area) ?? null : undefined;
    return { chosen, places, failed: !!state?.failed, now, gone: !!chosen && now === null, choose, retry: () => { put(code, { failed: false }); read(); } };
  }, [state, choose, code, read]);
}
export type AreaApi = ReturnType<typeof useArea>;
