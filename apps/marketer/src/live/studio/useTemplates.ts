import { useEffect, useState } from "react";
import { rpc } from "../api";
import type { Template } from "./model";

export function useTemplates(owner: string, active: boolean, stamp: number, supervisor = false) {
  const workspace = (supervisor ? "supervisor:" : "marketer:") + owner;
  const [rows, set] = useState<{ owner: string; list: Template[] }>({ owner, list: [] });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void rpc<Template[]>(supervisor ? "supervisor_design_studio" : "marketer_design_studio", {}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          set({ owner: workspace, list: Array.isArray(result) ? result.map((t) => ({ ...t, supervisor })) : [] });
      })
      .catch(() => {
        /* Preserve in-session drafts offline. Export always requires a fresh quote. */
      });
    return () => controller.abort();
  }, [workspace, active, stamp, supervisor]);
  return rows.owner === workspace ? rows.list : [];
}
