// How many transfers from the company still have pieces he has not counted: the number on «الوارد». Read once, and again when the server says
// that transfers changed or he received one; the last number stays while a new one is on its way.
import { useEffect, useSyncExternalStore } from "react";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";

let of = "", count: number | undefined;
const watchers = new Set<() => void>();
const say = (owner: string, next: number | undefined) => { of = owner; count = next; watchers.forEach((call) => call()); };
const watch = (call: () => void) => { watchers.add(call); return () => { watchers.delete(call); }; };
/** The list of transfers knows the number itself when it is open. */
export const knowIncoming = (owner: string, rows: readonly { remaining: number }[]) => say(owner, rows.filter((x) => x.remaining > 0).length);

export function useIncoming(owner: string | undefined, enabled: boolean) {
  const revision = useLiveRevision("transfers", enabled && !!owner), known = useSyncExternalStore(watch, () => (of === owner ? count : undefined), () => undefined);
  useEffect(() => {
    if (!enabled || !owner) return;
    let live = true;
    api.stockTransfers(0).then((page) => { if (live) knowIncoming(owner, page.rows); }).catch(() => { /* the last number stays */ });
    return () => { live = false; };
  }, [owner, enabled, revision]);
  return known;
}
