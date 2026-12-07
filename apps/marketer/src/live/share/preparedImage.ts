// Web build: a shared picture is made before the tap that shares it. iOS Safari opens the share sheet only while the
// tap's user activation lasts, and a capture (html2canvas) or a download takes longer than that. So the screen prepares
// the File as soon as what it shows is settled (and again after a change), keeps it here, and the share button calls
// navigator.share with it at once. A preparation started by a tap ends in a designed «ready, tap to share» state when
// the browser no longer counts that tap (see activationActive).
import { useCallback, useEffect, useRef, useState } from "react";
import { captureRef } from "react-native-view-shot";
import type { View } from "react-native";
import { dataUriToFile } from "./webShare";

export type PreparedPhase = "idle" | "preparing" | "ready" | "failed";

/** Captures a view (web only) straight into a PNG File: html2canvas gives a data: URI, decoded locally. */
export async function captureFile(view: React.ComponentRef<typeof View>, name: string, size?: { width: number; height: number }): Promise<File> {
  const uri = await captureRef(view, { format: "png", result: "data-uri", ...(size ?? {}) });
  return dataUriToFile(uri, name);
}

/** The File for the current content (identified by `key`), prepared once per key. A newer key supersedes an older run. */
export function usePreparedImage() {
  const [state, setState] = useState<{ phase: PreparedPhase; key?: string }>({ phase: "idle" });
  const current = useRef<{ key: string; file: File } | null>(null);
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const prepare = useCallback(async (key: string, render: () => Promise<File>): Promise<File | null> => {
    if (current.current?.key === key) return current.current.file;
    const mine = ++run.current;
    current.current = null;
    setState({ phase: "preparing", key });
    try {
      const file = await render();
      if (mine !== run.current) return null;
      current.current = { key, file };
      setState({ phase: "ready", key });
      return file;
    } catch {
      if (mine === run.current) setState({ phase: "failed", key });
      return null;
    }
  }, []);
  const fileFor = useCallback((key: string) => current.current?.key === key ? current.current.file : null, []);
  const reset = useCallback(() => { run.current++; current.current = null; setState({ phase: "idle" }); }, []);
  return { phase: state.phase, key: state.key, prepare, fileFor, reset };
}
