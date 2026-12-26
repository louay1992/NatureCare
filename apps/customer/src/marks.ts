// What this device remembers of a store for her: the products she marked (♡) and the ones she looked at last. Kept here
// only: the server has no list of them, so another device starts empty and the screen says so. Pure lists plus one small
// shared state, so every card follows a mark at once.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { load, save } from "./storage";

export const MAX_RECENT = 12, MAX_SAVED = 200;
export type Marks = { saved: string[]; recent: string[]; visits: number; options?: Record<string, string> };
const none: Marks = { saved: [], recent: [], visits: 0 };

const strings = (value: unknown, max: number) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length <= 64).slice(0, max) : []);
export function readMarks(raw: string | null): Marks {
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object") return none;
    const saved = strings(value.saved, MAX_SAVED);
    const options = Object.fromEntries(saved.flatMap((id) => {
      const o = value.options?.[id];
      return typeof o === "string" && o.length <= 64 && o ? [[id, o]] : [];
    }));
    return { saved, ...(Object.keys(options).length ? { options } : {}), recent: strings(value.recent, MAX_RECENT), visits: Number.isInteger(value.visits) ? value.visits : 0 };
  } catch { return none; }
}
export const toggled = (m: Marks, id: string, option?: string): Marks => {
  const saved = m.saved.includes(id) ? m.saved.filter((x) => x !== id) : [id, ...m.saved].slice(0, MAX_SAVED);
  const options = Object.fromEntries(Object.entries(m.options ?? {}).filter(([key]) => saved.includes(key)));
  if (option && saved.includes(id)) options[id] = option;
  const next = { ...m, saved };
  if (Object.keys(options).length) next.options = options;
  else delete next.options;
  return next;
};
export const lookedAt = (m: Marks, id: string): Marks => ({ ...m, recent: [id, ...m.recent.filter((x) => x !== id)].slice(0, MAX_RECENT) });

const key = (code: string) => `naturecare.customer.marks.${code}`;
const held = new Map<string, Marks>();
const reading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Read once a visit: this visit is counted then (a store seen before opens on what she looked at last). */
function read(code: string) {
  let work = reading.get(code);
  if (!work) reading.set(code, (work = load(key(code)).then((raw) => {
    const kept = readMarks(raw);
    held.set(code, { ...kept, visits: kept.visits + 1 });
    void save(key(code), JSON.stringify(held.get(code)));
    tell();
  })));
  return work;
}
async function change(code: string, fn: (m: Marks) => Marks) {
  await read(code);
  held.set(code, fn(held.get(code) ?? none));
  tell();
  void save(key(code), JSON.stringify(held.get(code)));
}
export const looked = (code: string, id: string) => void change(code, (m) => lookedAt(m, id));

export function useMarks(code: string) {
  useEffect(() => { void read(code); }, [code]);
  const marks = useSyncExternalStore(subscribe, () => held.get(code) ?? null, () => null);
  const toggle = useCallback((id: string, option?: string) => void change(code, (m) => toggled(m, id, option)), [code]);
  const rememberOption = useCallback((id: string, option: string) => void change(code, (m) => m.saved.includes(id)
    ? { ...m, options: { ...m.options, [id]: option } } : m), [code]);
  return useMemo(() => ({ ...(marks ?? none), ready: !!marks, isSaved: new Set(marks?.saved ?? []), toggle, rememberOption }), [marks, toggle, rememberOption]);
}
export type MarksApi = ReturnType<typeof useMarks>;
