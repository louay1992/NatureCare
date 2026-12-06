// What the card's scene needs to know about the screen around it, without re-rendering that screen:
// - away: the card has scrolled past 150 points (Plus writes it from its scroll handler; only the scene re-renders);
// - covered: a window is open over Plus (each sheet that is not one of Plus's own reports itself while it is open:
//   «رتبتي», the preferences, a goal, a team challenge);
// - gate: Plus has finished arriving and its programme is current, empty or failed, so the entrance and the weather start
//   on a settled screen. With no Plus screen registered (the scene drawn elsewhere) the gate is open.
// One Plus screen is open at a time; a screen leaving while the next arrives never resets the newer one.
import { useEffect, useSyncExternalStore } from "react";

type State = { owner: number | null; away: boolean; gate: boolean; covers: number };
const state: State = { owner: null, away: false, gate: true, covers: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
let next = 0;

/** Plus opened (from its first render, so the card's scene already reads a closed gate): a fresh gate and the card in
 * view. Nothing is published yet (no other component may update while Plus renders); plusShown does it. */
export function plusOpened(): number {
  const token = ++next;
  state.owner = token;
  state.away = false;
  state.gate = false;
  return token;
}

/** Plus is on screen (its first effect): the state is published. */
export function plusShown(token: number) {
  if (state.owner !== token) {
    state.owner = token;
    state.away = false;
    state.gate = false;
  }
  emit();
}

/** Plus left: the gate opens again for any scene drawn elsewhere. */
export function plusClosed(token: number) {
  if (state.owner !== token) return;
  state.owner = null;
  state.away = false;
  state.gate = true;
  emit();
}

/** Plus has settled (once per visit: the gate never closes again in the same visit). */
export function plusSettled(token: number) {
  if (state.owner !== token || state.gate) return;
  state.gate = true;
  emit();
}

/** From Plus's scroll handler: only a change is published. */
export function setCardAway(token: number, away: boolean) {
  if (state.owner !== token || state.away === away) return;
  state.away = away;
  emit();
}

/** A window over Plus, while `open`. */
export function useCoversScene(open: boolean) {
  useEffect(() => {
    if (!open) return;
    state.covers += 1;
    emit();
    return () => {
      state.covers -= 1;
      emit();
    };
  }, [open]);
}

export const useCardAway = () => useSyncExternalStore(subscribe, () => state.away, () => false);
export const useSceneCovered = () => useSyncExternalStore(subscribe, () => state.covers > 0, () => false);
export const useSceneGate = () => useSyncExternalStore(subscribe, () => state.gate, () => true);
