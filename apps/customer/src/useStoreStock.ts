import { useCallback, useMemo } from "react";
import { activeRead } from "./activeRead";
import { readStoreStock } from "./api";
import type { ChosenArea } from "./area";
import type { OpenStore } from "./model";
import { atDestination, type StockRead } from "./storeStock";
import { useActiveRead } from "./useActiveRead";

const checks = activeRead<StockRead>(() => false);
const STOCK_MS = 60_000;

export function useStoreStock(code: string, store: OpenStore | null, chosen: ChosenArea | null) {
  const area = chosen?.area;
  const key = store && code === store.store.code && area && code !== "PREVIEW"
    ? JSON.stringify([code, store.store.revision, area]) : null;
  const check = useCallback((signal: AbortSignal) => readStoreStock(code, area!, signal), [code, area]);
  const { state, retry } = useActiveRead(checks, key, check, STOCK_MS);
  const answer = state.phase === "ready" ? state.value : null;
  const checked = useMemo(() => key && area && store && answer ? atDestination(store, area, answer) : null,
    [key, area, store, answer]);
  return {
    store: checked ?? store,
    pending: !!key && state.phase === "loading",
    failed: !!key && state.phase !== "loading" && !checked,
    retry,
  };
}
