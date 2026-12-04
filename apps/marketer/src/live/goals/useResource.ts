// One read of the server kept for the session, the way the Plus screen keeps its programme: the last answer of this
// session is shown at once and marked as not current until the server answers again; a failed read keeps it on screen
// and says so; a slow answer that was overtaken by a newer request is dropped.
import { useCallback, useEffect, useRef, useState } from "react";

const copies = new Map<string, unknown>();
/** Forgets what this session read for an account (sign-out). */
export function forgetGoals(owner: string) {
  for (const key of [...copies.keys()]) if (key.endsWith(":" + owner)) copies.delete(key);
}

export type Resource<T> = {
  /** undefined: nothing read yet. null: the server has no such section. */
  data: T | null | undefined;
  /** The copy on screen is from earlier in this session and has not been confirmed by the server yet. Nothing is
   * celebrated from it. */
  stale: boolean;
  loading: boolean;
  /** Why the last read failed, in her words; empty when it did not. */
  error: string;
  /** Counts the answers of the server: a one-time motion may play when this changes, never on a remount. */
  fresh: number;
  refresh: () => void;
  /** Puts a new copy on screen after a write the server answered. */
  accept: (next: T | ((current: T) => T)) => void;
};

export function useResource<T>(name: string, owner: string, load: () => Promise<T | null>, refreshKey = 0): Resource<T> {
  const key = name + ":" + owner;
  const [seed] = useState(() => (copies.has(key) ? (copies.get(key) as T | null) : undefined));
  const [fetched, setFetched] = useState<T | null | undefined>(undefined);
  const [manual, setManual] = useState(0);
  // The request on screen is `wanted`; `settled` is the last one the server answered or failed.
  const wanted = `${refreshKey}:${manual}`;
  const [settled, setSettled] = useState<{ request: string; error: string } | null>(null);
  const [fresh, setFresh] = useState(0);
  const loader = useRef(load);
  useEffect(() => { loader.current = load; });
  useEffect(() => {
    let current = true;
    void loader.current().then((next) => {
      if (!current) return;
      copies.set(key, next);
      setFetched(next);
      setFresh((n) => n + 1);
      setSettled({ request: wanted, error: "" });
    }, (e: Error) => {
      if (current) setSettled({ request: wanted, error: e.message || "تعذّر التحميل الآن." });
    });
    // A slower answer to an earlier request is dropped.
    return () => { current = false; };
  }, [key, wanted]);
  const refresh = useCallback(() => setManual((n) => n + 1), []);
  const accept = useCallback((next: T | ((current: T) => T)) => {
    setFetched((current) => {
      const base = current === undefined ? (copies.get(key) as T | null | undefined) : current;
      const value = typeof next === "function" ? (base == null ? base : (next as (c: T) => T)(base)) : next;
      if (value !== undefined) copies.set(key, value);
      return value as T | null | undefined;
    });
  }, [key]);
  const data = fetched !== undefined ? fetched : seed;
  const loading = settled?.request !== wanted;
  return { data, stale: fetched === undefined && data !== undefined, loading, error: loading ? "" : settled?.error ?? "", fresh, refresh, accept };
}
