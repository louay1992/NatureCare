// The store a screen draws, read once per visit and kept while the customer moves between the store and its products,
// so going back never reloads. A slow line says so after a few seconds instead of leaving a blank page.
import { useCallback, useEffect, useState } from "react";
import { readStore, ReadError } from "./api";
import type { StoreRead } from "./model";

export type StoreState =
  | { phase: "loading"; slow: boolean }
  | { phase: "ready"; read: StoreRead; refreshing: boolean }
  | { phase: "failed"; kind: "offline" | "server" | "unconfigured" };

const cache = new Map<string, StoreRead>();
const SLOW_MS = 6000;

export function useStore(code: string) {
  const [state, setState] = useState<StoreState>(() => {
    const cached = cache.get(code);
    return cached ? { phase: "ready", read: cached, refreshing: false } : { phase: "loading", slow: false };
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const cached = cache.get(code);
    // A store screen is keyed by its code, so the code never changes under this hook: only a retry reads again.
    if (cached && attempt === 0) return () => controller.abort();
    const slow = setTimeout(() => setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s)), SLOW_MS);
    readStore(code, controller.signal)
      .then((read) => { cache.set(code, read); setState({ phase: "ready", read, refreshing: false }); })
      .catch((error) => {
        if ((error as Error)?.name === "AbortError") return;
        const kind = error instanceof ReadError ? error.kind : "server";
        setState((s) => (s.phase === "ready" ? { ...s, refreshing: false } : { phase: "failed", kind }));
      })
      .finally(() => clearTimeout(slow));
    return () => { clearTimeout(slow); controller.abort(); };
  }, [code, attempt]);
  const retry = useCallback(() => {
    setState((s) => (s.phase === "ready" ? { ...s, refreshing: true } : { phase: "loading", slow: false }));
    setAttempt((n) => n + 1);
  }, []);
  return { state, retry };
}
