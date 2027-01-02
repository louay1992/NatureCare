import { useCallback, useSyncExternalStore } from "react";
import type { activeRead } from "./activeRead";
import { onOnline, onReturn, visible } from "./device";

export function useActiveRead<T>(reads: ReturnType<typeof activeRead<T>>, key: string | null,
  read: (signal: AbortSignal) => Promise<T>, lifetime: number) {
  const retry = useCallback(() => { if (key) reads.refresh(key); }, [reads, key]);
  const subscribe = useCallback((notify: () => void) => {
    if (!key) return () => {};
    // The timer and wake listeners belong to the key too, even with staggered mounts.
    return reads.subscribe(key, read, notify, () => {
      const stopReturn = onReturn(retry), stopOnline = onOnline(retry);
      const timer = setInterval(() => { if (visible()) retry(); }, lifetime);
      return () => { stopReturn(); stopOnline(); clearInterval(timer); };
    });
  }, [reads, key, read, lifetime, retry]);
  const state = useSyncExternalStore(subscribe, () => reads.snapshot(key ?? ""), () => reads.snapshot(""));
  return { state, retry };
}
