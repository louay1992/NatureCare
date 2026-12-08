// The few real events the animated icons listen to, published by the code that owns them (never by an icon):
// a preference save (DraftSheet), cart hints (Shell and the cart screen) and the phone's notification state (Account,
// the bell). The icons only draw what these say; nothing here changes data, saves or navigates. Pure (no React).

import { idleSave, type SaveSignal } from "./gear.ts";

export type Signal<T> = { get: () => T; set: (value: T) => void; subscribe: (listener: () => void) => () => void };
export function createSignal<T>(initial: T): Signal<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type Emitter<E> = { emit: (event: E) => void; on: (listener: (event: E) => void) => () => void };
export function createEmitter<E>(): Emitter<E> {
  const listeners = new Set<(event: E) => void>();
  return {
    emit: (event) => listeners.forEach((listener) => listener(event)),
    on(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Preference saves: DraftSheet calls start() when «اعتماد» runs the real save and end() with its result. */
export function createSaveTracker(now: () => number = () => Date.now()) {
  const state = createSignal<SaveSignal>(idleSave);
  const adjusted = createEmitter<number>();
  let next = 0;
  return {
    state,
    /** A preference changed in a sheet (not saved yet): the gear turns one tooth. */
    adjusted,
    start() {
      next += 1;
      state.set({ phase: "saving", id: next, at: now() });
      return next;
    },
    end(id: number, ok: boolean) {
      // A late answer of an older save never overrides a newer one.
      if (state.get().id !== id) return;
      state.set({ phase: ok ? "saved" : "failed", id, at: now() });
    },
    reset() { state.set(idleSave); },
  };
}
export const preferenceSaves = createSaveTracker();

export type BagHint = { type: "undo" | "flight" | "reject" | "landed"; at: number };
/** Cart hints: an undo pressed, a thumbnail flying and landing, an add refused. */
export const bagHints = createEmitter<BagHint>();

/** `web`: on the web app, what the browser can do (src/live/web/pushSupport.ts); absent on the phones. */
export type PushStatus = { configured: boolean; bound: boolean; permission: string; web?: string };
/** The phone's notification state, written by whoever read it last (the bell, the account switch). */
export const pushStatus = createSignal<PushStatus | null>(null);

/** Everything forgotten when the account changes or she signs out. */
export function resetIconSignals() {
  preferenceSaves.reset();
  pushStatus.set(null);
}
