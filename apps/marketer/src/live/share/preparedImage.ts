// Web build: a shared picture is made before the tap that shares it. iOS Safari opens the share sheet only while the
// tap's user activation lasts, and a capture (html2canvas) or a download takes longer than that. So the screen prepares
// the File as soon as what it shows is settled (and again after a change), keeps it here, and the share button calls
// navigator.share with it at once. A preparation started by a tap ends in a designed «ready, tap to share» state when
// the browser no longer counts that tap (see activationActive).
//
// The capture runs on the main thread (html2canvas), so it never runs while she is typing: it waits until the field
// loses focus (the keyboard closes), then runs shortly after. A tap on «مشاركة» straight from the field captures at once.
import { useCallback, useEffect, useRef, useState } from "react";
import { captureRef } from "react-native-view-shot";
import { Platform, type View } from "react-native";
import { dataUriToFile, isTextEntry } from "./webShare";

export type PreparedPhase = "idle" | "preparing" | "ready" | "failed";
const web = Platform.OS === "web";

/** Captures a view (web only) straight into a PNG File: html2canvas gives a data: URI, decoded locally. */
export async function captureFile(view: React.ComponentRef<typeof View>, name: string, size?: { width: number; height: number }): Promise<File> {
  const uri = await captureRef(view, { format: "png", result: "data-uri", ...(size ?? {}) });
  return dataUriToFile(uri, name);
}

/** The File for the current content (identified by `key`), prepared once per key. A newer key supersedes an older run;
 *  a second call for a key already being prepared waits for that same run. */
export function usePreparedImage() {
  const [state, setState] = useState<{ phase: PreparedPhase; key?: string }>({ phase: "idle" });
  const current = useRef<{ key: string; file: File } | null>(null);
  const inflight = useRef<{ key: string; promise: Promise<File | null> } | null>(null);
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const prepare = useCallback((key: string, render: () => Promise<File>): Promise<File | null> => {
    if (current.current?.key === key) return Promise.resolve(current.current.file);
    if (inflight.current?.key === key) return inflight.current.promise;
    const mine = ++run.current;
    current.current = null;
    setState({ phase: "preparing", key });
    const promise: Promise<File | null> = (async () => {
      try {
        const file = await render();
        if (mine !== run.current) return null;
        current.current = { key, file };
        setState({ phase: "ready", key });
        return file;
      } catch {
        if (mine === run.current) setState({ phase: "failed", key });
        return null;
      } finally {
        if (inflight.current?.key === key && run.current === mine) inflight.current = null;
      }
    })();
    inflight.current = { key, promise };
    return promise;
  }, []);
  const fileFor = useCallback((key: string) => current.current?.key === key ? current.current.file : null, []);
  const reset = useCallback(() => { run.current++; current.current = null; inflight.current = null; setState({ phase: "idle" }); }, []);
  return { phase: state.phase, key: state.key, prepare, fileFor, reset };
}

/** Web: whether a text field has the focus (the keyboard is open on a phone). Always false on the phone build. */
export function useTextEntryFocused(): boolean {
  const [typing, setTyping] = useState(readTyping);
  useEffect(() => {
    if (!web || typeof document === "undefined") return;
    const update = () => setTyping(readTyping());
    // On focusout the next element is not focused yet: read once the move has finished.
    const later = () => { setTimeout(update, 0); };
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => { document.removeEventListener("focusin", update); document.removeEventListener("focusout", later); };
  }, []);
  return typing;
}
function readTyping() {
  return web && typeof document !== "undefined" && isTextEntry(document.activeElement as HTMLElement | null);
}

/** Web: the card's File, prepared ahead of the tap whenever `settled`, and never while she types.
 *  - waiting: a capture is scheduled or running (the button shows its waiting state);
 *  - ensure(): from a tap, the File now (the same run if one is under way).
 *  Right after a field loses focus the capture is scheduled without the waiting state, so a tap on the button (which is
 *  what took the focus away) is not swallowed by a button turning busy under the finger. */
export function useCardPreparation({ key, settled, render, settleMs = 450, afterTypingMs = 320 }: {
  key: string;
  settled: boolean;
  render: () => Promise<File>;
  settleMs?: number;
  afterTypingMs?: number;
}) {
  const prepared = usePreparedImage();
  const typing = useTextEntryFocused();
  const [scheduled, setScheduled] = useState<string | null>(null);
  const wasTyping = useRef(typing);
  const renderNow = useRef(render);
  // The latest render, for a capture that starts later (a timer, a tap); runs before the scheduling effect below.
  useEffect(() => { renderNow.current = render; });
  const { prepare, fileFor } = prepared;
  useEffect(() => {
    // The schedule follows focus and settling (outside React) and its own timer, so it is set from this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!web || !settled) { setScheduled(null); return; }
    if (typing) { wasTyping.current = true; setScheduled(null); return; }
    if (fileFor(key)) return;
    const afterTyping = wasTyping.current;
    wasTyping.current = false;
    setScheduled(afterTyping ? null : key);
    const t = setTimeout(() => { setScheduled(null); void prepare(key, () => renderNow.current()); }, afterTyping ? afterTypingMs : settleMs);
    return () => clearTimeout(t);
  }, [key, settled, typing, prepare, fileFor, settleMs, afterTypingMs]);
  const file = web && settled ? fileFor(key) : null;
  const failed = web && settled && prepared.phase === "failed" && prepared.key === key;
  const capturing = prepared.phase === "preparing" && prepared.key === key;
  const waiting = web && settled && !file && !failed && (capturing || scheduled === key);
  const ensure = useCallback(() => prepare(key, () => renderNow.current()), [key, prepare]);
  return { file, failed, waiting, typing, ensure };
}

/** A share sheet the browser has open. While it is pending the share button is busy («المشاركة مفتوحة») and further taps
 *  are ignored (a second navigator.share would be refused with InvalidStateError). A browser that never settles the
 *  promise frees the button after 30 s; a tap then on a sheet still open is refused as «busy» and ignored. */
export function usePendingShare() {
  const [pending, setPending] = useState(false);
  const open = useRef(0);
  const count = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Starts the share (synchronously, inside the tap) unless one is open; null when the tap is ignored. */
  const run = useCallback(<T,>(start: () => Promise<T>): Promise<T> | null => {
    if (open.current) return null;
    const mine = ++count.current;
    open.current = mine;
    const done = () => {
      if (open.current !== mine) return;
      open.current = 0;
      clearTimeout(timer.current);
      setPending(false);
    };
    const started = start();
    setPending(true);
    timer.current = setTimeout(done, 30000);
    started.then(done, done);
    return started;
  }, []);
  return { pending, run };
}
