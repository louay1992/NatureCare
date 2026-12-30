// The transfers from the company that still have pieces he has not counted: the number on «الوارد», and a line of the day's page. They are read
// with his work: once for each time it was read, and again when the server says that transfers changed. What was known stays while a new answer
// is on its way.
import { useEffect, useSyncExternalStore } from "react";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import type { TransferRow } from "../domain/transfers";

let of = "", waiting: readonly TransferRow[] | undefined, read = "";
const watchers = new Set<() => void>();
const watch = (call: () => void) => { watchers.add(call); return () => { watchers.delete(call); }; };
/** The list of transfers knows them itself when it is open. */
export const knowIncoming = (owner: string, rows: readonly TransferRow[]) => { of = owner; waiting = rows.filter((x) => x.remaining > 0); watchers.forEach((call) => call()); };

/** `shown`: a page that says it is open. `at`: when his work was last read. */
export function useIncoming(owner: string | undefined, shown: boolean, at: number | undefined) {
  const revision = useLiveRevision("transfers", !!owner), known = useSyncExternalStore(watch, () => (of === owner ? waiting : undefined), () => undefined), mark = [owner, at, revision].join("|");
  useEffect(() => {
    if (!shown || !owner || read === mark) return;
    let live = true;
    api.stockTransfers(0).then((page) => { if (live) { read = mark; knowIncoming(owner, page.rows); } }).catch(() => { /* what was known stays */ });
    return () => { live = false; };
  }, [owner, shown, mark]);
  return known;
}
