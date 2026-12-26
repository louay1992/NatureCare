// Opening the app at its own address (the icon on the phone's screen opens «/»): straight to the store she belongs to,
// never to a form asking for a code she gave long ago. The store of her account when she is signed in; otherwise the last
// store that opened on this device. It only opens it: whose customer she is does not change by opening.
import { useEffect, useSyncExternalStore } from "react";
import { hasSession, readMe } from "./account";
import { canOrder } from "./config";
import { load, save } from "./storage";

const LAST = "naturecare.customer.last";
export type LastStore = { code: string; name: string };
export function readLast(raw: string | null): LastStore | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return typeof v?.code === "string" && /^[A-Z0-9]{5,12}$/.test(v.code) && typeof v.name === "string" ? { code: v.code, name: v.name.slice(0, 80) } : null;
  } catch { return null; }
}
let last: LastStore | null | undefined;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
export async function lastStore() {
  if (last !== undefined) return last;
  const kept = readLast(await load(LAST));
  if (last === undefined) { last = kept; tell(); }
  return last ?? null;
}
/** A store that opened: the next launch returns to it. */
export function keepLast(store: LastStore) {
  if (last?.code === store.code && last.name === store.name) return;
  last = store;
  tell();
  void save(LAST, JSON.stringify(store));
}
/** The store the bottom bar belongs to on a page that names none («طلباتي»). */
export function useLastStore() {
  useEffect(() => { void lastStore(); }, []);
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => last ?? null, () => null);
}
/** Where a launch goes; null: the front door. Her account is asked for at most `ms`, then the device's own memory decides. */
export async function launchStore(ms = 1500): Promise<LastStore | null> {
  const kept = await lastStore();
  if (!canOrder() || !(await hasSession().catch(() => false))) return kept;
  const mine = readMe().then((s) => (s.link && s.link.status !== "closed" ? { code: s.link.code, name: s.link.display_name } : null)).catch(() => null);
  return (await Promise.race([mine, new Promise<null>((r) => setTimeout(() => r(null), ms))])) ?? kept;
}
