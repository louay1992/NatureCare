// One write to the server with its pending draft, the way every investment write is sent:
// the UUID is made once, the draft is stored on the phone BEFORE the request leaves, and it is removed only when the
// server answered (a result, or a definite refusal, NC409 or NC403). If no answer arrives the draft stays and `send(null)`
// repeats the same call with the same UUID; a new UUID is never made for the same intent.
import { useCallback, useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { ServerError } from "../api";
import { confirmOnDevice } from "../authProtection";
import { vault } from "../vault";
import { keepsDraft, movedNote, offNote, readDraft, writeOutcome, type PendingWrite, type WriteOutcome } from "./rules";

export type WriteResult<D, R> =
  | { ok: true; result: R; draft: PendingWrite<D> }
  | { ok: false; outcome: WriteOutcome | "cancelled"; message: string };

export function usePendingWrite<D extends object, R>({ storageKey, valid, call, verify }: {
  storageKey: string;
  valid: (value: Record<string, unknown>) => boolean;
  call: (draft: PendingWrite<D>) => Promise<R>;
  /** When set, the device's own confirmation is asked before a NEW write leaves (never before a retry). */
  verify?: string | null;
}) {
  // undefined: the phone has not answered yet whether a draft is waiting.
  const [stored, setStored] = useState<{ key: string; draft: PendingWrite<D> | null } | null>(null);
  const pending = stored && stored.key === storageKey ? stored.draft : undefined;
  const setPending = useCallback((draft: PendingWrite<D> | null) => setStored({ key: storageKey, draft }), [storageKey]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const running = useRef(false);
  const caller = useRef(call);
  const checker = useRef(valid);
  useEffect(() => { caller.current = call; checker.current = valid; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    void vault.get<unknown>(storageKey).then((held) => { if (current) setPending(readDraft<D>(held, checker.current)); })
      .catch(() => { if (current) setPending(null); });
    return () => { current = false; };
  }, [storageKey, setPending]);

  /** `fields`: a new write. null: repeat the pending one with its own UUID. */
  const send = useCallback(async (fields: D | null): Promise<WriteResult<D, R>> => {
    if (running.current) return { ok: false, outcome: "cancelled", message: "" };
    running.current = true;
    setError("");
    try {
      let draft: PendingWrite<D> | null = null;
      if (fields) {
        if (verify && !await confirmOnDevice(verify).catch(() => false)) {
          const message = "أُلغي التحقق؛ لم يُرسل شيء.";
          if (alive.current) setError(message);
          return { ok: false, outcome: "cancelled", message };
        }
        draft = { ...fields, id: randomUUID(), at: Date.now() } as PendingWrite<D>;
      } else {
        draft = readDraft<D>(await vault.get<unknown>(storageKey).catch(() => null), checker.current);
        if (!draft) { if (alive.current) setPending(null); return { ok: false, outcome: "cancelled", message: "" }; }
      }
      if (alive.current) setBusy(true);
      if (fields) await vault.set(storageKey, draft);
      try {
        const result = await caller.current(draft);
        await vault.remove(storageKey).catch(() => {});
        if (alive.current) { setPending(null); setBusy(false); }
        return { ok: true, result, draft };
      } catch (failure) {
        const known = failure instanceof ServerError ? failure : new ServerError("", false, true);
        const outcome = writeOutcome(known);
        if (!keepsDraft(outcome)) await vault.remove(storageKey).catch(() => {});
        const message = outcome === "lost" ? "" : outcome === "moved" ? movedNote : outcome === "off" ? (known.message || offNote) : known.message || "تعذّر تنفيذ العملية.";
        if (alive.current) { setPending(outcome === "lost" ? draft : null); setBusy(false); setError(message); }
        return { ok: false, outcome, message };
      }
    } finally {
      running.current = false;
    }
  }, [storageKey, verify, setPending]);

  /** She does not want the pending operation completed: the draft goes; if it had reached the server it shows in her lists. */
  const drop = useCallback(async () => {
    await vault.remove(storageKey).catch(() => {});
    if (alive.current) { setPending(null); setError(""); }
  }, [storageKey, setPending]);

  return { pending, busy, error, setError, send, drop };
}
