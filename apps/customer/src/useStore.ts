// The store a screen draws. A visit opens on the copy this device kept (storeCopy.ts), at once, while the server is asked
// whether anything changed: it answers in a few bytes when nothing did, and sends the store when anything did. Until it
// has answered, `kept` says so, and what must not rest on an old price (the cart, the checkout) waits (App.tsx). It is
// then held while the customer moves between the store and its products, and asked about again when she comes back to the
// page after a while. A slow line says so after a few seconds instead of leaving a blank page.
import { useCallback, useEffect, useRef, useState } from "react";
import { readStore, ReadError } from "./api";
import { onOnline, onReturn } from "./device";
import type { StoreRead } from "./model";
import { shelf } from "./shelf";
import { holdCopy, keepCopy, readCopy, type StoreCopy } from "./storeCopy";

export type StoreState =
  /** What this device kept is being looked for: a few milliseconds, with nothing drawn, so a kept store is the first thing she sees. */
  | { phase: "opening" }
  | { phase: "loading"; slow: boolean }
  | { phase: "ready"; read: StoreRead; refreshing: boolean;
      /** Shown from this device: when the server last said it holds, and why it could not be asked now (null: it is being asked). */
      kept: { at: string; failed: "offline" | "server" | "unconfigured" | null } | null }
  | { phase: "failed"; kind: "offline" | "server" | "unconfigured" };

type Held = { read: StoreRead; hash: string | null; asked: number };
const held = new Map<string, Held>();
const SLOW_MS = 6000;
/** A page she comes back to asks again after this long. */
const AGAIN_MS = 15 * 60 * 1000;
/** A storage that does not answer never holds the store back: some 400 ms, counted in short waits. A page still busy
 *  starting up delays each wait as it delays the storage's answer, so a copy that is there is not given up on. */
const WAITS = 8, WAIT_MS = 50;
const recall = (code: string): Promise<StoreCopy | null> => Promise.race([readCopy(shelf, code, Date.now()), (async () => {
  for (let i = 0; i < WAITS; i++) await new Promise((next) => setTimeout(next, WAIT_MS));
  return null;
})()]);

/** `quiet`: the page is not to be moved under her now (the checkout asks when it needs to). */
export function useStore(code: string, quiet = false) {
  const [state, setState] = useState<StoreState>(() => {
    const now = held.get(code);
    return now ? { phase: "ready", read: now.read, refreshing: false, kept: null } : { phase: "opening" };
  });
  const [attempt, setAttempt] = useState(0);
  const asking = useRef(false);
  useEffect(() => {
    // A store screen is keyed by its code, so the code never changes under this hook: only a retry reads again.
    if (held.has(code) && attempt === 0) return;
    const controller = new AbortController(), gone = () => controller.signal.aborted;
    const slow = setTimeout(() => setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s)), SLOW_MS);
    asking.current = true;
    void (async () => {
      const mine = held.get(code), copy = mine ? null : await recall(code);
      if (gone()) return;
      setState((s) => (s.phase === "ready" ? s : copy?.fresh ? { phase: "ready", read: copy.read, refreshing: true, kept: { at: copy.at, failed: null } }
        : { phase: "loading", slow: false }));
      try {
        const known = mine ?? copy, now = Date.now();
        const answer = await readStore(code, known?.hash ?? null, controller.signal);
        if (gone()) return;
        const next: Held = answer.same ? { read: known!.read, hash: known!.hash, asked: now } : { read: answer.read, hash: answer.hash, asked: now };
        held.set(code, next);
        setState({ phase: "ready", read: next.read, refreshing: false, kept: null });
        // The device follows what she now sees; a full or blocked storage keeps nothing, and the next visit reads again.
        void (answer.same ? holdCopy(shelf, code, next.hash, now) : keepCopy(shelf, code, answer, now)).catch(() => undefined);
      } catch (error) {
        if (gone() || (error as Error)?.name === "AbortError") return;
        const kind = error instanceof ReadError ? error.kind : "server";
        setState((s) => (s.phase === "ready" ? { ...s, refreshing: false, kept: s.kept && { ...s.kept, failed: kind } } : { phase: "failed", kind }));
      } finally { clearTimeout(slow); if (!gone()) asking.current = false; }
    })();
    return () => { clearTimeout(slow); controller.abort(); asking.current = false; };
  }, [code, attempt]);
  const retry = useCallback(() => {
    setState((s) => (s.phase === "ready" ? { ...s, refreshing: true, kept: s.kept && { ...s.kept, failed: null } } : { phase: "loading", slow: false }));
    setAttempt((n) => n + 1);
  }, []);
  // Back on the page after a while, or back online with an unanswered copy or none: asked again, without a tap.
  const waiting = state.phase === "failed" || (state.phase === "ready" && !!state.kept);
  useEffect(() => {
    const again = () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (!asking.current && (waiting || (!quiet && Date.now() - (held.get(code)?.asked ?? 0) > AGAIN_MS))) { asking.current = true; retry(); }
    };
    const stops = [onReturn(again), onOnline(again)];
    return () => stops.forEach((stop) => stop());
  }, [code, quiet, waiting, retry]);
  return { state, retry };
}
