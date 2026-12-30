// What he puts into the bags. With a connection it is kept at once; without one his marks wait beside what was kept, and he confirms them
// against the orders as they are when the connection is back. Nothing here is sent to the server: the bags are his own help on this phone.
import { useMemo, useState } from "react";
import { bagOf, bagsLeft, bagsOf, fillBag, putIn, takeOut, type Bag } from "../domain/bags";
import { numberBags, packingLines, type PackingDraft } from "../domain/packing";
import type { Prepared } from "../domain/picking";
import type { Order } from "../domain/types";

export type Packing = {
  bags: Bag[]; left: number; busy: boolean; problem: string; clear: () => void; /** Marks he made without a connection, still to be confirmed. */ waiting: number; stale: boolean; offline: boolean;
  bag: (order: Order) => Bag; put: (order: Order, id: string, count: number) => void; fill: (order: Order) => void; take: (order: Order, id: string) => void; confirm: () => void; drop: () => void;
};
export function usePacking({ orders, prepared, save, draft, setDraft, draftError, apply, offline, stopped, tick }: {
  orders: Order[]; prepared: Prepared; save: (update: (saved: Prepared) => Prepared) => Promise<void>; draft: PackingDraft; setDraft: (draft: PackingDraft) => void; draftError: boolean; apply: (draft: PackingDraft) => Promise<void>;
  offline: boolean; /** Set aside: it needs no packing now. */ stopped: (order: Order) => boolean; /** He felt it: a piece went in, or a bag is ready. */ tick: (ready: boolean) => void;
}): Packing {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  // What he marked without a connection shows as he left it, and nowhere counts as kept.
  const shown = useMemo(() => {
    const marks = Object.values(draft);
    if (!marks.length) return prepared;
    const next = { ...prepared };
    for (const { line, quantity } of marks) { if (quantity) next[line.id] = { product: line.product, quantity, order: line.order, name: line.name }; else delete next[line.id]; }
    return next;
  }, [draft, prepared]);
  const bags = useMemo(() => bagsOf(orders, shown), [orders, shown]);
  const run = (work: () => Promise<void>, ready = false) => {
    if (busy) return;
    setBusy(true); setProblem("");
    void work().then(() => tick(ready)).catch((e) => setProblem((e as Error).message)).finally(() => setBusy(false));
  };
  const mark = (order: Order, wanted: [string, number][]) => {
    const kept = packingLines(orders, numberBags(orders, new Map()), prepared).bags.get(order.id), next = { ...draft };
    if (!kept) { setProblem("تجهيز الطلبات الجديدة يحتاج اتصالاً."); return; }
    for (const [id, quantity] of wanted) {
      const line = kept.find((x) => x.id === id);
      if (!line) continue;
      if (quantity === line.checked) delete next[id]; else next[id] = { line, quantity, revision: order.content_revision };
    }
    setProblem(""); setDraft(next); tick(false);
  };
  return {
    bags, left: bagsLeft(bags, stopped), busy, problem, clear: () => setProblem(""), waiting: Object.keys(draft).length, stale: draftError, offline,
    bag: (order) => bagOf(order, shown),
    put: (order, id, count) => (offline ? mark(order, [[id, count]]) : run(() => save((saved) => putIn(saved, order, id, count)), bagOf(order, putInSafe(shown, order, id, count)).state === "ready")),
    fill: (order) => (offline ? mark(order, bagOf(order, shown).items.map((it) => [it.id, it.need])) : run(() => save((saved) => fillBag(saved, order)), true)),
    take: (order, id) => (offline ? setProblem("تثبيت التجهيز يحتاج اتصالاً.") : run(() => save((saved) => takeOut(saved, order, id)))),
    confirm: () => run(() => apply(draft), true), drop: () => { setProblem(""); setDraft({}); },
  };
}
const putInSafe = (saved: Prepared, order: Order, id: string, count: number) => { try { return putIn(saved, order, id, count); } catch { return saved; } };
