// Real events of the products part of the animated family, published by the code that owns them (Shell), never by an
// icon. Pure (no React Native).
import { createEmitter } from "./signals.ts";

export type FavoriteHint = { type: "failed"; id: string; at: number } | { type: "saved"; id: string; on: boolean; at: number };
/** A favourite's save resolved (an added heart shows its success only then), or it failed and the list was put back
 *  (that product's heart rolls back with a refusal). */
export const favoriteHints = createEmitter<FavoriteHint>();

type Measurable = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void };
/** The animated bag's own drawing in the header, measured so the flying thumbnail lands inside it. Only the animated
 *  cart button registers one; without it (classic) the flight keeps its old target, the button. */
let bagDrawing: Measurable | null = null;
export const bagTarget = {
  set(view: Measurable | null) { bagDrawing = view; },
  release(view: Measurable | null) { if (bagDrawing === view) bagDrawing = null; },
  get: () => bagDrawing,
};

/** Where the tab bar starts in the window (the animated tab bar measures itself): list icons behind it are not seen. */
let tabBar = Number.POSITIVE_INFINITY;
export const tabBarTop = {
  set(top: number) { tabBar = top > 0 ? top : Number.POSITIVE_INFINITY; },
  get: () => tabBar,
};
