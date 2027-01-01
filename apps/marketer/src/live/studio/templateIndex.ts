import { REFERENCE_MS, reuseReferences } from "../referenceReads.ts";
import type { Template } from "./model.ts";

export function expires(template: Template) {
  const end = template.until ?? template.spec.end;
  return end == null ? Infinity : Date.parse(end);
}

// One in-memory index per viewer. Reuse an immutable spec only while its exact revision is
// still listed by the server. An edition can lose eligibility without changing its spec.
export function templateIndex(load: (signal: AbortSignal) => Promise<Template[]>, supervisor: boolean,
  boundary?: number | null, now = Date.now) {
  let list: Template[] = [];
  let until = 0;
  let flight: { controller: AbortController; result: Promise<Template[]> } | undefined;
  function clear() {
    flight?.controller.abort();
    flight = undefined;
    list = [];
    until = 0;
  }
  function read() {
    if (flight) return flight.result;
    const at = now();
    if (reuseReferences && at < until && until - at <= REFERENCE_MS) return Promise.resolve(list);
    const controller = new AbortController();
    const result = load(controller.signal).then((rows) => {
      if (controller.signal.aborted) throw Object.assign(new Error("تغيّر الحساب."), { name: "AbortError" });
      if (!Array.isArray(rows) || rows.some((row) => !row?.id || !row.spec || !Number.isInteger(row.revision))) {
        throw new Error("تعذّرت قراءة القوالب.");
      }
      const previous = new Map(list.map((t) => [t.id, t]));
      const time = now();
      until = Math.min(time + REFERENCE_MS, boundary && boundary > at ? boundary : Infinity);
      list = rows.filter((row) => expires(row) > time).map((row) => {
        until = Math.min(until, expires(row));
        const old = previous.get(row.id);
        return { ...row, supervisor, spec: old?.revision === row.revision ? old.spec : row.spec };
      });
      return list;
    }).finally(() => { if (flight?.controller === controller) flight = undefined; });
    flight = { controller, result };
    return result;
  }
  return { read, clear, deadline: () => until };
}

// Viewer identity stays stable while a new edition is being fetched.
export function visibleTemplates(rows: { index: { scope: string; supervisor: boolean }; list: Template[] } | undefined,
  scope: string, supervisor: boolean, now = Date.now()) {
  if (!rows || rows.index.scope !== scope || rows.index.supervisor !== supervisor) return [];
  return rows.list.every((t) => expires(t) > now) ? rows.list : rows.list.filter((t) => expires(t) > now);
}
