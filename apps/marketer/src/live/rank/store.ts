// The rank memory of each account on this device (memory.ts), one copy for the whole app: «حسابي», the club and a
// level-up popup read and write the same entry, so an upgrade celebrated in one place never plays again in another.
import { useCallback, useSyncExternalStore } from "react";
import { vault } from "../vault";
import { emptyMemory, memoryKey, newRankSession, readMemory, type RankMemory } from "./memory";

/** This app launch's session of the living rank (memory.ts scenePlays): which placements have played their entrance
 * since the app opened. In memory only; the process ending ends the session. */
export const rankSession = newRankSession();

type Entry = { state: { memory: RankMemory; loaded: boolean }; listeners: Set<() => void> };
const entries = new Map<string, Entry>();

function entry(account: string) {
  let e = entries.get(account);
  if (!e) {
    const initial = emptyMemory();
    const created: Entry = { state: { memory: initial, loaded: false }, listeners: new Set() };
    void vault.get<unknown>(memoryKey(account)).then((raw) => readMemory(raw)).catch(() => emptyMemory())
      .then((stored) => {
        // A change made before the stored copy arrived is newer than it and wins.
        created.state = { memory: created.state.memory === initial ? stored : created.state.memory, loaded: true };
        created.listeners.forEach((l) => l());
      });
    entries.set(account, created);
    e = created;
  }
  return e;
}

/** Changes the account's rank memory and keeps it on the device. Returning the same object changes nothing. */
export function updateRankMemory(account: string, change: (memory: RankMemory) => RankMemory) {
  const e = entry(account);
  const memory = change(e.state.memory);
  if (memory === e.state.memory) return;
  e.state = { memory, loaded: e.state.loaded };
  e.listeners.forEach((l) => l());
  void vault.set(memoryKey(account), memory).catch(() => {});
}

/** The account's rank memory; `loaded` is false until the device copy has been read (decide nothing before). */
export function useRankMemory(account: string) {
  const e = entry(account);
  const subscribe = useCallback((listener: () => void) => { e.listeners.add(listener); return () => { e.listeners.delete(listener); }; }, [e]);
  return useSyncExternalStore(subscribe, () => e.state, () => e.state);
}
