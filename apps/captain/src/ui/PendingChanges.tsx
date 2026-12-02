// One approval bar per settings screen (owner, 2 December 2026): every card that edits a saved setting reports its unsaved
// change here instead of carrying its own «حفظ» button. The screen's bar («N تغييرات») counts them all, approves them all
// with one press, discards them all on «الخروج دون حفظ», and shows only while something waits for approval.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

/** What a card reports: how many changes, how to save and drop them, and the reason it cannot be saved yet (shown on the bar). */
export type PendingChange = {
  count: number;
  apply: () => Promise<unknown>;
  discard: () => void;
  problem?: string | null;
  /** The preferences section the card lives in, for the section's dot. */
  section?: string;
  /** Shows every field that blocks the save (called when the bar is pressed while `problem` is set). */
  reveal?: () => void;
};
type Meta = { count: number; problem: string | null; section?: string };
type Fns = { apply: () => Promise<unknown>; discard: () => void; reveal?: () => void };
type Registry = { set: (id: string, meta: Meta | null, fns?: Fns) => void };

const PendingContext = createContext<Registry | null>(null);

/** Holds the cards' pending changes for one screen. `children` render inside it; read the totals from the returned value. */
export function usePendingRegistry() {
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const fns = useRef(new Map<string, Fns>());
  const registry = useMemo<Registry>(() => ({
    set(id, next, f) {
      if (f) fns.current.set(id, f);
      if (!next) fns.current.delete(id);
      setMeta((all) => {
        const cur = all[id];
        if (!next) { if (!cur) return all; const rest = { ...all }; delete rest[id]; return rest; }
        if (cur && cur.count === next.count && cur.problem === next.problem && cur.section === next.section) return all;
        return { ...all, [id]: next };
      });
    },
  }), []);
  const list = Object.values(meta);
  return {
    registry,
    count: list.reduce((n, m) => n + m.count, 0),
    problem: list.find((m) => m.problem)?.problem ?? null,
    sections: new Set(list.filter((m) => m.count > 0).map((m) => m.section).filter(Boolean) as string[]),
    /** Saves every card's change in turn; the first failure stops and is thrown (the bar shows it). A card that is not ready
     *  blocks the whole approval: every such card shows its fields to fix, and the bar says why (the button is never
     *  pre-disabled, so pressing it shows what to fix). */
    applyAll: async () => {
      const blocked = Object.entries(meta).filter(([, m]) => m.problem);
      if (blocked.length) {
        for (const [id] of blocked) fns.current.get(id)?.reveal?.();
        throw new Error(blocked[0][1].problem as string);
      }
      for (const f of [...fns.current.values()]) await f.apply();
    },
    discardAll: () => { for (const f of [...fns.current.values()]) f.discard(); },
  };
}

export function PendingProvider({ registry, children }: { registry: Registry; children: React.ReactNode }) {
  return <PendingContext.Provider value={registry}>{children}</PendingContext.Provider>;
}

/** A card's unsaved change, gathered by the screen's bar. Returns true when such a bar exists (the card then shows no «حفظ»
 *  button of its own); false outside one, so the card keeps its own button. */
export function usePendingChange(id: string, change: PendingChange): boolean {
  const registry = useContext(PendingContext);
  const latest = useRef(change);
  useEffect(() => { latest.current = change; });
  const { count, problem = null, section } = change;
  useEffect(() => {
    if (!registry) return;
    registry.set(id, count > 0 ? { count, problem: problem ?? null, section } : null,
      count > 0 ? { apply: () => latest.current.apply(), discard: () => latest.current.discard(), reveal: () => latest.current.reveal?.() } : undefined);
  }, [registry, id, count, problem, section]);
  useEffect(() => () => registry?.set(id, null), [registry, id]);
  return !!registry;
}
