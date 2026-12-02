// The draft behind every «N تغييرات» bar: what she has chosen but not applied yet. It is compared with what is
// applied (see ./draft.ts), so the count, the review rows and the undo of each row come from one place.
import { useCallback, useMemo, useRef, useState } from "react";
import { draftChanges, draftErrorMessage, undoChange, type Change, type DraftField } from "./draft";

export type Draft<T> = {
  draft: T;
  /** Replace the draft, or derive the next one from it. */
  set: (next: T | ((current: T) => T)) => void;
  changes: Change[];
  count: number;
  changed: boolean;
  /** Take one change back; the others stay. */
  undo: (key: string) => void;
  /** Take every change back: the draft returns to what is applied. */
  discard: () => void;
  /** Saves the draft. A failure keeps the draft and shows its message (see draftProblem); returns whether it was applied. */
  apply: () => Promise<boolean>;
  busy: boolean;
  error: string;
  clearError: () => void;
};

/**
 * `applied` may change while she edits (a save elsewhere, a partial save): the changes are always counted against the
 * latest one. `onChange` runs with every new draft (a live preview). `save` throws `draftProblem(message)` for a problem she can act on; any other
 * failure shows `fallbackError`.
 */
export function useDraft<T>(applied: T, fields: DraftField<T>[], { save, onChange, fallbackError = "تعذّر حفظ التغييرات. حاولي مجدداً." }: {
  save: (draft: T) => Promise<void>;
  onChange?: (draft: T) => void;
  fallbackError?: string;
}): Draft<T> {
  const [draft, setDraft] = useState(applied);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flight = useRef(false);
  const latest = useRef({ draft, applied, fields, save, onChange });
  latest.current = { draft, applied, fields, save, onChange };
  const changes = useMemo(() => draftChanges(applied, draft, fields), [applied, draft, fields]);
  const replace = useCallback((next: T) => {
    latest.current.draft = next;
    setDraft(next);
    setError("");
    latest.current.onChange?.(next);
  }, []);
  const set = useCallback((next: T | ((current: T) => T)) => {
    replace(typeof next === "function" ? (next as (current: T) => T)(latest.current.draft) : next);
  }, [replace]);
  const undo = useCallback((key: string) => {
    const { draft: current, applied: base, fields: list } = latest.current;
    replace(undoChange(current, base, list, key));
  }, [replace]);
  const discard = useCallback(() => replace(latest.current.applied), [replace]);
  const apply = useCallback(async () => {
    if (flight.current) return false;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      await latest.current.save(latest.current.draft);
      return true;
    } catch (problem) {
      setError(draftErrorMessage(problem, fallbackError));
      return false;
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }, [fallbackError]);
  const clearError = useCallback(() => setError(""), []);
  return { draft, set, changes, count: changes.length, changed: changes.length > 0, undo, discard, apply, busy, error, clearError };
}
