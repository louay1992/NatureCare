// A server preview that follows what she is choosing (a number of pieces, of shares): asked after a short pause, and an
// older answer never replaces a newer question. The screen confirms only against the answer to the question on screen;
// the previous answer stays visible, dimmed, while the new one is on its way, so the layout never jumps.
import { useCallback, useEffect, useRef, useState } from "react";

export type Preview<T> = {
  /** The answer to the question on screen, or null while it is on its way (or when there is nothing to ask). */
  data: T | null;
  /** The last answer received, for any question: drawn dimmed while `data` is null. */
  last: T | null;
  loading: boolean;
  error: string;
  connection: boolean;
  /** Asks the same question again now (after a refusal, or after the terms moved). */
  again: () => void;
};

export function usePreview<T>(question: string | null, read: () => Promise<T>, pause = 300): Preview<T> {
  const [answer, setAnswer] = useState<{ question: string; data: T } | null>(null);
  const [failure, setFailure] = useState<{ question: string; message: string; connection: boolean } | null>(null);
  const [turn, setTurn] = useState(0);
  const flight = useRef(0);
  const alive = useRef(true);
  const reader = useRef(read);
  useEffect(() => { reader.current = read; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const mine = ++flight.current;
    if (question == null) return;
    const timer = setTimeout(() => {
      reader.current().then((data) => {
        if (alive.current && mine === flight.current) { setAnswer({ question, data }); setFailure(null); }
      }).catch((problem: { message?: string; connection?: boolean }) => {
        if (alive.current && mine === flight.current) setFailure({ question, message: problem?.message || "تعذّرت المعاينة. أعيدي المحاولة.", connection: !!problem?.connection });
      });
    }, pause);
    return () => clearTimeout(timer);
  }, [question, turn, pause]);
  const again = useCallback(() => { setFailure(null); setAnswer(null); setTurn((n) => n + 1); }, []);
  const data = question != null && answer?.question === question ? answer.data : null;
  const failed = question != null && failure?.question === question ? failure : null;
  return { data, last: answer?.data ?? null, loading: question != null && !data && !failed, error: failed?.message ?? "", connection: !!failed?.connection, again };
}
