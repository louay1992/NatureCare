import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { rpc, ServerError } from "../api";
import { REFERENCE_MS } from "../referenceReads";
import type { Template } from "./model";
import { expires, templateIndex, visibleTemplates } from "./templateIndex";

export function useTemplates(scope: string, active: boolean, supervisor: boolean, boundary?: number | null, revision?: string | number | null) {
  // A new edition revalidates the same viewer without closing an open editor.
  const viewer = useMemo(() => ({ scope, supervisor }), [scope, supervisor]);
  const index = useMemo(() => ({
    viewer, ...viewer, revision,
    ...templateIndex((signal) =>
      rpc<Template[]>(supervisor ? "supervisor_design_studio" : "marketer_design_studio", {}, signal), supervisor, boundary),
  }), [viewer, supervisor, boundary, revision]);
  const [rows, set] = useState<{ index: typeof index; list: Template[] }>();
  useEffect(() => () => index.clear(), [index]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      clearTimeout(timer);
      if (!live || AppState.currentState === "background" || AppState.currentState === "inactive") return;
      // Hide an expired offer on the timer tick, even when the new list is still on the wire.
      if (index.deadline() && index.deadline() <= Date.now()) {
        set((last) => last?.index === index ? { index, list: last.list.filter((t) => expires(t) > Date.now()) } : last);
      }
      let next = Date.now() + REFERENCE_MS;
      try {
        const list = await index.read();
        if (!live) return;
        set({ index, list });
        next = index.deadline();
      } catch (problem) {
        if (!live) return;
        // A refusal removes the previous index. A dropped connection never restores an expired edition.
        if (!(problem instanceof ServerError && problem.connection)) index.clear();
        set((last) => last?.index === index && index.deadline() ? { index, list: last.list.filter((t) => expires(t) > Date.now()) } : undefined);
      }
      clearTimeout(timer);
      timer = setTimeout(() => { void refresh(); }, Math.max(100, next - Date.now()));
    };
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
      else clearTimeout(timer);
    });
    return () => { live = false; clearTimeout(timer); sub.remove(); };
  }, [index, active]);
  return visibleTemplates(rows?.index.viewer === viewer ? rows : undefined, scope, supervisor);
}
