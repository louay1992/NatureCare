import { useEffect, useState } from "react";
import { rpc } from "../api";
import type { Template } from "./model";

export function useTemplates(owner: string, active: boolean, stamp: number) {
  const [rows, set] = useState<{ owner: string; list: Template[] }>({ owner, list: [] });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void rpc<Template[]>("marketer_design_studio", {}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) set({ owner, list: Array.isArray(result) ? result : [] });
      })
      .catch(() => {
        /* Preserve in-session drafts offline. Export always requires a fresh quote. */
      });
    return () => controller.abort();
  }, [owner, active, stamp]);
  return rows.owner === owner ? rows.list : [];
}
