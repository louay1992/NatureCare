// The store a screen draws. A visit opens on the copy this device kept (storeCopy.ts), at once, while the server is asked
// whether anything changed: it answers in a few bytes when nothing did, and sends the store when anything did. Until it
// has answered, `kept` says so, and what must not rest on an old price (the cart, the checkout) waits (App.tsx). It is
// then held while the customer moves between the store and its products, and asked about again when she comes back to the
// page after a while. A slow line says so after a few seconds instead of leaving a blank page.
import { useCallback, useEffect, useRef, useState } from "react";
import { appTiming } from "./timings";
import { readStore, ReadError } from "./api";
import { onOnline, onReturn, visible } from "./device";
import type { StoreRead } from "./model";
import { shelf } from "./shelf";
import { holdCopy, keepCopy, lapsed, readCopy, SHOW_MS, soon } from "./storeCopy";

export type StoreState =
  /** What this device kept is being looked for: a few milliseconds, with nothing drawn, so a kept store is the first thing she sees. */
  | { phase: "opening" }
  | { phase: "loading"; slow: boolean }
  | { phase: "ready"; read: StoreRead; refreshing: boolean;
      /** Shown from this device: when the server last said it holds, and why it could not be asked now (null: it is being asked,
       *  which a slow line makes long). */
      kept: { at: string; failed: "offline" | "server" | "unconfigured" | null; slow: boolean } | null }
  | { phase: "failed"; kind: "offline" | "server" | "unconfigured" };

type Held = { read: StoreRead; hash: string | null; asked: number };
const held = new Map<string, Held>();
const SLOW_MS = 6000;
/** A page she comes back to asks again after this long. */
const AGAIN_MS = 15 * 60 * 1000;
const expired = (last: Held) => last.read.status === "open" && lapsed(last.read, last.asked, Date.now());
const due = (last: Held) => Date.now() < last.asked || Date.now() - last.asked >= AGAIN_MS || expired(last);

/** `quiet`: the page is not to be moved under her now (the checkout asks when it needs to). */
export function useStore(code: string, quiet = false) {
  const [state, setState] = useState<StoreState>(() => {
    const now = held.get(code);
    if (now && !due(now)) return { phase: "ready", read: now.read, refreshing: false, kept: null };
    if (now?.read.status === "open" && Date.now() >= now.asked && Date.now() - now.asked <= SHOW_MS && !expired(now)) {
      return { phase: "ready", read: now.read, refreshing: true, kept: { at: new Date(now.asked).toISOString(), failed: null, slow: false } };
    }
    return { phase: "opening" };
  });
  const [attempt, setAttempt] = useState(0);
  const asking = useRef(false);
  useEffect(() => {
    // A store screen is keyed by its code, so the code never changes under this hook: only a retry reads again.
    const last = held.get(code);
    if (last && !due(last) && attempt === 0) return;
    const controller = new AbortController(), gone = () => controller.signal.aborted;
    const slow = setTimeout(() => setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true }
      : s.phase === "ready" && s.kept && !s.kept.failed ? { ...s, kept: { ...s.kept, slow: true } } : s)), SLOW_MS);
    asking.current = true;
    void (async () => {
      const mine = held.get(code), copy = mine ? null : await soon(readCopy(shelf, code, Date.now()), null);
      if (gone()) return;
      setState((s) => (s.phase === "ready" ? s : copy?.fresh ? { phase: "ready", read: copy.read, refreshing: true, kept: { at: copy.at, failed: null, slow: false } }
        : { phase: "loading", slow: false }));
      try {
        const known = mine ?? copy, now = Date.now();
        const answer = await appTiming.measure("catalogue", () => readStore(code, known?.hash ?? null, controller.signal), controller.signal);
        if (gone()) return;
        // Nothing changed, and yet an answer: a store of its own, so what follows the store (the cart she just took lines
        // back into, useCart.ts) is put to it again, as after any other reading.
        const next: Held = answer.same ? { read: { ...known!.read }, hash: known!.hash, asked: now } : { read: answer.read, hash: answer.hash, asked: now };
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
    setState((s) => (s.phase === "ready" ? { ...s, refreshing: true, kept: s.kept && { ...s.kept, failed: null, slow: false } } : { phase: "loading", slow: false }));
    setAttempt((n) => n + 1);
  }, []);
  // Back on the page after a while, or back online with an unanswered copy or none: asked again, without a tap.
  const waiting = state.phase === "failed" || (state.phase === "ready" && !!state.kept);
  useEffect(() => {
    const again = () => {
      const last = held.get(code);
      if (asking.current || (!waiting && (quiet || !last || !due(last)))) return;
      // The visible copy can no longer vouch for a discount. Keep cart and checkout gated if this read fails.
      if (last && expired(last)) {
        const at = new Date(last.asked).toISOString();
        setState(s => s.phase === "ready" ? { ...s, kept: { at, failed: null, slow: false } } : s);
      } else if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      asking.current = true;
      retry();
    };
    const stops = [onReturn(again), onOnline(again)];
    // Bound a long visible visit too, including a discount ending before the 15 minute check.
    const timer = setInterval(() => { if (!quiet && !waiting && visible()) again(); }, 60_000);
    return () => { clearInterval(timer); stops.forEach(stop => stop()); };
  }, [code, quiet, waiting, retry]);
  return { state, retry };
}
